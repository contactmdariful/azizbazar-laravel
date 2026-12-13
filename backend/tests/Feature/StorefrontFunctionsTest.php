<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class StorefrontFunctionsTest extends TestCase
{
    use RefreshDatabase;

    private function setting(string $k, array $v): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => $k, 'value' => json_encode($v)]);
    }

    public function test_rating_steadfast_cached_and_checkout_upsert(): void
    {
        DB::table('couriers')->insert(['id' => (string) Str::uuid(), 'name' => 'Steadfast', 'code' => 'steadfast', 'api_key' => 'k', 'api_secret' => 's', 'is_active' => 1]);
        Http::fake(['portal.packzy.com/*' => Http::response(['status' => 200, 'delivered_count' => 8, 'cancelled_count' => 2, 'delivery_ratio' => 80, 'score' => 80, 'level' => 'good'])]);
        $r = $this->postJson('/api/functions/check-courier-history', ['phone' => '01712345678'])->assertOk();
        $r->assertJson(['success' => true, 'rating' => 80, 'successfulDeliveries' => 8, 'failedDeliveries' => 2, 'provider' => 'steadfast', 'cached' => false]);
        $this->postJson('/api/functions/check-courier-history', ['phone' => '01712345678'])->assertOk()->assertJson(['cached' => true, 'rating' => 80]);
        Http::assertSentCount(1);
        $this->postJson('/api/functions/check-courier-history', ['phone' => '123'])->assertStatus(400);
        // checkout upsert creates the customer, then blocks a blocked phone
        $this->postJson('/api/functions/check-courier-history', ['phone' => '01712345678', 'action' => 'upsert', 'name' => 'Rina', 'address' => 'Dhaka', 'device_id' => 'dev1'])->assertOk()->assertJson(['success' => true]);
        $this->assertSame('Rina', DB::table('customers')->where('phone', '8801712345678')->value('name'));
        DB::table('blocked_entries')->insert(['id' => (string) Str::uuid(), 'type' => 'phone', 'value' => '8801712345678']);
        $this->postJson('/api/functions/check-courier-history', ['phone' => '01712345678', 'action' => 'upsert', 'device_id' => 'dev1'])->assertStatus(403)->assertJson(['error_code' => 'CUSTOMER_BLOCKED']);
    }

    public function test_abandoned_checkout_creates_then_cleans_up(): void
    {
        DB::table('couriers')->insert(['id' => (string) Str::uuid(), 'name' => 'Steadfast', 'code' => 'steadfast', 'api_key' => 'k', 'api_secret' => 's', 'is_active' => 1]);
        $this->setting('shipping_rates', ['inside_dhaka' => 70, 'outside_dhaka' => 130]);
        Http::fake(['portal.packzy.com/*' => Http::response(['status' => 200, 'delivered_count' => 9, 'cancelled_count' => 1, 'delivery_ratio' => 90])]);
        $body = ['action' => 'save', 'phone' => '01712345678', 'name' => 'Rina', 'address' => 'Dhaka', 'device_id' => 'dev1', 'shipping_zone' => 'inside_dhaka', 'cart_data' => [['price' => 100, 'quantity' => 2]]];
        $this->postJson('/api/functions/abandoned-checkout', $body)->assertOk()->assertJson(['success' => true, 'rating' => 90]);
        $o = DB::table('orders')->where('customer_phone', '8801712345678')->first();
        $this->assertSame('abandoned', $o->status);
        $this->assertEquals(270, $o->total);
        $this->postJson('/api/functions/abandoned-checkout', ['action' => 'cleanup', 'phone' => '01712345678'])->assertOk();
        $this->assertSame(0, DB::table('orders')->where('customer_phone', '8801712345678')->count());
    }

    public function test_track_order_and_sitemap(): void
    {
        $cid = (string) Str::uuid(); $oid = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cid, 'name' => 'C', 'phone' => '8801712345678']);
        DB::table('orders')->insert(['id' => $oid, 'customer_id' => $cid, 'order_number' => 'T1', 'customer_name' => 'C', 'customer_phone' => '8801712345678', 'customer_address' => 'D', 'status' => 'pending', 'total' => 10, 'subtotal' => 10]);
        $this->postJson('/api/functions/track-order', ['phone' => '01712345678'])->assertOk()->assertJsonPath('orders.0.order_number', 'T1');
        $this->postJson('/api/functions/track-order', ['phone' => '1234'])->assertStatus(400);
        $this->get('/api/sitemap.xml')->assertOk()->assertSee('<urlset', false);
    }

    public function test_order_notification_sms_and_meta_purchase(): void
    {
        $cid = (string) Str::uuid(); $oid = (string) Str::uuid(); $ch = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cid, 'name' => 'C', 'phone' => '8801712345678']);
        DB::table('orders')->insert(['id' => $oid, 'customer_id' => $cid, 'order_number' => 'N1', 'customer_name' => 'C', 'customer_phone' => '8801712345678', 'customer_address' => 'D', 'status' => 'confirmed', 'total' => 500, 'subtotal' => 500]);
        $this->setting('sms_config', ['api_key' => 'x', 'sender_id' => 'AB', 'is_enabled' => true, 'language' => 'en', 'notify_on' => ['confirmed']]);
        $this->setting('meta_tracking_config', ['server_capi_enabled' => true, 'pixel_id' => '123', 'capi_access_token' => 'tok']);
        DB::table('ad_consent_choices')->insert(['id' => $ch, 'visitor_id' => (string) Str::uuid(), 'advertising' => 1, 'matching' => 1, 'region' => 'BD', 'notice_version' => \App\Services\Meta\Capi::CONSENT_VERSION]);
        DB::table('order_tracking')->insert(['order_id' => $oid, 'consent_choice_id' => $ch, 'user_agent' => 'UA', 'purchase_event_time' => '2026-12-01 10:00:00.000000']);
        Http::fake(['bulksmsbd.net/*' => Http::response(['response_code' => 202]), 'graph.facebook.com/*' => Http::response(['events_received' => 1])]);
        $u = \App\Models\User::create(['email' => 'a@example.com', 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $h = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => 'a@example.com', 'password' => 'adminpass'])->json('data.session.access_token')];
        $this->postJson('/api/functions/order-status-notification', ['order_id' => $oid, 'new_status' => 'confirmed'], $h)->assertOk()->assertJson(['success' => true]);
        $this->assertSame('sent', DB::table('sms_logs')->where('order_id', $oid)->value('status'));
        $this->assertSame('success', DB::table('meta_event_logs')->where('order_id', $oid)->value('result'));
        Http::assertSent(fn ($r) => str_contains($r->url(), 'graph.facebook.com') && $r['data'][0]['event_name'] === 'Purchase' && $r['data'][0]['custom_data']['value'] == 500);
        $this->postJson('/api/functions/order-status-notification', ['order_id' => $oid, 'new_status' => 'confirmed'])->assertStatus(401);
    }
}
