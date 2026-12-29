<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class WhiteLabelCourierTest extends TestCase
{
    use RefreshDatabase;

    private function login(string $email, string $pw): array
    {
        return ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => $pw])->json('data.session.access_token')];
    }

    private ?array $cachedAdmin = null;

    private function admin(): array
    {
        if ($this->cachedAdmin !== null) { return $this->cachedAdmin; }
        $email = 'wlcadmin-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        return $this->cachedAdmin = $this->login($email, 'adminpass');
    }

    /** Registers + approves a reseller, returns [reseller_id, auth_header]. */
    private function approvedReseller(string $email, string $phone, string $business): array
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => $email, 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => $phone, 'business_name' => $business])->assertOk();
        $rid = DB::table('resellers')->where('user_id', DB::table('users')->where('email', $email)->value('id'))->value('id');
        $rh = $this->login($email, 'rpass12');
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'Rafi', 'phone' => $phone, 'business_name' => $business, 'status' => 'approved'], $ah)->assertOk();
        return [$rid, $rh];
    }

    private function makePremium(string $resellerId): void
    {
        $planId = (string) Str::uuid();
        DB::table('reseller_subscription_plans')->insert(['id' => $planId, 'slug' => 'premium-test-' . Str::random(6), 'name' => 'Premium Test', 'price' => 499, 'billing_period_days' => 30, 'is_premium' => 1, 'is_active' => 1, 'sort_order' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $resellerId, 'plan_id' => $planId, 'status' => 'active', 'started_at' => now(), 'current_period_end' => now()->addDays(30), 'auto_renew' => 1, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_store_settings_update_requires_no_premium(): void
    {
        [, $rh] = $this->approvedReseller('wlc1@example.com', '01712345601', 'WLC Shop 1');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'store_settings_update', 'store_name' => 'Rafi Mart', 'store_address' => 'Mirpur, Dhaka'], $rh)->assertOk();
        $this->assertSame('Rafi Mart', DB::table('resellers')->where('phone', '01712345601')->value('store_name'));
        // the logo is set on its own and saving the name/address afterwards keeps it
        $this->postJson('/api/functions/manage-resellers', ['action' => 'store_settings_update', 'store_name' => 'Rafi Mart', 'store_logo_url' => '/storage/reseller-logos/u/logo.png'], $rh)->assertOk();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'store_settings_update', 'store_name' => 'Rafi Mart 2', 'store_address' => 'Mirpur'], $rh)->assertOk();
        $this->assertSame('/storage/reseller-logos/u/logo.png', DB::table('resellers')->where('phone', '01712345601')->value('store_logo_url'));
        $this->postJson('/api/functions/manage-resellers', ['action' => 'store_settings_update', 'store_name' => 'X', 'store_logo_url' => 'javascript:alert(1)'], $rh)->assertJsonFragment(['error' => 'Invalid logo address']);
        $this->assertSame('/storage/reseller-logos/u/logo.png', DB::table('resellers')->where('phone', '01712345601')->value('store_logo_url'));
    }

    public function test_courier_credentials_require_active_premium_subscription(): void
    {
        [, $rh] = $this->approvedReseller('wlc2@example.com', '01712345602', 'WLC Shop 2');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'courier_credentials_upsert', 'code' => 'steadfast', 'api_key' => 'k', 'api_secret' => 's'], $rh)
            ->assertJsonPath('success', false)
            ->assertJsonFragment(['error' => 'Connecting your own courier account requires an active Premium subscription.']);
        $this->assertSame(0, DB::table('reseller_couriers')->count());
    }

    public function test_premium_reseller_can_upsert_and_delete_courier_credentials(): void
    {
        [$rid, $rh] = $this->approvedReseller('wlc3@example.com', '01712345603', 'WLC Shop 3');
        $this->makePremium($rid);

        $this->postJson('/api/functions/manage-resellers', ['action' => 'courier_credentials_upsert', 'code' => 'steadfast', 'api_key' => 'key1', 'api_secret' => 'sec1'], $rh)->assertOk();
        $row = DB::table('reseller_couriers')->where('reseller_id', $rid)->where('code', 'steadfast')->first();
        $this->assertNotNull($row);
        $this->assertSame('key1', $row->api_key);
        $this->assertTrue((bool) $row->is_active);

        // Upserting the same code again updates in place rather than duplicating.
        $this->postJson('/api/functions/manage-resellers', ['action' => 'courier_credentials_upsert', 'code' => 'steadfast', 'api_key' => 'key2', 'api_secret' => 'sec2'], $rh)->assertOk();
        $this->assertSame(1, DB::table('reseller_couriers')->where('reseller_id', $rid)->where('code', 'steadfast')->count());
        $this->assertSame('key2', DB::table('reseller_couriers')->where('reseller_id', $rid)->where('code', 'steadfast')->value('api_key'));

        // list reflects premium + credential state
        $list = $this->postJson('/api/functions/manage-resellers', ['action' => 'courier_credentials_list'], $rh)->assertOk();
        $this->assertTrue($list->json('is_premium'));
        $this->assertCount(1, $list->json('couriers'));

        // Rejects an unsupported courier code.
        $this->postJson('/api/functions/manage-resellers', ['action' => 'courier_credentials_upsert', 'code' => 'dhl', 'api_key' => 'x'], $rh)->assertStatus(400);

        // toggle_own_courier can now turn on (premium + has an active courier connected).
        $this->postJson('/api/functions/manage-resellers', ['action' => 'toggle_own_courier', 'on' => true], $rh)->assertOk()->assertJsonPath('use_own_courier', true);
        $this->assertSame(1, (int) DB::table('resellers')->where('id', $rid)->value('use_own_courier'));

        // Deleting the only connected courier auto-turns the toggle back off.
        $this->postJson('/api/functions/manage-resellers', ['action' => 'courier_credentials_delete', 'code' => 'steadfast'], $rh)->assertOk();
        $this->assertSame(0, DB::table('reseller_couriers')->where('reseller_id', $rid)->count());
        $this->assertSame(0, (int) DB::table('resellers')->where('id', $rid)->value('use_own_courier'));
    }

    public function test_toggle_own_courier_requires_premium_and_a_connected_courier(): void
    {
        [$rid, $rh] = $this->approvedReseller('wlc4@example.com', '01712345604', 'WLC Shop 4');

        // Not premium yet: blocked.
        $this->postJson('/api/functions/manage-resellers', ['action' => 'toggle_own_courier', 'on' => true], $rh)
            ->assertJsonPath('success', false)->assertJsonFragment(['error' => 'This requires an active Premium subscription.']);

        $this->makePremium($rid);
        // Premium now, but no courier connected yet: still blocked.
        $this->postJson('/api/functions/manage-resellers', ['action' => 'toggle_own_courier', 'on' => true], $rh)
            ->assertJsonPath('success', false)->assertJsonFragment(['error' => 'Connect at least one courier account first.']);

        // Turning OFF is always allowed, premium or not.
        $this->postJson('/api/functions/manage-resellers', ['action' => 'toggle_own_courier', 'on' => false], $rh)->assertOk()->assertJsonPath('use_own_courier', false);
    }

    /** Sets up a premium reseller with an active own-courier (steadfast) setup and returns [reseller_id, product_id, variant_id, order_body_base]. */
    private function readyOwnCourierReseller(string $email, string $phone, string $business): array
    {
        [$rid, $rh] = $this->approvedReseller($email, $phone, $business);
        $this->makePremium($rid);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'courier_credentials_upsert', 'code' => 'steadfast', 'api_key' => 'key1', 'api_secret' => 'sec1'], $rh)->assertOk();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'toggle_own_courier', 'on' => true], $rh)->assertOk();
        return [$rid, $rh];
    }

    public function test_create_order_reserves_full_product_cost_for_own_courier_path(): void
    {
        [$rid, $rh] = $this->readyOwnCourierReseller('wlc5@example.com', '01712345605', 'WLC Shop 5');

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-wlc5', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);

        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01822222225', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 2]], 'sale_amount' => 500];

        // Base cost is 200*2=400 (own-courier path reserves the full product cost, not shipping+packaging=70).
        $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertStatus(400)
            ->assertJsonFragment(['error' => 'Insufficient prepaid balance for product cost and packaging. Please top up your wallet with at least ৳410.00.']);

        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $order = DB::table('orders')->where('order_number', $o->json('order_number'))->first();
        $this->assertSame('reseller', $order->courier_source);
        $this->assertEquals(410, $order->reseller_product_prepaid);
        $this->assertEquals(0, $order->reseller_delivery_prepaid);
        $this->assertEquals(590, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // 1000 - 400 - 10 packaging
        // The reseller's own courier collects the money: nothing is owed to them by Aziz Bazar.
        $this->assertEquals(0, DB::table('resellers')->where('id', $rid)->value('pending_balance'));
    }

    public function test_lapsed_premium_falls_back_to_aziz_bazar_courier_path(): void
    {
        [$rid, $rh] = $this->readyOwnCourierReseller('wlc6@example.com', '01712345606', 'WLC Shop 6');
        // Expire the premium subscription without touching use_own_courier -- simulates a lapse between toggling on and placing an order.
        DB::table('reseller_subscriptions')->where('reseller_id', $rid)->update(['current_period_end' => now()->subDays(4)]);
        $this->assertSame(1, (int) DB::table('resellers')->where('id', $rid)->value('use_own_courier'));

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-wlc6', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);

        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01822222226', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 1]], 'sale_amount' => 300];
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $order = DB::table('orders')->where('order_number', $o->json('order_number'))->first();
        // Falls back quietly to the normal Aziz Bazar courier path (shipping+packaging=70), not the product-cost path.
        $this->assertSame('aziz_bazar', $order->courier_source);
        $this->assertEquals(70, $order->reseller_delivery_prepaid);
        $this->assertEquals(0, $order->reseller_product_prepaid);
    }

    public function test_product_prepaid_refunded_only_if_not_yet_dispatched(): void
    {
        [$rid, $rh] = $this->readyOwnCourierReseller('wlc7@example.com', '01712345607', 'WLC Shop 7');
        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-wlc7', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);
        $ah = $this->admin();

        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01822222227', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 1]], 'sale_amount' => 300];

        // Order 1: cancelled before dispatch -> refunded.
        $o1 = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $o1Id = DB::table('orders')->where('order_number', $o1->json('order_number'))->value('id');
        $this->assertEquals(790, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // 1000 - 200 - 10 packaging
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'cancelled'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o1Id]]], $ah)->assertOk();
        $this->assertEquals(1000, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
        $this->assertNotNull(DB::table('orders')->where('id', $o1Id)->value('reseller_product_prepaid_refunded_at'));

        // Order 2: dispatched (picked_up) before cancellation -> NOT refunded (reseller's own courier already has it).
        $o2 = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $o2Id = DB::table('orders')->where('order_number', $o2->json('order_number'))->value('id');
        $this->assertEquals(790, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'confirmed'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o2Id]]], $ah)->assertOk();
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'shipped', 'pickup_status' => 'picked_up', 'pickup_source' => 'staff'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o2Id]]], $ah)->assertOk();
        $this->postJson('/api/db', ['table' => 'orders', 'action' => 'update', 'values' => ['status' => 'cancelled'], 'filters' => [['col' => 'id', 'op' => 'eq', 'val' => $o2Id]]], $ah)->assertOk();
        $this->assertEquals(790, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // still 790 -- not refunded
        $this->assertNull(DB::table('orders')->where('id', $o2Id)->value('reseller_product_prepaid_refunded_at'));
    }

    public function test_courier_create_uses_reseller_credentials_for_reseller_sourced_orders(): void
    {
        [$rid, $rh] = $this->readyOwnCourierReseller('wlc8@example.com', '01712345608', 'WLC Shop 8');
        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-wlc8', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);

        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01822222228', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 1]], 'sale_amount' => 300];
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $oid = DB::table('orders')->where('order_number', $o->json('order_number'))->value('id');
        $this->assertSame('reseller', DB::table('orders')->where('id', $oid)->value('courier_source'));

        Http::fake(['portal.packzy.com/*' => Http::response(['consignment' => ['consignment_id' => 501, 'tracking_code' => 'RTC501']])]);
        $ah = $this->admin();
        $r = $this->postJson('/api/functions/courier/create-consignment', ['order_id' => $oid, 'courier_code' => 'steadfast', 'recipient_name' => 'Cust', 'recipient_phone' => '01822222228', 'recipient_address' => 'Dhaka', 'amount_to_collect' => 300], $ah);
        $r->assertOk()->assertJson(['consignment_id' => '501', 'tracking_code' => 'RTC501']);
        // The reseller's own credential (key1/sec1) was used, not Aziz Bazar's global couriers table -- confirmed by the request reaching the fake HTTP endpoint and the order being tagged with reseller_courier_id.
        $rcId = DB::table('reseller_couriers')->where('reseller_id', $rid)->where('code', 'steadfast')->value('id');
        $this->assertSame($rcId, DB::table('orders')->where('id', $oid)->value('reseller_courier_id'));
        $this->assertNull(DB::table('orders')->where('id', $oid)->value('courier_id'));
        $this->assertSame('shipped', DB::table('orders')->where('id', $oid)->value('status'));
    }

    public function test_courier_create_fails_if_reseller_has_not_connected_that_courier(): void
    {
        [$rid, $rh] = $this->readyOwnCourierReseller('wlc9@example.com', '01712345609', 'WLC Shop 9');
        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-wlc9', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);

        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01822222229', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 1]], 'sale_amount' => 300];
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $oid = DB::table('orders')->where('order_number', $o->json('order_number'))->value('id');

        $ah = $this->admin();
        // Reseller only connected "steadfast", not "pathao" -- ship attempt via pathao must be rejected, not silently fall back to Aziz Bazar's global pathao credentials.
        $this->postJson('/api/functions/courier/create-consignment', ['order_id' => $oid, 'courier_code' => 'pathao', 'recipient_name' => 'Cust', 'recipient_phone' => '01822222229', 'recipient_address' => 'Dhaka', 'amount_to_collect' => 300], $ah)
            ->assertStatus(404)->assertJsonFragment(['error' => 'This reseller has not connected a pathao account']);
    }

    public function test_store_id_from_request_is_never_trusted_on_reseller_courier_path(): void
    {
        [$rid, $rh] = $this->readyOwnCourierReseller('wlc10@example.com', '01712345610', 'WLC Shop 10');
        // Reseller's stored credential has no store_id set.
        $this->assertNull(DB::table('reseller_couriers')->where('reseller_id', $rid)->where('code', 'steadfast')->value('store_id'));

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug-wlc10', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 1000]);
        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01822222230', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 1]], 'sale_amount' => 300];
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $oid = DB::table('orders')->where('order_number', $o->json('order_number'))->value('id');

        Http::fake(['portal.packzy.com/*' => Http::response(['consignment' => ['consignment_id' => 999, 'tracking_code' => 'TC999']])]);
        $ah = $this->admin();
        // Attacker/admin-tool attempt to smuggle a foreign store_id via the request body -- the reseller's own (null) store_id must win.
        $this->postJson('/api/functions/courier/create-consignment', ['order_id' => $oid, 'courier_code' => 'steadfast', 'store_id' => 'someone-elses-store', 'recipient_name' => 'Cust', 'recipient_phone' => '01822222230', 'recipient_address' => 'Dhaka', 'amount_to_collect' => 300], $ah)->assertOk();
        // Steadfast's create_order payload doesn't carry store_id at all, so we assert indirectly: the request still succeeded using the reseller's (null) store_id without erroring,
        // and the order is tagged to the reseller's courier credential row, not a global one.
        $this->assertNotNull(DB::table('orders')->where('id', $oid)->value('reseller_courier_id'));
    }
}
