<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResellerWebsiteOrdersTest extends TestCase
{
    use RefreshDatabase;

    private string $rs; private string $rid; private string $shirt; private string $vM; private string $mug;

    protected function setUp(): void
    {
        parent::setUp();
        $u = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $admin = $this->postJson('/api/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        $ru = User::create(['email' => 'rs@example.com', 'password' => 'rs-pass-12']);
        $this->rid = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->rid, 'user_id' => $ru->id, 'full_name' => 'Rafi', 'phone' => '01822222222', 'email' => 'rs@example.com',
            'business_name' => 'Rafi Mart', 'status' => 'approved', 'wallet_balance' => 0, 'pending_balance' => 0, 'total_withdrawn' => 0, 'prepaid_balance' => 1000]);
        $this->rs = $this->postJson('/api/auth/login', ['email' => 'rs@example.com', 'password' => 'rs-pass-12'])->json('data.session.access_token');
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10, 'min_withdraw_amount' => 500]);
        $this->shirt = (string) Str::uuid(); $this->mug = (string) Str::uuid();
        DB::table('products')->insert([
            ['id' => $this->shirt, 'name_en' => 'Cotton Shirt', 'slug' => 'cotton-shirt', 'price' => 800, 'is_active' => 1, 'sku' => 'SH-1'],
            ['id' => $this->mug, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 200, 'is_active' => 1, 'sku' => null],
        ]);
        $m = (string) Str::uuid(); $l = (string) Str::uuid();
        DB::table('sizes')->insert([['id' => $m, 'name' => 'M', 'sort_order' => 1, 'is_active' => 1], ['id' => $l, 'name' => 'L', 'sort_order' => 2, 'is_active' => 1]]);
        $this->vM = (string) Str::uuid();
        DB::table('product_variants')->insert([['id' => $this->vM, 'product_id' => $this->shirt, 'size_id' => $m, 'stock' => 5, 'sku_suffix' => 'M'], ['id' => (string) Str::uuid(), 'product_id' => $this->shirt, 'size_id' => $l, 'stock' => 5, 'sku_suffix' => 'L']]);
        DB::table('product_reseller_prices')->insert([['product_id' => $this->shirt, 'reseller_price' => 500, 'suggested_selling_price' => 750], ['product_id' => $this->mug, 'reseller_price' => 120, 'suggested_selling_price' => null]]);
        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'admin_assign', 'reseller_id' => $this->rid, 'plan_id' => $planId], ['Authorization' => 'Bearer ' . $admin])->assertOk();
    }

    private function fn(array $body)
    {
        $this->app['auth']->forgetGuards();
        return $this->postJson('/api/functions/reseller-website-orders', $body, ['Authorization' => 'Bearer ' . $this->rs]);
    }

    public function test_shopify_connect_list_match_and_send_once(): void
    {
        Http::fake([
            'rafi.myshopify.com/admin/api/*/shop.json' => Http::response(['shop' => ['name' => 'Rafi Shop']]),
            'rafi.myshopify.com/admin/api/*/orders.json*' => Http::response(['orders' => [[
                'id' => 5501, 'name' => '#1001', 'created_at' => '2026-12-27T10:00:00Z', 'total_price' => '1570.00', 'total_outstanding' => '1370.00', 'financial_status' => 'partially_paid',
                'note' => 'Call first', 'shipping_address' => ['name' => 'Karim', 'phone' => '+8801712345678', 'address1' => 'House 5', 'city' => 'Dhaka'],
                'line_items' => [['id' => 1, 'title' => 'Cotton Shirt', 'variant_title' => 'M', 'sku' => 'sh-1-m', 'quantity' => 2, 'price' => '700.00', 'total_discount' => '0'],
                    ['id' => 2, 'title' => 'My own bag', 'sku' => 'BAG-9', 'quantity' => 1, 'price' => '100.00', 'total_discount' => '0']],
            ]]]),
        ]);
        $this->fn(['action' => 'shopify_connect', 'shop' => 'rafi', 'token' => 'nope'])->assertStatus(400);
        $this->fn(['action' => 'shopify_connect', 'shop' => 'https://rafi.myshopify.com/', 'token' => 'shpat_' . str_repeat('a', 32)])->assertOk()->assertJsonPath('shop', 'rafi.myshopify.com');
        $stored = DB::table('reseller_shop_connections')->first();
        $this->assertStringNotContainsString('shpat_', $stored->access_token); // encrypted at rest
        $list = $this->fn(['action' => 'status'])->assertOk()->json('connections');
        $this->assertArrayNotHasKey('access_token', $list[0]);

        $o = $this->fn(['action' => 'shopify_orders', 'id' => $stored->id])->assertOk()->json('orders.0');
        $this->assertSame('rafi.myshopify.com#5501', $o['ref']);
        $this->assertSame(['01712345678', 'inside_dhaka', 200.0], [preg_replace('/^\+?88/', '', $o['customer']['phone']), $o['zone'], (float) $o['paid']]);
        $this->assertSame($this->vM, $o['lines'][0]['match']['variant_id']);
        $this->assertNull($o['lines'][1]['match']);

        $order = ['external_id' => $o['ref'], 'external_number' => $o['number'], 'source_site' => $o['site'], 'source' => 'shopify', 'customer' => $o['customer'], 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $this->shirt, 'variant_id' => $this->vM, 'quantity' => 2]], 'sale_amount' => 1400, 'customer_paid' => 200, 'notes' => 'Call first'];
        $q = $this->fn(['action' => 'preview', 'order' => $order])->assertOk()->json();
        $this->assertTrue($q['ok']);
        $this->assertEquals(1260, $q['quote']['money']['courier_collects']);
        $this->assertSame('new', $q['risk']['level']);
        $this->fn(['action' => 'send', 'order' => $order])->assertOk()->assertJsonPath('success', true);
        $this->fn(['action' => 'send', 'order' => $order])->assertOk()->assertJsonPath('duplicate', true);
        $row = DB::table('orders')->first();
        $this->assertSame(['shopify', 'rafi.myshopify.com', '1001'], [$row->order_source, $row->source_site, $row->external_number]);
        $this->assertSame('RS-', substr($this->fn(['action' => 'shopify_orders', 'id' => $stored->id])->json('orders.0.sent.order_number'), 0, 3));
    }

    public function test_csv_template_and_shopify_export(): void
    {
        $tpl = "order,customer_name,phone,address,city,sku,product,quantity,line_total,order_total,paid,note\n"
            . "W-77,Nadia,01912345678,Road 3,Cumilla,SH-1-M,,1,900,1020,1020,\n"
            . "W-77,,,,,,Mug,2,240,,,\n"
            . "W-78,Rahim,01812345678,House 9,Dhaka,UNKNOWN,Thing,1,500,560,0,\n";
        $orders = $this->fn(['action' => 'csv_parse', 'csv' => $tpl, 'site' => 'myshop.com'])->assertOk()->json('orders');
        $this->assertCount(2, $orders);
        $this->assertSame('myshop.com#W-77', $orders[0]['ref']);
        $this->assertSame([$this->vM, $this->mug], [$orders[0]['lines'][0]['match']['variant_id'], $orders[0]['lines'][1]['match']['product_id']]);
        $this->assertEquals([1020, 1020, 'outside_dhaka'], [$orders[0]['site_total'], $orders[0]['paid'], $orders[0]['zone']]);
        $this->assertNull($orders[1]['lines'][0]['match']);
        $this->assertSame('inside_dhaka', $orders[1]['zone']);

        $shop = "Name,Financial Status,Total,Lineitem quantity,Lineitem name,Lineitem price,Lineitem sku,Shipping Name,Shipping Phone,Shipping Address1,Shipping City,Notes\n"
            . "#1002,paid,1520,2,Cotton Shirt - M,700,SH-1-M,Karim,01712345678,House 5,Dhaka,\n";
        $s = $this->fn(['action' => 'csv_parse', 'csv' => "\xEF\xBB\xBF" . $shop])->assertOk()->json('orders.0');
        $this->assertSame(['shopify-csv#1002', 1520.0, 1520.0, 'inside_dhaka'], [$s['ref'], (float) $s['site_total'], (float) $s['paid'], $s['zone']]);
        $this->fn(['action' => 'csv_parse', 'csv' => "a,b\n1,2"])->assertStatus(400);
    }

    public function test_needs_premium(): void
    {
        DB::table('reseller_subscriptions')->delete();
        $this->fn(['action' => 'status'])->assertOk()->assertJsonPath('premium', false);
        $this->fn(['action' => 'csv_parse', 'csv' => "order\n1"])->assertStatus(403);
    }

    public function test_csv_quoted_lines_and_send_again_after_cancel(): void
    {
        $csv = "order,customer_name,phone,address,city,sku,product,quantity,line_total,order_total,paid,note\n"
            . "W-9,Nadia,01912345678,\"Flat 4B,\nRoad 11\",Dhaka,SH-1-M,,1,900,960,0,\"call, then\nsend\"\n";
        $o = $this->fn(['action' => 'csv_parse', 'csv' => $csv, 'site' => 'myshop.com'])->assertOk()->json('orders');
        $this->assertCount(1, $o);
        $this->assertStringContainsString('Road 11', $o[0]['customer']['address']);
        $this->assertSame("call, then\nsend", $o[0]['note']);

        $order = ['external_id' => 'myshop.com#W-9', 'external_number' => 'W-9', 'source_site' => 'myshop.com', 'source' => 'csv', 'customer' => $o[0]['customer'], 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $this->shirt, 'variant_id' => $this->vM, 'quantity' => 1]], 'customer_total' => 960];
        $first = $this->fn(['action' => 'send', 'order' => $order])->assertOk()->json('order_number');
        $this->assertTrue($this->fn(['action' => 'send', 'order' => $order])->json('duplicate'));
        DB::table('orders')->where('order_number', $first)->update(['status' => 'cancelled']);
        $again = $this->fn(['action' => 'send', 'order' => $order])->assertOk()->json();
        $this->assertArrayNotHasKey('duplicate', $again);
        $this->assertNotSame($first, $again['order_number']);
        $this->assertSame('myshop.com#W-9-r2', DB::table('orders')->where('order_number', $again['order_number'])->value('reseller_external_id'));
        $list = $this->fn(['action' => 'csv_parse', 'csv' => $csv, 'site' => 'myshop.com'])->json('orders.0.sent');
        $this->assertSame([$again['order_number'], 'pending'], [$list['order_number'], $list['status']]);
    }
}
