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
        $this->assertCount(1, $this->gw(null, ['table' => 'orders', 'select' => 'id,order_number'])['data'], 'anon only via invoice share token');
        $this->assertSame($this->orderShared, $this->gw(null, ['table' => 'orders', 'select' => 'id'])['data'][0]['id']);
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

    public function test_http_endpoint_anonymous_and_with_token(): void
    {
        $this->postJson('/api/db', ['table' => 'products', 'select' => 'id'])->assertOk()->assertJsonCount(1, 'data');
        $token = User::find($this->staffId)->createToken('t')->plainTextToken;
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->postJson('/api/db', ['table' => 'products', 'select' => 'id'])->assertOk()->assertJsonCount(2, 'data');
    }
}
