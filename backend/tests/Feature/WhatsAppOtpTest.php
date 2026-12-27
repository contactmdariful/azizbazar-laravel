<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class WhatsAppOtpTest extends TestCase
{
    use RefreshDatabase;

    private function whatsapp(bool $enabled, bool $otp): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'whatsapp_config', 'value' => json_encode(['enabled' => $enabled, 'otp_enabled' => $otp])]);
        Cache::forget('whatsapp:otp-ready');
    }

    public function test_login_code_on_whatsapp_when_connected_and_switched_on(): void
    {
        $this->whatsapp(true, true);
        Http::fake(['localhost/status' => Http::response(['state' => 'connected']), 'localhost/send' => Http::response(['ok' => true])]);
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01711111111'])
            ->assertOk()->assertJsonPath('whatsapp_available', true);
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01711111111', 'channel' => 'whatsapp'])
            ->assertOk()->assertJsonPath('sent', true)->assertJsonPath('channel', 'whatsapp');
        $codes = DB::table('customer_otps')->where('phone', '01711111111')->pluck('otp_code')->all();
        Http::assertSent(fn ($r) => str_contains($r->url(), '/send') && collect($codes)->contains(fn ($c) => str_starts_with((string) $r['text'], (string) $c)));
        $this->assertSame('(hidden)', DB::table('whatsapp_messages')->where('kind', 'otp')->value('body'), 'the code is never kept in the log');
    }

    public function test_no_whatsapp_code_when_switched_off(): void
    {
        $this->whatsapp(true, false);
        Http::fake(['localhost/status' => Http::response(['state' => 'connected'])]);
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01722222222'])->assertOk()->assertJsonMissingPath('whatsapp_available');
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01722222222', 'channel' => 'whatsapp'])->assertStatus(400);
    }
}
