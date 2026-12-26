<?php

namespace Tests\Feature;

use App\Gateway\Access;
use App\Gateway\Gateway;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ProductCostPrivacyTest extends TestCase
{
    use RefreshDatabase;

    private string $product;

    protected function setUp(): void
    {
        parent::setUp();
        $this->product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 500, 'cost_price' => 300, 'extra_cost' => 15, 'is_active' => 1]);
    }

    public function test_visitors_and_resellers_cannot_read_or_filter_on_purchase_cost(): void
    {
        $gw = new Gateway(new Access(null));
        $row = $gw->run(['table' => 'products', 'action' => 'select', 'select' => 'id, price, cost_price, extra_cost'])['data'][0];
        $this->assertSame(500, $row['price']);
        $this->assertArrayNotHasKey('cost_price', $row);
        $this->assertArrayNotHasKey('extra_cost', $row);
        $star = $gw->run(['table' => 'products', 'action' => 'select', 'select' => '*'])['data'][0];
        $this->assertArrayNotHasKey('cost_price', $star);
        $filtered = $gw->run(['table' => 'products', 'action' => 'select', 'select' => 'id', 'filters' => [['col' => 'cost_price', 'op' => 'gt', 'val' => 100]]]);
        $this->assertNotNull($filtered['error']);
    }

    public function test_staff_still_see_cost_and_the_cost_rpc_works(): void
    {
        $uid = User::create(['email' => 'staff@example.com', 'password' => 'staff-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'admin']);
        $row = (new Gateway(new Access($uid)))->run(['table' => 'products', 'action' => 'select', 'select' => 'id, cost_price'])['data'][0];
        $this->assertSame(300, $row['cost_price']);
        $token = $this->postJson('/api/auth/login', ['email' => 'staff@example.com', 'password' => 'staff-pass-1'])->json('data.session.access_token');
        $this->postJson('/api/rpc', ['fn' => 'staff_product_costs', 'args' => ['_product_ids' => [$this->product]]], ['Authorization' => 'Bearer '.$token])
            ->assertOk()->assertJsonPath('data.0.cost_price', 300)->assertJsonPath('data.0.extra_cost', 15);
    }

    public function test_reviewer_phone_is_only_for_staff(): void
    {
        DB::table('product_reviews')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->product, 'customer_name' => 'R', 'customer_phone' => '01711111111',
            'rating' => 5, 'is_approved' => 1]);
        $row = (new Gateway(new Access(null)))->run(['table' => 'product_reviews', 'action' => 'select', 'select' => '*'])['data'][0];
        $this->assertSame('R', $row['customer_name']);
        $this->assertArrayNotHasKey('customer_phone', $row);
        $uid = User::create(['email' => 'staff2@example.com', 'password' => 'staff-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'admin']);
        $staff = (new Gateway(new Access($uid)))->run(['table' => 'product_reviews', 'action' => 'select', 'select' => '*'])['data'][0];
        $this->assertSame('01711111111', $staff['customer_phone']);
    }

    public function test_public_settings_never_carry_keys_or_tokens(): void
    {
        foreach (['meta_tracking_config' => ['pixel_id' => '123', 'capi_access_token' => 'EAAB-secret'], 'sms_config' => ['is_enabled' => true, 'api_key' => 'sms-secret'],
            'payment_gateway' => ['uddoktapay_enabled' => true, 'uddoktapay_api_key' => 'pay-secret', 'nested' => ['client_secret' => 'x', 'ok' => 1]]] as $k => $v) {
            DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => $k, 'value' => json_encode($v)]);
        }
        $gw = new Gateway(new Access(null));
        $rows = collect($gw->run(['table' => 'site_settings', 'action' => 'select', 'select' => 'key,value'])['data'])->pluck('value', 'key');
        $this->assertSame(['pixel_id' => '123'], $rows['meta_tracking_config']);
        $this->assertSame(['is_enabled' => true], $rows['sms_config']);
        $this->assertSame(['uddoktapay_enabled' => true, 'nested' => ['ok' => 1]], $rows['payment_gateway']);
        $probe = $gw->run(['table' => 'site_settings', 'action' => 'select', 'select' => 'key', 'filters' => [['col' => 'value', 'op' => 'ilike', 'val' => '%secret%']]]);
        $this->assertNotNull($probe['error'], 'visitors cannot search inside setting values');
        $uid = User::create(['email' => 'staff3@example.com', 'password' => 'staff-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'admin']);
        $staff = collect((new Gateway(new Access($uid)))->run(['table' => 'site_settings', 'action' => 'select', 'select' => 'key,value'])['data'])->pluck('value', 'key');
        $this->assertSame('EAAB-secret', $staff['meta_tracking_config']['capi_access_token']);
    }

    public function test_a_shop_order_line_takes_its_cost_from_the_product(): void
    {
        $cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cust, 'name' => 'C', 'phone' => '017']);
        $order = (string) Str::uuid();
        DB::table('orders')->insert(['id' => $order, 'order_number' => 'S-1', 'customer_id' => $cust, 'customer_name' => 'C', 'customer_phone' => '017',
            'customer_address' => 'Dhaka', 'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 500, 'total' => 500]);
        // The shop no longer sees the cost, so it sends 0; the server keeps the real cost.
        $res = (new Gateway(new Access(null)))->run(['table' => 'order_items', 'action' => 'insert', 'values' => ['order_id' => $order, 'product_id' => $this->product,
            'product_name' => 'Mug', 'quantity' => 1, 'product_price' => 500, 'total' => 500, 'cost_price' => 0]]);
        $this->assertNull($res['error']);
        $item = DB::table('order_items')->where('order_id', $order)->first();
        $this->assertEquals(300, $item->cost_price);
        $this->assertEquals(15, $item->extra_cost);
    }

    public function test_embedded_rows_can_be_ordered_and_limited(): void
    {
        foreach ([2 => 'c.jpg', 0 => 'a.jpg', 1 => 'b.jpg'] as $order => $url) {
            DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->product, 'image_url' => $url, 'sort_order' => $order]);
        }
        $gw = new Gateway(new Access(null));
        $row = $gw->run(['table' => 'products', 'action' => 'select', 'select' => 'id, product_images(image_url, sort_order)',
            'order' => [['col' => 'product_images.sort_order', 'asc' => true]], 'embedLimit' => ['product_images' => 1]])['data'][0];
        $this->assertSame([['image_url' => 'a.jpg', 'sort_order' => 0]], $row['product_images']);
        $row = $gw->run(['table' => 'products', 'action' => 'select', 'select' => 'id, product_images(image_url)',
            'order' => [['col' => 'product_images.sort_order', 'asc' => false]]])['data'][0];
        $this->assertSame(['c.jpg', 'b.jpg', 'a.jpg'], array_column($row['product_images'], 'image_url'));
    }
}
