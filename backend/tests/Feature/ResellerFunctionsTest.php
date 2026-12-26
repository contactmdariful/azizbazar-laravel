<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResellerFunctionsTest extends TestCase
{
    use RefreshDatabase;

    private function login(string $email, string $pw): array
    {
        return ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => $pw])->json('data.session.access_token')];
    }

    private function admin(string $role = 'super_admin'): array
    {
        $u = User::create(['email' => "$role@example.com", 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => $role]);
        return $this->login("$role@example.com", 'adminpass');
    }

    public function test_team_management(): void
    {
        $h = $this->admin();
        $r = $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 'm@example.com', 'password' => 'mpass12', 'role' => 'manager', 'display_name' => 'Mina'], $h)->assertOk();
        $uid = $r->json('user_id');
        $this->assertSame('Mina', DB::table('team_profiles')->where('user_id', $uid)->value('display_name'));
        $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 'm@example.com', 'password' => 'mpass12', 'role' => 'manager'], $h)->assertStatus(400);
        $this->postJson('/api/functions/manage-team', ['action' => 'reset_password', 'user_id' => $uid, 'new_password' => 'newpass1'], $h)->assertOk();
        $this->postJson('/api/auth/login', ['email' => 'm@example.com', 'password' => 'newpass1'])->assertOk();
        $this->assertSame(['m@example.com'], array_values($this->postJson('/api/functions/manage-team', ['action' => 'get_emails', 'user_ids' => [$uid]], $h)->json('emails')));
        // a manager cannot manage the team
        $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 'x@example.com', 'password' => 'xxxxxx', 'role' => 'support'], $this->login('m@example.com', 'newpass1'))->assertStatus(403);
        $this->postJson('/api/functions/manage-team', ['action' => 'remove', 'user_id' => $uid], $h)->assertOk();
        $this->assertSame(0, DB::table('user_roles')->where('user_id', $uid)->count());
    }

    public function test_reseller_email_change_otp_is_gated_on_smtp_not_the_old_resend_key(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'emailchange@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01799999999', 'business_name' => 'RS Shop'])->assertOk();
        $rh = $this->login('emailchange@example.com', 'rpass12');

        // no email_settings row at all yet: the OTP request must be refused, not silently pass
        $this->postJson('/api/functions/manage-resellers', ['action' => 'email_otp_request', 'new_email' => 'new@example.com'], $rh)
            ->assertStatus(503)->assertJsonFragment(['error' => 'Email service is not set up yet. Please contact support.']);

        // configuring SMTP (the replacement for the old Resend API key) must open the gate
        DB::table('email_settings')->insert(['id' => (string) Str::uuid(), 'provider' => 'smtp', 'enabled' => 1, 'from_email' => 'noreply@azizbazar.com', 'from_name' => 'Aziz Bazar', 'smtp_host' => '127.0.0.1', 'smtp_port' => 1, 'smtp_encryption' => 'none']);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'email_otp_request', 'new_email' => 'new@example.com'], $rh)
            ->assertStatus(502); // SMTP configured but unreachable in tests, so it fails at send time -- not at the "is it configured" gate
    }

    public function test_deactivating_a_staff_member_actually_revokes_their_access(): void
    {
        $ah = $this->admin();
        $r = $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 's@example.com', 'password' => 'spass123', 'role' => 'support'], $ah)->assertOk();
        $uid = $r->json('user_id');
        $sh = $this->login('s@example.com', 'spass123');

        // while active, the support account can use its own session normally
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh)->assertOk();

        // flipping the "Status" switch off must end their access immediately -- not just change a display flag
        $this->postJson('/api/functions/manage-team', ['action' => 'update', 'user_id' => $uid, 'is_active' => false], $ah)->assertOk();
        $this->assertSame(0, DB::table('team_profiles')->where('user_id', $uid)->value('is_active'));
        $this->assertSame(1, DB::table('user_roles')->where('user_id', $uid)->where('role', 'support')->count()); // role is untouched
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh)->assertStatus(401); // old session token was revoked
        // logging back in (login itself is role-agnostic, shared with customers/resellers) still works,
        // but every staff-only action is blocked downstream because the account is now inactive
        $sh2 = $this->login('s@example.com', 'spass123');
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh2)->assertStatus(403);

        // re-activating restores access
        $this->postJson('/api/functions/manage-team', ['action' => 'update', 'user_id' => $uid, 'is_active' => true], $ah)->assertOk();
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh2)->assertOk();
    }

    /** The admin panel's single "everything about this reseller" view (ManageResellers::detail). */
    public function test_admin_detail_aggregates_subscription_orders_landing_pages_and_withdrawals(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'detail@example.com', 'password' => 'rpass12', 'full_name' => 'Detail Reseller', 'phone' => '01712345679', 'business_name' => 'Detail Shop'])->assertOk();
        $rid = DB::table('resellers')->where('email', 'detail@example.com')->value('id');
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'Detail Reseller', 'phone' => '01712345679', 'business_name' => 'Detail Shop', 'status' => 'approved'], $ah)->assertOk();

        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $rid, 'plan_id' => $planId, 'price' => 499, 'status' => 'active', 'started_at' => now(), 'current_period_end' => now()->addDays(20), 'created_at' => now(), 'updated_at' => now()]);

        DB::table('landing_pages')->insert([
            ['id' => (string) Str::uuid(), 'owner_type' => 'reseller', 'owner_reseller_id' => $rid, 'slug' => 'lp-detail-1', 'title' => 'LP1', 'status' => 'published', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) Str::uuid(), 'owner_type' => 'reseller', 'owner_reseller_id' => $rid, 'slug' => 'lp-detail-2', 'title' => 'LP2', 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()],
        ]);

        DB::table('reseller_withdrawals')->insert([
            ['id' => (string) Str::uuid(), 'reseller_id' => $rid, 'amount' => 300, 'method' => 'bkash', 'account_number' => '01700000000', 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) Str::uuid(), 'reseller_id' => $rid, 'amount' => 500, 'method' => 'bkash', 'account_number' => '01700000000', 'status' => 'completed', 'created_at' => now(), 'updated_at' => now()],
        ]);

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-detail', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        $custId = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $custId, 'name' => 'C', 'phone' => '01800000000']);
        DB::table('orders')->insert(['id' => (string) Str::uuid(), 'customer_id' => $custId, 'order_number' => 'ORD-DETAIL-1', 'reseller_id' => $rid, 'total' => 560, 'reseller_profit' => 90, 'customer_name' => 'C', 'customer_phone' => '01800000000', 'customer_address' => 'Dhaka', 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);

        $r = $this->postJson('/api/functions/manage-resellers', ['action' => 'detail', 'reseller_id' => $rid], $ah)->assertOk();
        $this->assertSame('premium_monthly', $r->json('plan.slug'));
        $this->assertEquals(499, $r->json('subscription.price'));
        $this->assertSame(1, $r->json('orders.count'));
        $this->assertEquals(560, $r->json('orders.total_sales'));
        $this->assertEquals(90, $r->json('orders.total_profit'));
        $this->assertSame(2, $r->json('landing_pages.total'));
        $this->assertSame(1, $r->json('landing_pages.published'));
        $this->assertSame(2, $r->json('withdrawals.total_count'));
        $this->assertSame(1, $r->json('withdrawals.pending_count'));
        $this->assertEquals(300, $r->json('withdrawals.pending_amount'));
        $this->assertEquals(500, $r->json('withdrawals.completed_amount'));

        // Only staff can see this.
        $rh = $this->login('detail@example.com', 'rpass12');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'detail', 'reseller_id' => $rid], $rh)->assertStatus(403);
    }

    public function test_reseller_register_approve_order_and_wallet(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'r@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01712345678', 'business_name' => 'RS Shop'])->assertOk();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'r@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01712345678', 'business_name' => 'RS Shop'])->assertStatus(400);
        $rid = DB::table('resellers')->value('id');
        $rh = $this->login('r@example.com', 'rpass12');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'create_order'], $rh)->assertStatus(403); // pending
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'Rafi', 'phone' => '01712345678', 'business_name' => 'RS Shop', 'status' => 'approved'], $ah)->assertOk()->assertJsonPath('status_changed', true);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'status' => 'approved'], $rh)->assertStatus(403);

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01811111111', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 2]], 'sale_amount' => 500];
        // No prepaid balance yet: delivery charge (60 shipping + 10 packaging = 70) cannot be reserved, so order creation is refused.
        $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertStatus(400)->assertJsonFragment(['error' => 'Insufficient prepaid balance for delivery charge. Please top up your wallet with at least ৳70.00.']);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);
        $this->postJson('/api/functions/manage-resellers', ['sale_amount' => 100] + $body, $rh)->assertStatus(400); // below base+packaging (410)
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $this->assertEquals(90, $o->json('profit'));
        $order = DB::table('orders')->where('order_number', $o->json('order_number'))->first();
        $this->assertEquals(560, $order->total);
        $this->assertSame('pending', $order->reseller_profit_state);
        $this->assertEquals(90, DB::table('resellers')->where('id', $rid)->value('pending_balance'));
        $this->assertEquals(930, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // 1000 - 70 reserved
        $this->assertEquals(70, $order->reseller_delivery_prepaid);
        $this->assertSame(8, (int) DB::table('product_variants')->where('id', $v)->value('stock'));
        $this->assertSame(1, DB::table('inventory_movements')->where('variant_id', $v)->count());
        $this->assertSame(1, DB::table('order_items')->where('order_id', $order->id)->count());
        // cannot delete a reseller with balance
        $this->postJson('/api/functions/manage-resellers', ['action' => 'delete', 'reseller_id' => $rid], $ah)->assertStatus(400);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'set_password', 'reseller_id' => $rid, 'password' => 'brandnew'], $ah)->assertOk();
        $this->postJson('/api/auth/login', ['email' => 'r@example.com', 'password' => 'brandnew'])->assertOk();
    }

    /**
     * Overselling fix: ManageResellers::placeOrder() used to check each cart line's stock
     * independently, against the variant's raw (not-yet-decremented) stock -- so two lines for the
     * SAME variant in one cart could each individually pass the check even though their combined
     * quantity exceeds what's on the shelf (and the old code then clamped the decrement to
     * max(0, ...), silently overselling instead of failing). This is the deterministic,
     * single-request reproduction of the same class of bug the lock-then-check fix (which also
     * covers two concurrent separate orders racing the same row, not reproducible on sqlite) closes:
     * stock is now re-verified, aggregated across all lines, AFTER the variant row is locked.
     */
    public function test_two_cart_lines_for_the_same_variant_cannot_jointly_oversell_it(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'oversell@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01712340001', 'business_name' => 'RS Shop 3'])->assertOk();
        $rid = DB::table('resellers')->value('id');
        $rh = $this->login('oversell@example.com', 'rpass12');
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'Rafi', 'phone' => '01712340001', 'business_name' => 'RS Shop 3', 'status' => 'approved'], $ah)->assertOk();
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Limited Mug', 'slug' => 'limited-mug', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);

        // Two lines of 6 each (12 total) against a variant that only has 10 in stock. Each line alone
        // (6) is well within the raw stock (10), so the old per-line, pre-lock check would have passed
        // both and oversold by 2 units; the aggregated, locked check must reject the whole order.
        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01822222222', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 6], ['product_id' => $p, 'variant_id' => $v, 'quantity' => 6]], 'sale_amount' => 2500];
        $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertStatus(400)->assertJsonFragment(['error' => 'Not enough stock for Limited Mug']);

        // Nothing must have moved: no order, no order_items, no stock change, no reserved wallet balance, no inventory log.
        $this->assertSame(0, DB::table('orders')->where('customer_phone', '8801822222222')->count());
        $this->assertSame(0, DB::table('order_items')->where('product_id', $p)->count());
        $this->assertSame(10, (int) DB::table('product_variants')->where('id', $v)->value('stock'));
        $this->assertSame(1000.0, (float) DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
        $this->assertSame(0, DB::table('inventory_movements')->where('variant_id', $v)->count());

        // A cart whose combined quantity fits (4 + 4 = 8 <= 10) must still succeed, proving the fix
        // only rejects genuinely insufficient combined stock, not every multi-line cart.
        $body['items'] = [['product_id' => $p, 'variant_id' => $v, 'quantity' => 4], ['product_id' => $p, 'variant_id' => $v, 'quantity' => 4]];
        $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $this->assertSame(2, (int) DB::table('product_variants')->where('id', $v)->value('stock'));
        $this->assertSame(2, DB::table('order_items')->where('product_id', $p)->count());
    }

    public function test_admin_adding_item_to_reseller_order_recalculates_profit(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'additem@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01712345679', 'business_name' => 'RS Shop 2'])->assertOk();
        $rid = DB::table('resellers')->value('id');
        $rh = $this->login('additem@example.com', 'rpass12');
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'Rafi', 'phone' => '01712345679', 'business_name' => 'RS Shop 2', 'status' => 'approved'], $ah)->assertOk();

        $p1 = (string) Str::uuid(); $v1 = (string) Str::uuid();
        $p2 = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p1, 'name_en' => 'Mug', 'slug' => 'mug-ai', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v1, 'product_id' => $p1, 'stock' => 10]);
        DB::table('products')->insert(['id' => $p2, 'name_en' => 'Plate', 'slug' => 'plate-ai', 'price' => 120, 'is_active' => 1]);
        DB::table('product_reseller_prices')->insert(['product_id' => $p2, 'reseller_price' => 50]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);

        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01811111112', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p1, 'variant_id' => $v1, 'quantity' => 2]], 'sale_amount' => 500];
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $this->assertEquals(930, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // 1000 - (60 shipping + 10 packaging)
        $this->assertEquals(90, $o->json('profit')); // 500 - (200*2) - 10 packaging
        $orderId = DB::table('orders')->where('order_number', $o->json('order_number'))->value('id');
        $this->assertEquals(90, DB::table('resellers')->where('id', $rid)->value('pending_balance'));

        // Admin adds a new item (plate, reseller cost 50 x1), and the reseller said they'll sell it for 80.
        $this->postJson('/api/db', ['table' => 'order_items', 'action' => 'insert', 'values' => [
            'order_id' => $orderId, 'product_id' => $p2, 'product_name' => 'Plate', 'product_price' => 80, 'cost_price' => 50, 'quantity' => 1, 'total' => 80,
        ]], $ah)->assertOk();
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => [
            'subtotal' => 580, 'total' => 640, 'reseller_base_amount' => 450, 'reseller_sale_amount' => 580, 'reseller_profit' => 120, // 580 - 450 - 10
        ], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $orderId]]], $ah)->assertOk();

        // The reseller's pending balance moved by the new item's margin (80 - 50 = 30), not just left at the old 90.
        $this->assertEquals(120, DB::table('resellers')->where('id', $rid)->value('pending_balance'));
        $this->assertEquals(120, DB::table('orders')->where('id', $orderId)->value('reseller_profit'));
        $this->assertSame('pending', DB::table('orders')->where('id', $orderId)->value('reseller_profit_state'));

        // Move the order to delivered (pending -> shipped -> delivered) so the profit is credited to the wallet.
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'shipped'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $orderId]]], $ah)->assertOk();
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'delivered'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $orderId]]], $ah)->assertOk();
        $this->assertEquals(0, DB::table('resellers')->where('id', $rid)->value('pending_balance'));
        $this->assertEquals(120, DB::table('resellers')->where('id', $rid)->value('wallet_balance'));

        // Adding yet another item after delivery (profit already credited) must adjust the wallet directly, not pending_balance.
        $this->postJson('/api/db', ['table' => 'order_items', 'action' => 'insert', 'values' => [
            'order_id' => $orderId, 'product_id' => null, 'product_name' => 'Gift wrap', 'product_price' => 40, 'cost_price' => 20, 'quantity' => 1, 'total' => 40,
        ]], $ah)->assertOk();
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => [
            'subtotal' => 620, 'total' => 680, 'reseller_base_amount' => 470, 'reseller_sale_amount' => 620, 'reseller_profit' => 140, // 620 - 470 - 10
        ], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $orderId]]], $ah)->assertOk();
        $this->assertEquals(0, DB::table('resellers')->where('id', $rid)->value('pending_balance'));
        $this->assertEquals(140, DB::table('resellers')->where('id', $rid)->value('wallet_balance'));
    }

    public function test_phone_otp_flow_for_reseller(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'p@example.com', 'password' => 'ppass12', 'full_name' => 'P', 'phone' => '01712345678', 'business_name' => 'B'])->assertOk();
        $h = $this->login('p@example.com', 'ppass12');
        $uid = DB::table('users')->where('email', 'p@example.com')->value('id');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_request'], $h)->assertOk()->assertJsonPath('success', true);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_request'], $h)->assertJsonPath('success', false);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_verify', 'code' => '000000'], $h)->assertJsonPath('success', false);
        DB::table('reseller_phone_otps')->where('user_id', $uid)->update(['code_hash' => hash('sha256', "$uid:01712345678:123456")]);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_verify', 'code' => '123456'], $h)->assertJsonPath('success', true);
        $this->assertNotNull(DB::table('resellers')->where('user_id', $uid)->value('phone_verified_at'));
    }

    public function test_prepaid_delivery_charge_is_reserved_and_refunded_only_if_not_yet_dispatched(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'prepaid@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01712345680', 'business_name' => 'RS Shop 3'])->assertOk();
        $rid = DB::table('resellers')->value('id');
        $rh = $this->login('prepaid@example.com', 'rpass12');
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'Rafi', 'phone' => '01712345680', 'business_name' => 'RS Shop 3', 'status' => 'approved'], $ah)->assertOk();

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-prepaid', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 100]); // just enough for one order (70), not two

        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01811111113', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 1]], 'sale_amount' => 300];
        $o1 = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $o1Id = DB::table('orders')->where('order_number', $o1->json('order_number'))->value('id');
        $this->assertEquals(30, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // 100 - 70

        // Not enough left (30 < 70) for a second order.
        $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertStatus(400)->assertJsonFragment(['error' => 'Insufficient prepaid balance for delivery charge. Please top up your wallet with at least ৳70.00.']);

        // Cancel order 1 before the courier has picked it up: the reserved 70 is refunded.
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'cancelled'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o1Id]]], $ah)->assertOk();
        $this->assertEquals(100, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
        $this->assertNotNull(DB::table('orders')->where('id', $o1Id)->value('reseller_delivery_refunded_at'));

        // Cancelling again (no-op lifecycle transition) must not refund a second time.
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['admin_notes' => 'noop'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o1Id]]], $ah)->assertOk();
        $this->assertEquals(100, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));

        // A fresh order that IS dispatched before being cancelled must NOT be refunded (the courier already has it).
        $o2 = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $o2Id = DB::table('orders')->where('order_number', $o2->json('order_number'))->value('id');
        $this->assertEquals(30, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'confirmed'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o2Id]]], $ah)->assertOk();
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'shipped', 'pickup_status' => 'picked_up', 'pickup_source' => 'staff'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o2Id]]], $ah)->assertOk();
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'cancelled'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o2Id]]], $ah)->assertOk();
        $this->assertEquals(30, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // still 30 — not refunded, courier already had it
        $this->assertNull(DB::table('orders')->where('id', $o2Id)->value('reseller_delivery_refunded_at'));
    }
}
