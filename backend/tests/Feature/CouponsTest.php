<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class CouponsTest extends TestCase
{
    use RefreshDatabase;

    private ?array $cachedAdmin = null;

    private function admin(): array
    {
        if ($this->cachedAdmin) { return $this->cachedAdmin; }
        $email = 'coupadmin-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        return $this->cachedAdmin = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    private function cust(string $phone): string
    {
        $id = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $id, 'name' => 'C', 'phone' => $phone]);
        return $id;
    }

    private function product(float $price): string
    {
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => 'Coupon test product', 'slug' => 'ctp-' . substr($id, 0, 8), 'price' => $price, 'is_active' => 1]);
        return $id;
    }

    public function test_guest_cannot_manage_coupons(): void
    {
        $this->postJson('/api/functions/coupons', ['action' => 'list'])->assertStatus(401);
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'X', 'discount_type' => 'percent', 'value' => 10])->assertStatus(401);
    }

    public function test_admin_can_create_list_update_and_delete_a_coupon(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'eid50', 'discount_type' => 'percent', 'value' => 10, 'usage_limit' => 5], $h)
            ->assertOk();
        $id = DB::table('coupons')->where('code', 'EID50')->value('id');
        $this->assertNotNull($id, 'code is uppercased on create');

        $list = $this->postJson('/api/functions/coupons', ['action' => 'list'], $h)->assertOk()->json('coupons');
        $this->assertCount(1, $list);

        $this->postJson('/api/functions/coupons', ['action' => 'update', 'id' => $id, 'value' => 15], $h)->assertOk();
        $this->assertEquals(15, (float) DB::table('coupons')->where('id', $id)->value('value'));

        $this->postJson('/api/functions/coupons', ['action' => 'delete', 'id' => $id], $h)->assertOk();
        $this->assertDatabaseMissing('coupons', ['id' => $id]);
    }

    public function test_create_rejects_duplicate_code_and_invalid_percent(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'DUP', 'discount_type' => 'percent', 'value' => 10], $h)->assertOk();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'dup', 'discount_type' => 'percent', 'value' => 5], $h)->assertStatus(409);
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'BAD', 'discount_type' => 'percent', 'value' => 150], $h)->assertStatus(400);
    }

    public function test_validate_computes_discount_and_enforces_min_subtotal_and_max_discount(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', [
            'action' => 'create', 'code' => 'SAVE20', 'discount_type' => 'percent', 'value' => 20,
            'min_subtotal' => 1000, 'max_discount' => 150,
        ], $h)->assertOk();

        // Below min_subtotal → rejected.
        $this->postJson('/api/functions/coupons', ['action' => 'validate', 'code' => 'SAVE20', 'subtotal' => 500])->assertStatus(400);

        // 20% of 2000 = 400, capped at max_discount 150.
        $r = $this->postJson('/api/functions/coupons', ['action' => 'validate', 'code' => 'SAVE20', 'subtotal' => 2000])->assertOk()->json();
        $this->assertEquals(150, $r['discount']);
    }

    public function test_validate_rejects_expired_and_usage_limit_reached_and_inactive(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'OLD', 'discount_type' => 'fixed', 'value' => 50, 'ends_at' => now()->subDay()->toDateTimeString()], $h)->assertOk();
        $this->postJson('/api/functions/coupons', ['action' => 'validate', 'code' => 'OLD', 'subtotal' => 500])->assertStatus(400);

        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'CAPPED', 'discount_type' => 'fixed', 'value' => 50, 'usage_limit' => 1], $h)->assertOk();
        DB::table('coupons')->where('code', 'CAPPED')->update(['used_count' => 1]);
        $this->postJson('/api/functions/coupons', ['action' => 'validate', 'code' => 'CAPPED', 'subtotal' => 500])->assertStatus(400);

        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'OFF', 'discount_type' => 'fixed', 'value' => 50, 'is_active' => false], $h)->assertOk();
        $this->postJson('/api/functions/coupons', ['action' => 'validate', 'code' => 'OFF', 'subtotal' => 500])->assertStatus(404);
    }

    public function test_apply_counts_once_and_is_idempotent_on_retry(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'ONCE', 'discount_type' => 'fixed', 'value' => 100], $h)->assertOk();
        $couponId = DB::table('coupons')->where('code', 'ONCE')->value('id');

        $orderId = (string) Str::uuid();
        DB::table('orders')->insert([
            'id' => $orderId, 'customer_id' => $this->cust('01700000000'), 'order_number' => 'TST-' . substr($orderId, 0, 8), 'customer_name' => 'T', 'customer_phone' => '01700000000',
            'customer_address' => 'addr', 'shipping_zone' => 'inside_dhaka', 'subtotal' => 500, 'shipping_cost' => 0, 'total' => 400,
            'coupon_id' => $couponId, 'discount_amount' => 100, 'status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->postJson('/api/functions/coupons', ['action' => 'apply', 'coupon_id' => $couponId, 'order_id' => $orderId])->assertOk();
        $this->assertEquals(1, DB::table('coupons')->where('id', $couponId)->value('used_count'));

        // Retried/duplicate call (e.g. page refresh) must not double-count.
        $this->postJson('/api/functions/coupons', ['action' => 'apply', 'coupon_id' => $couponId, 'order_id' => $orderId])->assertOk();
        $this->assertEquals(1, DB::table('coupons')->where('id', $couponId)->value('used_count'));
    }

    public function test_apply_rejects_order_that_was_not_placed_with_this_coupon(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'MISMATCH', 'discount_type' => 'fixed', 'value' => 100], $h)->assertOk();
        $couponId = DB::table('coupons')->where('code', 'MISMATCH')->value('id');

        $orderId = (string) Str::uuid();
        DB::table('orders')->insert([
            'id' => $orderId, 'customer_id' => $this->cust('01700000001'), 'order_number' => 'TST-' . substr($orderId, 0, 8), 'customer_name' => 'T', 'customer_phone' => '01700000001',
            'customer_address' => 'addr', 'shipping_zone' => 'inside_dhaka', 'subtotal' => 500, 'shipping_cost' => 0, 'total' => 500,
            'coupon_id' => null, 'status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
        ]);

        $this->postJson('/api/functions/coupons', ['action' => 'apply', 'coupon_id' => $couponId, 'order_id' => $orderId])->assertStatus(422);
        $this->assertEquals(0, DB::table('coupons')->where('id', $couponId)->value('used_count'));
    }

    /**
     * Reseller orders never touch coupons at all: ManageResellers::placeOrder has no coupon
     * parameter, and its profit/wallet math is computed purely from reseller_price vs sale price.
     * This test proves coupons existing in the system doesn't change that math.
     */
    public function test_reseller_order_profit_math_is_unaffected_by_coupons_existing(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'IRRELEVANT', 'discount_type' => 'percent', 'value' => 50], $h)->assertOk();

        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'coupres@example.com', 'password' => 'rpass12', 'full_name' => 'R', 'phone' => '01799999999', 'business_name' => 'B'])->assertOk();
        $rid = DB::table('resellers')->where('email', 'coupres@example.com')->value('id');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'R', 'phone' => '01799999999', 'business_name' => 'B', 'status' => 'approved'], $h)->assertOk();
        $rh = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => 'coupres@example.com', 'password' => 'rpass12'])->json('data.session.access_token')];
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);

        $pid = $this->product(200);
        DB::table('product_reseller_prices')->insert(['product_id' => $pid, 'reseller_price' => 150, 'created_at' => now(), 'updated_at' => now()]);

        $res = $this->postJson('/api/functions/manage-resellers', [
            'action' => 'create_order', 'customer_name' => 'C', 'customer_address' => 'addr', 'customer_phone' => '01788888888',
            'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $pid, 'quantity' => 1]], 'sale_amount' => 200,
        ], $rh);
        $res->assertOk();
        $orderNumber = $res->json('order_number');
        $this->assertNotNull($orderNumber);
        $order = DB::table('orders')->where('order_number', $orderNumber)->first();
        $this->assertNull($order->coupon_id ?? null);
        $this->assertNull($order->discount_amount ?? null);
        $this->assertEquals(260.0, (float) $order->total, 'sale (200) + inside-Dhaka shipping (60), no discount applied');
    }

    public function test_a_guest_order_with_a_coupon_is_priced_by_the_server(): void
    {
        $h = $this->admin();
        $this->postJson('/api/functions/coupons', ['action' => 'create', 'code' => 'TEN', 'discount_type' => 'percent', 'value' => 10, 'usage_limit' => 1], $h)->assertOk();
        $coupon = DB::table('coupons')->where('code', 'TEN')->value('id');
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $order = fn (string $no, array $extra) => $this->postJson('/api/db', ['table' => 'orders', 'action' => 'insert', 'values' => $extra + [
            'order_number' => $no, 'customer_id' => $this->cust('8801700000001'.random_int(0, 9)), 'customer_name' => 'C', 'customer_phone' => '01700000000',
            'customer_address' => 'Mirpur, Dhaka', 'shipping_zone' => 'inside_dhaka', 'shipping_cost' => 60, 'subtotal' => 1000, 'total' => 1060,
            'status' => 'pending', 'payment_status' => 'pending',
        ]]);

        $order('CP-0', ['discount_amount' => 500]);
        $this->assertDatabaseMissing('orders', ['order_number' => 'CP-0']);

        $order('CP-1', ['coupon_id' => $coupon, 'discount_amount' => 999, 'total' => 61])->assertOk();
        $saved = DB::table('orders')->where('order_number', 'CP-1')->first();
        $this->assertEquals(100, (float) $saved->discount_amount);
        $this->assertEquals(960, (float) $saved->total);
        $this->assertEquals(1, DB::table('coupons')->where('id', $coupon)->value('used_count'));

        $order('CP-2', ['coupon_id' => $coupon]);
        $this->assertDatabaseMissing('orders', ['order_number' => 'CP-2']);
    }
}
