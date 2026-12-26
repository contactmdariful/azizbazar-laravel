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

class OrdersListAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_signed_in_non_staff_user_cannot_read_the_admin_order_list(): void
    {
        User::create(['email' => 'shopper@example.com', 'password' => 'shopper-pass']);
        $token = $this->postJson('/api/auth/login', ['email' => 'shopper@example.com', 'password' => 'shopper-pass'])->json('data.session.access_token');
        foreach (['admin_orders_page', 'admin_orders_list'] as $fn) {
            $this->postJson('/api/rpc', ['fn' => $fn, 'args' => ['_bucket' => 'all']], ['Authorization' => 'Bearer '.$token])->assertStatus(403);
        }
        $this->postJson('/api/rpc', ['fn' => 'record_courier_event', 'args' => ['_order_id' => (string) Str::uuid(), '_provider' => 'steadfast', '_raw_status' => 'delivered',
            '_normalized' => 'delivered', '_source' => 'webhook', '_dedupe_key' => 'x']], ['Authorization' => 'Bearer '.$token])->assertStatus(403);
    }

    public function test_each_row_carries_products_and_the_customers_earlier_orders(): void
    {
        $staff = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $staff->id, 'role' => 'super_admin']);
        $token = $this->postJson('/api/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        $product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $product, 'name_en' => 'Rack', 'slug' => 'rack', 'price' => 10, 'is_active' => 1]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $product, 'image_url' => '/rack.jpg', 'sort_order' => 0]);
        $customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $customer, 'name' => 'C', 'phone' => '01700000000']);
        Ctx::begin(new Access($staff->id));
        foreach (['pending' => '01700000000', 'delivered' => '+8801700000000', 'cancelled' => '8801700000000'] as $status => $phone) {
            $order = Writer::insert('orders', ['order_number' => 'T-'.$status, 'customer_id' => $customer, 'customer_name' => 'C', 'customer_phone' => $phone,
                'customer_address' => 'Dhaka', 'status' => $status, 'payment_status' => 'pending', 'subtotal' => 100, 'total' => 100]);
        }
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $order['id'], 'product_id' => $product, 'product_name' => 'Rack', 'quantity' => 2, 'product_price' => 10, 'total' => 20]);

        DB::table('orders')->where('id', $order['id'])->update(['consignment_id' => 'C1']);
        foreach (['old parcel note' => 'C0', 'Rider is on the way' => 'C1'] as $message => $cid) {
            DB::table('courier_tracking_events')->insert(['id' => (string) Str::uuid(), 'order_id' => $order['id'], 'provider' => 'steadfast', 'consignment_id' => $cid, 'raw_status' => 'tracking_update',
                'normalized_status' => 'unknown', 'message' => $message, 'event_at' => now(), 'received_at' => now(), 'source' => 'webhook', 'dedupe_key' => $message]);
        }

        $rows = $this->postJson('/api/rpc', ['fn' => 'admin_orders_page', 'args' => ['_bucket' => 'all']], ['Authorization' => 'Bearer '.$token])->assertOk()->json('data.rows');
        $row = collect($rows)->firstWhere('order_number', 'T-cancelled');
        $this->assertSame(['orders' => 3, 'delivered' => 1, 'failed' => 1], $row['customer_history']);
        $this->assertSame('/rack.jpg', $row['items'][0]['image_url']);
        $this->assertSame(2, $row['items'][0]['quantity']);
        $this->assertSame('Rider is on the way', $row['courier_message']);
    }
}
