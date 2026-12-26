<?php

namespace App\Functions;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * TikTok Events API relay (Admin → Marketing → Tracking hub → TikTok → "Also send orders from our server").
 *
 *  POST {event, event_id, url, referrer?, ttclid?, ttp?, params, customer?: {phone?, email?}}   public
 *
 * Sends one web event to TikTok with the same event_id the browser pixel used, so TikTok counts it once.
 * The access token lives in the staff-only site setting `tracking_secrets` and never leaves the server.
 * The pixel id and the on/off switch come from `tracking_hub`. Only a fixed list of shop events is accepted, and phone and
 * email are hashed here (SHA-256) before they are sent. Anything that is switched off answers 200 {skipped} and sends nothing.
 */
final class TiktokEvents
{
    private const ENDPOINT = 'https://business-api.tiktok.com/open_api/v1.3/event/track/';

    /** What the browser may relay. CompletePayment (the order) is never accepted from a browser: the server sends it itself once staff confirm the order. */
    public const EVENTS = ['ViewContent', 'AddToCart', 'InitiateCheckout', 'Search'];

    private static function setting(string $key): array
    {
        $v = json_decode((string) DB::table('site_settings')->where('key', $key)->value('value'), true);

        return is_array($v) ? $v : [];
    }

    /** +8801XXXXXXXXX in E.164, or null when it is not a Bangladeshi mobile number. */
    public static function phoneE164(string $raw): ?string
    {
        $d = preg_replace('/\D+/', '', $raw) ?? '';
        if (str_starts_with($d, '880') && strlen($d) === 13) {
            return '+'.$d;
        }
        if (str_starts_with($d, '01') && strlen($d) === 11) {
            return '+88'.$d;
        }

        return null;
    }

    public static function hash(string $v): string
    {
        return hash('sha256', $v);
    }

    /** [pixel id, access token, test code] when the Events API is fully set up, else null. */
    public static function credentials(): ?array
    {
        $tt = self::setting('tracking_hub')['tiktok'] ?? [];
        $tt = is_array($tt) ? $tt : [];
        $pixel = trim((string) ($tt['pixel_id'] ?? ''));
        if (($tt['enabled'] ?? false) !== true || ($tt['events_api'] ?? false) !== true || ! preg_match('/^[A-Z0-9]{10,30}$/', $pixel)) {
            return null;
        }
        $secrets = self::setting('tracking_secrets');
        $token = trim((string) ($secrets['tiktok_access_token'] ?? ''));

        return $token === '' ? null : [$pixel, $token, trim((string) ($secrets['tiktok_test_event_code'] ?? ''))];
    }

    /**
     * Sends one event object to TikTok. Returns [ok, message].
     *
     * @return array{0: bool, 1: string}
     */
    public static function post(array $event, array $cred): array
    {
        [$pixel, $token, $code] = $cred;
        $payload = ['event_source' => 'web', 'event_source_id' => $pixel, 'data' => [$event]];
        if ($code !== '') {
            $payload['test_event_code'] = $code;
        }
        try {
            $res = Http::timeout(10)->withHeaders(['Access-Token' => $token])->asJson()->post(self::ENDPOINT, $payload);
        } catch (\Throwable $e) {
            Log::warning('tiktok-events: request failed', ['error' => $e->getMessage()]);

            return [false, 'TikTok could not be reached'];
        }
        $body = $res->json() ?? [];
        $ok = $res->successful() && (int) ($body['code'] ?? 0) === 0;
        if (! $ok) {
            Log::warning('tiktok-events: rejected', ['status' => $res->status(), 'code' => $body['code'] ?? null, 'message' => $body['message'] ?? null]);
        }

        return [$ok, $ok ? 'sent' : (string) ($body['message'] ?? 'TikTok rejected the event')];
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        $request = $c->request;
        $event = (string) ($b['event'] ?? '');
        if (! in_array($event, self::EVENTS, true)) {
            return FunctionContext::fail('Unknown event', 400);
        }

        $hub = self::setting('tracking_hub');
        $cred = self::credentials();
        if ($cred === null) {
            $secrets = self::setting('tracking_secrets');
            $on = (($hub['tiktok']['enabled'] ?? false) === true) && (($hub['tiktok']['events_api'] ?? false) === true);

            return FunctionContext::ok(['skipped' => $on && trim((string) ($secrets['tiktok_access_token'] ?? '')) === '' ? 'no_token' : 'off']);
        }

        $p = is_array($b['params'] ?? null) ? $b['params'] : [];
        $value = isset($p['value']) && is_numeric($p['value']) ? min(1_000_000.0, max(0.0, (float) $p['value'])) : null;
        $contents = [];
        foreach (array_slice(is_array($p['contents'] ?? null) ? $p['contents'] : [], 0, 50) as $it) {
            if (! is_array($it)) {
                continue;
            }
            $contents[] = array_filter([
                'content_id' => substr((string) ($it['content_id'] ?? ''), 0, 100),
                'content_name' => isset($it['content_name']) ? substr((string) $it['content_name'], 0, 200) : null,
                'quantity' => isset($it['quantity']) ? max(1, (int) $it['quantity']) : 1,
                'price' => isset($it['price']) && is_numeric($it['price']) ? (float) $it['price'] : null,
            ], fn ($x) => $x !== null && $x !== '');
        }
        $properties = array_filter([
            'content_type' => 'product',
            'currency' => 'BDT',
            'value' => $value,
            'contents' => $contents ?: null,
            'query' => $event === 'Search' ? substr((string) ($p['query'] ?? ''), 0, 200) : null,
        ], fn ($x) => $x !== null);

        $url = (string) ($b['url'] ?? '');
        $user = array_filter([
            'ttclid' => isset($b['ttclid']) ? substr((string) $b['ttclid'], 0, 200) : null,
            'ttp' => isset($b['ttp']) ? substr((string) $b['ttp'], 0, 200) : null,
            'ip' => $request->ip(),
            'user_agent' => substr((string) $request->userAgent(), 0, 400),
        ], fn ($x) => $x !== null && $x !== '');
        $event = array_filter([
            'event' => $event,
            'event_time' => time(),
            'event_id' => isset($b['event_id']) ? substr((string) $b['event_id'], 0, 100) : null,
            'user' => $user,
            'properties' => $properties,
            'page' => array_filter(['url' => substr($url, 0, 1000), 'referrer' => isset($b['referrer']) ? substr((string) $b['referrer'], 0, 1000) : null]),
        ], fn ($x) => $x !== null && $x !== []);
        [$ok, $message] = self::post($event, $cred);

        return $ok ? FunctionContext::ok(['ok' => true, 'message' => $message]) : FunctionContext::fail($message, 502, ['ok' => false]);
    }
}
