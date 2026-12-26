<?php

namespace Tests\Feature;

use App\Gateway\Access;
use App\Gateway\Gateway;
use App\Models\User;
use App\Services\Meta\Capi;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class MetaExtraPixelTest extends TestCase
{
    use RefreshDatabase;

    private function settings(array $cfg): array
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_tracking_config', 'value' => json_encode($cfg)]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_extra_capi_222222222', 'value' => json_encode(['token' => 'TOKEN2'])]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'meta_extra_capi_333333333', 'value' => json_encode(['token' => 'TOKEN3'])]);
        return $cfg;
    }

    public function test_server_events_also_go_to_additional_pixels_with_a_token(): void
    {
        Http::fake(['*' => Http::response(['events_received' => 1])]);
        $cfg = $this->settings(['pixel_id' => '111111111', 'capi_access_token' => 'MAIN', 'extra_pixels' => [
            ['id' => '222222222', 'browser' => true, 'server' => true], ['id' => '333333333', 'server' => false], ['id' => '444444444'], ['id' => '111111111']]]);
        Capi::send($cfg, ['event_name' => 'Purchase', 'event_id' => 'e1']);
        $urls = collect(Http::recorded())->map(fn ($r) => $r[0]->url())->all();
        $this->assertCount(2, $urls); // main + 222 (333 is browser-only, 444 has no token, 111 is the main one)
        $this->assertStringContainsString('/111111111/events', $urls[0]);
        $this->assertStringContainsString('/222222222/events?access_token=TOKEN2', $urls[1]);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '222222222') && $r['data'][0]['event_id'] === 'e1');
    }

    public function test_no_copies_while_the_main_pixel_is_in_test_mode(): void
    {
        Http::fake(['*' => Http::response(['events_received' => 1])]);
        $cfg = $this->settings(['pixel_id' => '111111111', 'capi_access_token' => 'MAIN', 'test_event_code' => 'TEST1', 'extra_pixels' => [['id' => '222222222']]]);
        Capi::send($cfg, ['event_name' => 'PageView', 'event_id' => 'e2']);
        Http::assertSentCount(1);
    }

    public function test_tokens_stay_hidden_and_the_test_button_is_admin_only(): void
    {
        $this->settings(['pixel_id' => '111111111', 'capi_access_token' => 'MAIN', 'extra_pixels' => [['id' => '222222222']]]);
        $row = (new Gateway(new Access(null)))->run(['table' => 'site_settings', 'action' => 'select', 'select' => 'key,value',
            'filters' => [['col' => 'key', 'op' => 'eq', 'val' => 'meta_extra_capi_222222222']]])['data'][0];
        $this->assertSame([], $row['value']);
        $this->postJson('/api/functions/meta-pixel-test', ['pixel' => '222222222', 'test_event_code' => 'TEST1'])->assertStatus(401);

        Http::fake(['*' => Http::response(['events_received' => 1])]);
        $uid = User::create(['email' => 'a@example.com', 'password' => 'admin-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'super_admin']);
        $token = $this->postJson('/api/auth/login', ['email' => 'a@example.com', 'password' => 'admin-pass-1'])->json('data.session.access_token');
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/functions/meta-pixel-test', ['pixel' => '222222222', 'test_event_code' => 'TEST1'], ['Authorization' => 'Bearer '.$token])
            ->assertOk()->assertJsonPath('ok', true);
        Http::assertSent(fn (Request $r) => str_contains($r->url(), '/222222222/events?access_token=TOKEN2') && $r['test_event_code'] === 'TEST1');
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/functions/meta-pixel-test', ['pixel' => '999999999', 'test_event_code' => 'TEST1'], ['Authorization' => 'Bearer '.$token])
            ->assertOk()->assertJsonPath('ok', false);
    }
}
