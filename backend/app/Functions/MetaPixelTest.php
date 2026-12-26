<?php

namespace App\Functions;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * /functions/meta-pixel-test (admins, Zabely parity): one PageView with a Test Event Code to the main Pixel or one
 * additional Pixel, with that Pixel's saved token. Shows only in Events Manager → Test Events.
 * Body: { pixel: "main" | "<pixel id>", test_event_code }
 */
final class MetaPixelTest
{
    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user || ! $c->isStaff()) {
            return FunctionContext::fail('Admin access required', 401);
        }
        if (! $c->access()->isTeamAdmin()) {
            return FunctionContext::fail('Only an admin can do this', 403);
        }
        $code = trim((string) ($b['test_event_code'] ?? ''));
        if (! preg_match('/^[A-Za-z0-9_-]{2,40}$/', $code)) {
            return FunctionContext::fail('Enter the Test Event Code from Events Manager → that Pixel → Test Events', 422);
        }
        $raw = DB::table('site_settings')->where('key', 'meta_tracking_config')->value('value');
        $config = (is_string($raw) ? json_decode($raw, true) : $raw) ?: [];
        $pixel = (string) ($b['pixel'] ?? 'main');
        if ($pixel === 'main') {
            $endpoint = (string) ($config['pixel_id'] ?? '');
            $token = (string) ($config['capi_access_token'] ?? '');
        } else {
            $endpoint = $pixel;
            $listed = collect($config['extra_pixels'] ?? [])->contains(fn ($p) => is_array($p) && (string) ($p['id'] ?? '') === $pixel);
            $t = DB::table('site_settings')->where('key', 'meta_extra_capi_'.$pixel)->value('value');
            $t = is_string($t) ? json_decode($t, true) : $t;
            $token = $listed && preg_match('/^\d{5,30}$/', $pixel) && is_array($t) ? (string) ($t['token'] ?? '') : '';
        }
        if (! preg_match('/^\d{5,30}$/', $endpoint) || $token === '') {
            return FunctionContext::ok(['ok' => false, 'error' => 'This Pixel has no saved access token yet']);
        }
        $event = [
            'event_name' => 'PageView', 'event_id' => 'admin_test_'.Str::uuid(), 'event_time' => time(), 'action_source' => 'website',
            'event_source_url' => (string) (($config['site_url'] ?? null) ?: 'https://azizbazar.com'),
            'user_data' => ['client_ip_address' => (string) $c->request->ip(), 'client_user_agent' => (string) $c->request->userAgent()],
        ];
        try {
            $r = Http::timeout(15)->post("https://graph.facebook.com/v21.0/$endpoint/events?access_token=$token", ['data' => [$event], 'test_event_code' => $code]);
        } catch (\Throwable) {
            return FunctionContext::ok(['ok' => false, 'error' => 'Meta did not answer; try again']);
        }

        return FunctionContext::ok($r->successful()
            ? ['ok' => true, 'events_received' => (int) $r->json('events_received')]
            : ['ok' => false, 'error' => mb_substr((string) ($r->json('error.message') ?? 'Meta refused the event'), 0, 300)]);
    }
}
