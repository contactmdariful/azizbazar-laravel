<?php

namespace Tests\Feature;

use App\Gateway\Access;
use App\Gateway\Gateway;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class GatewayTest extends TestCase
{
    use RefreshDatabase;

    private string $cust;
    private string $staffId;
    private string $resellerUserId;
    private string $resellerId;
    private string $otherResellerId;
    private string $activeProduct;
    private string $inactiveProduct;
    private string $orderPlain;
    private string $orderShared;
    private string $orderOfReseller;

    protected function setUp(): void
    {
        parent::setUp();
        $this->staffId = $this->user('staff@example.com');
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $this->staffId, 'role' => 'admin']);
        $this->resellerUserId = $this->user('r1@example.com');
        $this->resellerId = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->resellerId, 'user_id' => $this->resellerUserId, 'full_name' => 'R One', 'phone' => '017', 'business_name' => 'B1', 'status' => 'approved']);
        $other = $this->user('r2@example.com');
        $this->otherResellerId = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->otherResellerId, 'user_id' => $other, 'full_name' => 'R Two', 'phone' => '018', 'business_name' => 'B2', 'status' => 'approved']);

        $this->activeProduct = (string) Str::uuid();
        $this->inactiveProduct = (string) Str::uuid();
        DB::table('products')->insert([
            ['id' => $this->activeProduct, 'name_en' => 'Active Mug', 'slug' => 'active-mug', 'price' => 250, 'is_active' => 1],
            ['id' => $this->inactiveProduct, 'name_en' => 'Hidden Mug', 'slug' => 'hidden-mug', 'price' => 100, 'is_active' => 0],
        ]);
        foreach ([$this->activeProduct, $this->inactiveProduct] as $p) {
            DB::table('product_images')->insert(['id' => Str::uuid(), 'product_id' => $p, 'image_url' => "https://x/$p.jpg", 'sort_order' => 0]);
        }
        $size = (string) Str::uuid();
        DB::table('sizes')->insert(['id' => $size, 'name' => 'M']);
        DB::table('product_variants')->insert(['id' => Str::uuid(), 'product_id' => $this->activeProduct, 'size_id' => $size, 'stock' => 7]);

        $cust = $this->cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cust, 'name' => 'C', 'phone' => '019']);
        $this->orderPlain = $this->order('A-1', $cust, null, null);
        $this->orderShared = $this->order('A-2', $cust, 'tok123', null);
        $this->orderOfReseller = $this->order('A-3', $cust, null, $this->resellerId);
        $this->order('A-4', $cust, null, $this->otherResellerId);
        DB::table('order_items')->insert(['id' => Str::uuid(), 'order_id' => $this->orderOfReseller, 'product_name' => 'Mug', 'quantity' => 1, 'product_price' => 250, 'total' => 250]);
        DB::table('order_items')->insert(['id' => Str::uuid(), 'order_id' => $this->orderPlain, 'product_name' => 'Mug', 'quantity' => 1, 'product_price' => 250, 'total' => 250]);
        DB::table('site_settings')->insert([
            ['id' => Str::uuid(), 'key' => 'site_name', 'value' => json_encode(['en' => 'Aziz'])],
            ['id' => Str::uuid(), 'key' => 'sms_credentials', 'value' => json_encode(['token' => 'secret'])],
        ]);
    }

    private function user(string $email): string
    {
        return User::create(['email' => $email, 'password' => 'x'])->id;
    }

    private function order(string $no, string $cust, ?string $token, ?string $reseller): string
    {
        $id = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $id, 'order_number' => $no, 'customer_id' => $cust, 'customer_name' => 'C', 'customer_phone' => '019', 'customer_address' => 'Dhaka',
            'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 250, 'total' => 250, 'invoice_share_token' => $token, 'reseller_id' => $reseller]);
        return $id;
    }

    private function gw(?string $uid, array $req): array
    {
        return (new Gateway(new Access($uid)))->run($req);
    }

    public function test_anonymous_sees_only_active_products_and_their_images(): void
    {
        $r = $this->gw(null, ['table' => 'products', 'select' => '*, product_images(*)']);
        $this->assertNull($r['error']);
        $this->assertCount(1, $r['data']);
        $this->assertSame('Active Mug', $r['data'][0]['name_en']);
        $this->assertCount(1, $r['data'][0]['product_images']);
        $imgs = $this->gw(null, ['table' => 'product_images', 'select' => '*']);
        $this->assertCount(1, $imgs['data'], 'images of inactive products stay hidden');
    }

    public function test_staff_sees_everything(): void
    {
        $this->assertCount(2, $this->gw($this->staffId, ['table' => 'products', 'select' => '*'])['data']);
        $this->assertCount(4, $this->gw($this->staffId, ['table' => 'orders', 'select' => 'id'])['data']);
    }

    public function test_orders_visibility_rules(): void
    {
        $this->assertEmpty($this->gw(null, ['table' => 'orders', 'select' => 'id,order_number'])['data'], 'a share token on an order must not let a guest list it');
        $mine = $this->gw($this->resellerUserId, ['table' => 'orders', 'select' => 'order_number']);
        $this->assertSame(['A-3'], array_column($mine['data'], 'order_number'), 'reseller sees only own orders');
        $stranger = $this->gw($this->user('nobody@example.com'), ['table' => 'orders', 'select' => 'id']);
        $this->assertSame([], $stranger['data']);
    }

    public function test_order_items_follow_the_order_rules(): void
    {
        $mine = $this->gw($this->resellerUserId, ['table' => 'order_items', 'select' => '*']);
        $this->assertCount(1, $mine['data']);
        $this->assertSame([], $this->gw(null, ['table' => 'order_items', 'select' => '*'])['data']);
        $this->assertCount(2, $this->gw($this->staffId, ['table' => 'order_items', 'select' => '*'])['data']);
    }

    public function test_customer_checkout_can_insert_pending_order_only(): void
    {
        $base = ['order_number' => 'N-100', 'customer_id' => $this->cust, 'customer_name' => 'X', 'customer_phone' => '01', 'customer_address' => 'D', 'subtotal' => 10, 'total' => 10];
        $ok = $this->gw(null, ['table' => 'orders', 'action' => 'insert', 'values' => $base, 'returning' => 'id,status']);
        $this->assertNull($ok['error'], json_encode($ok));
        $this->assertSame('pending', $ok['data'][0]['status']);
        $bad = $this->gw(null, ['table' => 'orders', 'action' => 'insert', 'values' => ['order_number' => 'N-101', 'status' => 'delivered'] + $base]);
        $this->assertSame('42501', $bad['error']['code']);
        $this->assertSame(0, DB::table('orders')->where('order_number', 'N-101')->count(), 'rejected insert is rolled back');
        // A shop order cannot carry reseller money, a source or an advance already marked paid (courier would collect less).
        $rid = (string) \Illuminate\Support\Str::uuid();
        $ru = \App\Models\User::create(['email' => 'victim-rs@example.com', 'password' => 'pass12345']);
        DB::table('resellers')->insert(['id' => $rid, 'user_id' => $ru->id, 'full_name' => 'R', 'phone' => '01899999999', 'email' => 'victim-rs@example.com', 'business_name' => 'R', 'status' => 'approved', 'wallet_balance' => 0, 'pending_balance' => 0, 'total_withdrawn' => 0, 'prepaid_balance' => 0]);
        foreach ([['reseller_id' => $rid, 'reseller_profit' => 500], ['reseller_customer_paid' => 10], ['reseller_external_id' => 'x#1'], ['order_source' => 'api'],
            ['advance_payment_status' => 'paid', 'advance_payment_amount' => 10]] as $i => $extra) {
            $r = $this->gw(null, ['table' => 'orders', 'action' => 'insert', 'values' => ['order_number' => 'N-2' . $i] + $extra + $base]);
            $this->assertSame('42501', $r['error']['code'] ?? null, json_encode($extra));
        }
        $this->assertSame(0, DB::table('orders')->where('order_number', 'like', 'N-2%')->count());
        $this->assertEquals(0, DB::table('resellers')->where('id', $rid)->value('pending_balance'), 'no profit credited by a rejected insert');
        $adv = $this->gw(null, ['table' => 'orders', 'action' => 'insert', 'values' => ['order_number' => 'N-300', 'requires_advance_payment' => true, 'advance_payment_status' => 'pending', 'advance_payment_amount' => 5] + $base]);
        $this->assertNull($adv['error'], 'an advance that is still due is a normal shop order');
    }

    public function test_only_staff_can_update_or_delete(): void
    {
        $deny = $this->gw(null, ['table' => 'products', 'action' => 'update', 'values' => ['price' => 1], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $this->activeProduct]], 'returning' => '*']);
        $this->assertSame([], $deny['data']);
        $this->assertEquals(250, DB::table('products')->where('id', $this->activeProduct)->value('price'));
        $ok = $this->gw($this->staffId, ['table' => 'products', 'action' => 'update', 'values' => ['price' => 300], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $this->activeProduct]], 'returning' => '*', 'single' => 'single']);
        $this->assertSame(300, $ok['data']['price']);
        $del = $this->gw(null, ['table' => 'products', 'action' => 'delete', 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $this->activeProduct]], 'returning' => 'id']);
        $this->assertSame([], $del['data']);
        $this->assertSame(2, DB::table('products')->count());
    }

    public function test_hidden_settings_are_not_exposed(): void
    {
        $keys = array_column($this->gw(null, ['table' => 'site_settings', 'select' => 'key'])['data'], 'key');
        $this->assertSame(['site_name'], $keys);
        $this->assertCount(2, $this->gw($this->staffId, ['table' => 'site_settings', 'select' => 'key'])['data']);
    }

    public function test_tables_without_policy_are_unreachable(): void
    {
        $r = $this->gw($this->staffId, ['table' => 'customer_otps', 'select' => '*']);
        $this->assertSame('42P01', $r['error']['code']);
        $r = $this->gw($this->staffId, ['table' => 'users', 'select' => '*']);
        $this->assertSame('42P01', $r['error']['code']);
    }

    public function test_embeds_aliases_inner_and_filters_on_embeds(): void
    {
        $r = $this->gw(null, ['table' => 'products', 'select' => 'id, product_variants(id, stock, size:sizes(name))', 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $this->activeProduct]], 'single' => 'single']);
        $this->assertNull($r['error'], json_encode($r));
        $this->assertSame('M', $r['data']['product_variants'][0]['size']['name']);
        $this->assertSame(7, $r['data']['product_variants'][0]['stock']);

        $inner = $this->gw($this->staffId, ['table' => 'product_variants', 'select' => 'id, products!inner(id, is_active)', 'filters' => [['col' => 'products.is_active', 'op' => 'eq', 'val' => true]]]);
        $this->assertNull($inner['error'], json_encode($inner));
        $this->assertCount(1, $inner['data']);
        $none = $this->gw($this->staffId, ['table' => 'product_variants', 'select' => 'id, products!inner(id)', 'filters' => [['col' => 'products.is_active', 'op' => 'eq', 'val' => false]]]);
        $this->assertSame([], $none['data']);

        $fk = $this->gw($this->staffId, ['table' => 'order_items', 'select' => '*, products:product_id(id)', 'limit' => 1]);
        $this->assertNull($fk['error'], json_encode($fk));
    }

    public function test_filters_order_range_count_single(): void
    {
        $r = $this->gw($this->staffId, ['table' => 'orders', 'select' => 'order_number', 'order' => [['col' => 'order_number', 'asc' => false]], 'range' => [0, 1], 'count' => 'exact']);
        $this->assertSame(['A-4', 'A-3'], array_column($r['data'], 'order_number'));
        $this->assertSame(4, $r['count']);
        $head = $this->gw($this->staffId, ['table' => 'orders', 'select' => '*', 'count' => 'exact', 'head' => true, 'filters' => [['col' => 'status', 'op' => 'eq', 'val' => 'pending']]]);
        $this->assertSame(4, $head['count']);
        $in = $this->gw($this->staffId, ['table' => 'orders', 'select' => 'order_number', 'filters' => [['col' => 'order_number', 'op' => 'in', 'val' => ['A-1', 'A-2']]]]);
        $this->assertCount(2, $in['data']);
        $or = $this->gw($this->staffId, ['table' => 'orders', 'select' => 'order_number', 'or' => ['order_number.ilike.%A-1%,order_number.ilike.%A-4%']]);
        $this->assertCount(2, $or['data']);
        $none = $this->gw($this->staffId, ['table' => 'orders', 'select' => 'id', 'filters' => [['col' => 'order_number', 'op' => 'eq', 'val' => 'zzz']], 'single' => 'single']);
        $this->assertSame('PGRST116', $none['error']['code']);
        $maybe = $this->gw($this->staffId, ['table' => 'orders', 'select' => 'id', 'filters' => [['col' => 'order_number', 'op' => 'eq', 'val' => 'zzz']], 'single' => 'maybe']);
        $this->assertNull($maybe['data']);
        $this->assertNull($maybe['error']);
    }

    public function test_value_types_match_what_the_frontend_expects(): void
    {
        $r = $this->gw($this->staffId, ['table' => 'products', 'select' => 'is_active, price, created_at, id', 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $this->activeProduct]], 'single' => 'single'])['data'];
        $this->assertTrue($r['is_active']);
        $this->assertSame(250, $r['price']);
        $this->assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}\+00:00$/', $r['created_at']);
        $s = $this->gw(null, ['table' => 'site_settings', 'select' => 'value'])['data'][0]['value'];
        $this->assertSame(['en' => 'Aziz'], $s, 'json columns come back decoded');
    }

    public function test_low_privilege_staff_cannot_self_escalate_via_the_raw_gateway(): void
    {
        $support = $this->user('support@example.com');
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $support, 'role' => 'support']);

        // a low-privilege staff member must not be able to grant themselves super_admin directly
        $r = $this->gw($support, ['table' => 'user_roles', 'action' => 'insert', 'values' => ['user_id' => $support, 'role' => 'super_admin']]);
        $this->assertNotNull($r['error']);
        $this->assertFalse(DB::table('user_roles')->where('user_id', $support)->where('role', 'super_admin')->exists());

        // ...nor grant themselves an arbitrary permission override
        DB::table('permissions')->insert(['id' => Str::uuid(), 'key' => 'team.manage', 'label' => 'Manage team', 'group_name' => 'team']);
        $r = $this->gw($support, ['table' => 'user_permissions', 'action' => 'insert', 'values' => ['user_id' => $support, 'permission' => 'team.manage', 'permission_key' => 'team.manage', 'override_type' => 'grant']]);
        $this->assertNotNull($r['error']);
        $this->assertFalse(DB::table('user_permissions')->where('user_id', $support)->exists());

        // ...nor rewrite what their own role is allowed to do
        $r = $this->gw($support, ['table' => 'role_permissions', 'action' => 'insert', 'values' => ['role' => 'support', 'permission_key' => 'team.manage']]);
        $this->assertNotNull($r['error']);
        // Assert specifically that the attempted insert didn't land (not that 'support' has zero
        // role_permissions rows at all -- it legitimately has some, e.g. landing.view/landing.manage,
        // seeded by migration so every staff role keeps landing-page access after that gate was added).
        $this->assertFalse(DB::table('role_permissions')->where('role', 'support')->where('permission_key', 'team.manage')->exists());

        // ...nor edit a colleague's team profile
        $other = $this->user('colleague@example.com');
        DB::table('team_profiles')->insert(['id' => Str::uuid(), 'user_id' => $other, 'display_name' => 'Colleague', 'is_active' => 1]);
        $r = $this->gw($support, ['table' => 'team_profiles', 'action' => 'update', 'values' => ['display_name' => 'Hijacked'], 'filters' => [['col' => 'user_id', 'op' => 'eq', 'val' => $other]]]);
        $this->assertSame('Colleague', DB::table('team_profiles')->where('user_id', $other)->value('display_name'));

        // not even an admin can write user_roles through the raw gateway -- role changes only go through
        // the admin-gated manage-team function (covered by ResellerFunctionsTest::test_team_management),
        // so a compromised or buggy frontend request can never hand out a role on its own
        $r = $this->gw($this->staffId, ['table' => 'user_roles', 'action' => 'insert', 'values' => ['user_id' => $support, 'role' => 'manager']]);
        $this->assertNotNull($r['error']);
        $this->assertFalse(DB::table('user_roles')->where('user_id', $support)->where('role', 'manager')->exists());

        // but an admin CAN manage role_permissions and team_profiles directly (narrower, lower-stakes tables)
        $r = $this->gw($this->staffId, ['table' => 'role_permissions', 'action' => 'insert', 'values' => ['role' => 'support', 'permission_key' => 'team.manage']]);
        $this->assertNull($r['error']);
        $this->assertTrue(DB::table('role_permissions')->where('role', 'support')->exists());

        // and every logged-in user can still read their own role (how the frontend decides if someone is staff at all)
        $r = $this->gw($support, ['table' => 'user_roles', 'select' => 'role', 'filters' => [['col' => 'user_id', 'op' => 'eq', 'val' => $support]]]);
        $this->assertNull($r['error']);
        $this->assertNotEmpty($r['data']);
    }

    public function test_courier_config_and_accounting_ledgers_are_admin_only_but_couriers_are_staff_readable(): void
    {
        $support = $this->user('support2@example.com');
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $support, 'role' => 'support']);
        $courierId = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $courierId, 'name' => 'Pathao', 'code' => 'pathao', 'is_active' => 1]);

        // any staff can read the courier list while processing an order/shipment...
        $r = $this->gw($support, ['table' => 'couriers', 'select' => 'id,name']);
        $this->assertNull($r['error']);
        $this->assertNotEmpty($r['data']);
        // ...but only an admin can change courier config (API keys etc. live here)
        $r = $this->gw($support, ['table' => 'couriers', 'action' => 'update', 'values' => ['is_active' => false], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $courierId]]]);
        $this->assertSame(1, DB::table('couriers')->where('id', $courierId)->value('is_active'));
        $r = $this->gw($this->staffId, ['table' => 'couriers', 'action' => 'update', 'values' => ['is_active' => false], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $courierId]]]);
        $this->assertNull($r['error']);

        // a support/technical staff member cannot touch the accounting ledgers at all (frontend already
        // restricts /admin/accounting, /admin/income, /admin/expenses to admins -- the backend must match)
        DB::table('income_categories')->insert(['id' => $catId = (string) Str::uuid(), 'name' => 'Sales']);
        $r = $this->gw($support, ['table' => 'incomes', 'action' => 'insert', 'values' => ['category_id' => $catId, 'amount' => 500, 'description' => 'x', 'income_date' => now()->toDateString()]]);
        $this->assertNotNull($r['error']);
        $this->assertSame(0, DB::table('incomes')->count());
        $r = $this->gw($this->staffId, ['table' => 'incomes', 'action' => 'insert', 'values' => ['category_id' => $catId, 'amount' => 500, 'description' => 'x', 'income_date' => now()->toDateString()]]);
        $this->assertNull($r['error']);
    }

    public function test_http_endpoint_anonymous_and_with_token(): void
    {
        $this->postJson('/api/db', ['table' => 'products', 'select' => 'id'])->assertOk()->assertJsonCount(1, 'data');
        $token = User::find($this->staffId)->createToken('t')->plainTextToken;
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->postJson('/api/db', ['table' => 'products', 'select' => 'id'])->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_blank_settings_boxes_stay_blank_over_http(): void
    {
        $token = User::find($this->staffId)->createToken('t')->plainTextToken;
        $this->withToken($token)->postJson('/api/db', ['table' => 'site_settings', 'action' => 'insert', 'values' => ['key' => 'purchase_info', 'value' => ['return_policy' => '']]])->assertOk();
        $this->assertSame(['return_policy' => ''], json_decode((string) DB::table('site_settings')->where('key', 'purchase_info')->value('value'), true));
    }
}
