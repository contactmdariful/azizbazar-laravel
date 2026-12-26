<?php

namespace Tests\Feature;

use App\Domain\Ctx;
use App\Domain\Writer;
use App\Gateway\Access;
use App\Gateway\Gateway;
use App\Models\User;
use App\Services\Marketing\AdPurchases;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class MarketingTest extends TestCase
{
    use RefreshDatabase;

    private string $customer;

    protected function setUp(): void
    {
        parent::setUp();
        $this->customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->customer, 'name' => 'C', 'phone' => '01700000000']);
    }

    private function shopOrder(array $extra): array
    {
        $num = 'S-'.Str::random(6);
        $res = (new Gateway(new Access(null)))->run(['table' => 'orders', 'action' => 'insert', 'values' => array_merge(['order_number' => $num,
            'customer_id' => $this->customer, 'customer_name' => 'C', 'customer_phone' => '01700000000', 'customer_address' => 'Dhaka', 'status' => 'pending',
            'payment_status' => 'pending', 'subtotal' => 500, 'total' => 500], $extra)]);
        $this->assertNull($res['error']);
        return (array) DB::table('orders')->where('order_number', $num)->first();
    }

    public function test_shop_orders_get_their_ad_source_cleaned_and_a_channel(): void
    {
        $o = $this->shopOrder(['utm_source' => 'facebook', 'utm_medium' => 'paid', 'utm_campaign' => 'Winter', 'utm_content' => '120211', 'ad_id' => 'not-a-number',
            'src_click' => 'fbclid', 'src_channel' => 'google_ad']);
        $this->assertSame('facebook_ad', $o['src_channel']);       // worked out on the server, not taken from the shop
        $this->assertSame('120211', $o['ad_id']);                   // "not-a-number" dropped; the ad id came in utm_content
        $this->assertSame('Winter', $o['utm_campaign']);
        $plain = $this->shopOrder(['src_referrer' => 'www.google.com']);
        $this->assertSame('google', $plain['src_channel']);
        $this->assertSame('direct', $this->shopOrder([])['src_channel']);
    }

    public function test_staff_orders_keep_the_channel_staff_picked(): void
    {
        $uid = User::create(['email' => 'boss@example.com', 'password' => 'x'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'super_admin']);
        Ctx::begin(new Access($uid));
        $o = Writer::insert('orders', ['order_number' => 'M-1', 'customer_id' => $this->customer, 'customer_name' => 'C', 'customer_phone' => '017', 'customer_address' => 'Dhaka',
            'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 1, 'total' => 1, 'src_channel' => 'whatsapp']);
        $this->assertSame('whatsapp', $o['src_channel']);
    }

    public function test_tiktok_secrets_are_hidden_and_the_relay_is_off_until_set_up(): void
    {
        DB::table('site_settings')->insert(['id' => Str::uuid(), 'key' => 'tracking_secrets', 'value' => json_encode(['tiktok_access_token' => 'secret-token'])]);
        $rows = (new Gateway(new Access(null)))->run(['table' => 'site_settings', 'action' => 'select', 'select' => 'key'])['data'];
        $this->assertNotContains('tracking_secrets', array_column($rows, 'key'));
        $this->postJson('/api/functions/tiktok-events', ['event' => 'ViewContent'])->assertOk()->assertJsonPath('skipped', 'off');
        $this->postJson('/api/functions/tiktok-events', ['event' => 'CompletePayment'])->assertStatus(400);
    }

    public function test_confirmed_orders_go_to_tiktok_once(): void
    {
        DB::table('site_settings')->insert([
            ['id' => Str::uuid(), 'key' => 'tracking_hub', 'value' => json_encode(['tiktok' => ['enabled' => true, 'pixel_id' => 'C1234567890ABC', 'events_api' => true]])],
            ['id' => Str::uuid(), 'key' => 'tracking_secrets', 'value' => json_encode(['tiktok_access_token' => 'secret-token'])],
        ]);
        Http::fake(['business-api.tiktok.com/*' => Http::response(['code' => 0, 'message' => 'OK'])]);
        $o = $this->shopOrder([]);
        $this->assertNull(AdPurchases::tiktok($o['id'])); // still pending: never reported
        DB::table('orders')->where('id', $o['id'])->update(['status' => 'confirmed']);
        $this->assertSame([true, 'sent'], AdPurchases::tiktok($o['id']));
        $this->assertNull(AdPurchases::tiktok($o['id'])); // only once
        Http::assertSentCount(1);
        Http::assertSent(fn ($r) => $r['data'][0]['event'] === 'CompletePayment' && $r['data'][0]['event_id'] === 'purchase_'.$o['id'] && $r->header('Access-Token')[0] === 'secret-token');
    }

    public function test_meta_events_page_counts_sends_per_hour(): void
    {
        $uid = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'admin']);
        $order = $this->shopOrder([])['id'];
        foreach (['success', 'success', 'failed', 'skipped'] as $r) {
            DB::table('meta_event_logs')->insert(['id' => (string) Str::uuid(), 'order_id' => $order, 'event_name' => 'Purchase', 'event_id' => Str::random(6), 'trigger' => 'status_change', 'result' => $r, 'created_at' => now()]);
        }
        $token = $this->postJson('/api/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        $d = $this->postJson('/api/rpc', ['fn' => 'admin_meta_event_stats', 'args' => []], ['Authorization' => 'Bearer '.$token])->assertOk()->json('data');
        $this->assertSame(2, array_sum(array_column($d['events'], 'sent')));
        $this->assertSame(1, array_sum(array_column($d['events'], 'not_sent')));
    }
}
