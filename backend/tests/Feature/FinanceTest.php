<?php

namespace Tests\Feature;

use App\Domain\Ctx;
use App\Domain\Writer;
use App\Gateway\Access;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    private string $token;
    private string $staff;
    private string $customer;
    private string $product;

    protected function setUp(): void
    {
        parent::setUp();
        $this->staff = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $this->staff, 'role' => 'super_admin']);
        $this->token = $this->postJson('/api/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        $this->customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->customer, 'name' => 'C', 'phone' => '01700000000']);
        $this->product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 500, 'is_active' => 1]);
        Ctx::begin(new Access($this->staff));
        DB::table('site_settings')->insert(['id' => Str::uuid(), 'key' => 'order_finance_config',
            'value' => json_encode(['cod_fee_percent' => 1, 'estimate_inside_dhaka' => 60, 'estimate_outside_dhaka' => 120])]);
    }

    private function rpc(string $fn, array $args = [], ?string $token = null)
    {
        $this->app['auth']->forgetGuards(); // each call signs in with its own token
        return $this->postJson('/api/rpc', ['fn' => $fn, 'args' => $args], ['Authorization' => 'Bearer '.($token ?? $this->token)]);
    }

    private function order(string $number, string $status, array $extra = [], int $qty = 1): string
    {
        $o = Writer::insert('orders', array_merge(['order_number' => $number, 'customer_id' => $this->customer, 'customer_name' => 'C', 'customer_phone' => '01700000000',
            'customer_address' => 'Dhaka', 'status' => 'pending', 'payment_status' => 'pending', 'shipping_zone' => 'inside_dhaka',
            'shipping_cost' => 60, 'subtotal' => 500 * $qty, 'total' => 500 * $qty + 60], $extra));
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $o['id'], 'product_id' => $this->product, 'product_name' => 'Mug',
            'quantity' => $qty, 'product_price' => 500, 'total' => 500 * $qty, 'cost_price' => 300]);
        foreach (['pending' => [], 'confirmed' => ['confirmed'], 'shipped' => ['confirmed', 'shipped'], 'delivered' => ['confirmed', 'shipped', 'delivered'],
            'returned' => ['confirmed', 'shipped', 'returned']][$status] as $step) {
            Writer::update('orders', ['id' => $o['id']], ['status' => $step]);
        }
        return $o['id'];
    }

    public function test_dashboard_summary_counts_orders_by_status(): void
    {
        $this->order('A1', 'pending');
        $this->order('A2', 'delivered');
        $s = $this->rpc('admin_dashboard_summary')->assertOk()->json('data');
        $this->assertSame(2, $s['total']);
        $this->assertSame(1, $s['pending']);
        $this->assertSame(1, $s['delivered']);
        $this->assertSame(560, $s['pendingValue']);
        $this->assertSame(560, $s['totalRevenue']);
        $this->assertSame(1, $s['products']);
        $this->assertSame(1, $s['customersTotal']);
    }

    public function test_delivery_date_is_recorded_when_an_order_is_delivered(): void
    {
        $id = $this->order('D1', 'delivered');
        $this->assertNotNull(DB::table('orders')->where('id', $id)->value('delivered_at'));
        $this->assertNull(DB::table('orders')->where('id', $this->order('D2', 'shipped'))->value('delivered_at'));
    }

    public function test_profit_counts_delivered_orders_and_returns_as_losses(): void
    {
        $this->order('P1', 'delivered');               // 500 + 60 ship, cost 300, courier est 60, COD 1% of (560-60)=5
        $ret = $this->order('P2', 'returned');
        DB::table('orders')->where('id', $ret)->update(['courier_return_charge' => 90]);
        $this->order('P3', 'shipped');                 // pipeline, not counted
        $r = $this->rpc('admin_finance_report')->assertOk()->json('data');
        $this->assertSame(1, $r['delivered_orders']);
        $this->assertEquals(500, $r['sales']);
        $this->assertEquals(60, $r['customer_shipping']);
        $this->assertEquals(300, $r['goods_cost']);
        $this->assertEquals(60, $r['courier_charge']);
        $this->assertEquals(5, $r['cod_charge']);
        $this->assertEquals(195, $r['order_profit']);
        $this->assertSame(1, $r['returned_orders']);
        $this->assertEquals(-90, $r['return_loss']);
        $this->assertEquals(105, $r['net_profit']);
        $this->assertSame(1, $r['pipeline_orders']);
    }

    public function test_reseller_orders_deduct_the_resellers_profit_and_own_courier_orders_count_only_the_cost_price(): void
    {
        $ru = User::create(['email' => 'r@example.com', 'password' => 'x'])->id;
        $reseller = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $reseller, 'user_id' => $ru, 'full_name' => 'R', 'business_name' => 'RB', 'phone' => '018', 'status' => 'approved']);
        $this->order('R1', 'delivered', ['reseller_id' => $reseller, 'reseller_profit' => 100, 'reseller_base_amount' => 380, 'reseller_sale_amount' => 500,
            'reseller_packaging_cost' => 20, 'courier_source' => 'aziz_bazar']);
        $this->order('R2', 'delivered', ['reseller_id' => $reseller, 'reseller_profit' => 100, 'reseller_base_amount' => 380, 'reseller_sale_amount' => 500,
            'reseller_packaging_cost' => 20, 'courier_source' => 'reseller']);
        $rows = collect($this->rpc('admin_finance_report', ['_with_orders' => true])->assertOk()->json('data.orders'))->keyBy('order_number');
        // R1: 500 + 60 − 300 − courier 60 − COD 5 − reseller 100
        $this->assertEquals(95, $rows['R1']['profit']);
        $this->assertEquals(100, $rows['R1']['reseller_share']);
        // R2: Aziz Bazar gets base + packaging (400) from the wallet; courier and cash stay with the reseller.
        $this->assertEquals(400, $rows['R2']['sales']);
        $this->assertEquals(0, $rows['R2']['courier_charge']);
        $this->assertEquals(100, $rows['R2']['profit']);

        // The Orders list shows the same money, with the reseller's share taken off.
        $this->order('R3', 'pending', ['reseller_id' => $reseller, 'reseller_profit' => 100, 'reseller_base_amount' => 380, 'reseller_sale_amount' => 500,
            'reseller_packaging_cost' => 20, 'courier_source' => 'aziz_bazar']);
        $list = collect($this->rpc('admin_orders_page', ['_bucket' => 'all'])->assertOk()->json('data.rows'))->keyBy('order_number');
        $this->assertEquals(100, $list['R1']['money']['reseller']);
        $this->assertEquals(95, $list['R1']['money']['profit']);
        $this->assertFalse($list['R1']['money']['expected']);
        $this->assertEquals(100, $list['R3']['money']['reseller']);
        $this->assertEquals(95, $list['R3']['money']['profit']);
        $this->assertTrue($list['R3']['money']['expected']);
    }

    public function test_staff_can_record_the_real_courier_charge(): void
    {
        $id = $this->order('C1', 'delivered');
        $row = $this->rpc('staff_set_courier_charge', ['_order_id' => $id, '_courier_charge' => 70, '_cod_charge' => 4])->assertOk()->json('data');
        $this->assertEquals(70, $row['courier_charge']);
        $this->assertTrue($row['courier_charge_known']);
        $this->assertEquals(4, $row['cod_charge']);
        $this->assertEquals(70, DB::table('orders')->where('id', $id)->value('courier_delivery_charge'));
        $this->assertSame('manual', DB::table('orders')->where('id', $id)->value('courier_charge_source'));
    }

    public function test_series_buckets_and_month_close(): void
    {
        $this->order('S1', 'delivered');
        $today = now('Asia/Dhaka')->toDateString();
        $s = $this->rpc('admin_finance_series', ['_from' => $today, '_to' => $today, '_by' => 'day'])->assertOk()->json('data');
        $this->assertSame(1, $s['total']['delivered']);
        $this->rpc('admin_finance_close', ['_month' => now('Asia/Dhaka')->format('Y-m')])->assertStatus(400);
        $last = now('Asia/Dhaka')->subMonthNoOverflow()->format('Y-m');
        $this->rpc('admin_finance_close', ['_month' => $last])->assertOk()->assertJsonPath('data.closed', true);
        $this->assertCount(1, $this->rpc('admin_finance_closings')->assertOk()->json('data'));
        foreach (['products', 'ads', 'courier'] as $kind) {
            $this->rpc('admin_finance_breakdown', ['_kind' => $kind])->assertOk();
        }
    }

    public function test_staff_without_accounting_permission_cannot_see_money(): void
    {
        $u = User::create(['email' => 'packer@example.com', 'password' => 'packer-pass'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u, 'role' => 'support']);
        $t = $this->postJson('/api/auth/login', ['email' => 'packer@example.com', 'password' => 'packer-pass'])->json('data.session.access_token');
        $this->assertNotEmpty($t);
        $this->rpc('admin_dashboard_summary', [], $t)->assertOk();
        $this->rpc('admin_finance_report', [], $t)->assertStatus(403);
        $shopper = User::create(['email' => 'shop@example.com', 'password' => 'shop-pass-1'])->id;
        $t2 = $this->postJson('/api/auth/login', ['email' => 'shop@example.com', 'password' => 'shop-pass-1'])->json('data.session.access_token');
        $this->rpc('admin_dashboard_summary', [], $t2)->assertStatus(403);
    }
}
