<?php

namespace App\Services\Meta;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** Port of _shared/meta-capi.ts and _shared/ad-consent.ts */
final class Capi
{
    public const CONSENT_VERSION = '2026-11-01-meta-v1';

    public static function normPhone(string $p): string
    {
        $d = preg_replace('/\D/', '', $p);
        if (str_starts_with($d, '0')) { return '88' . $d; }
        if (str_starts_with($d, '1') && strlen($d) === 10) { return '880' . $d; }
        return $d;
    }

    private static function norm(string $k, string $v): string
    {
        return match ($k) {
            'em' => strtolower(trim($v)),
            'ph' => self::normPhone($v),
            'fn' => explode(' ', preg_replace('/\s+/', ' ', strtolower(trim($v))))[0] ?? '',
            'ln' => strtolower(trim($v)),
            'ct', 'st' => preg_replace('/[^a-z]/', '', strtolower(trim($v))),
            'zp' => preg_replace('/\s/', '', strtolower(trim($v))),
            'country' => substr(strtolower(trim($v)), 0, 2),
            default => trim($v),
        };
    }

    public static function userData(array $raw): array
    {
        $out = [];
        foreach (['client_ip_address', 'client_user_agent', 'fbp', 'fbc'] as $k) { if (! empty($raw[$k])) { $out[$k] = $raw[$k]; } }
        foreach (['em', 'ph', 'fn', 'ln', 'ct', 'st', 'zp', 'country', 'external_id'] as $k) {
            $v = $raw[$k] ?? null;
            if (! $v || ! is_string($v)) { continue; }
            $hashed = preg_match('/^[a-f0-9]{64}$/', $v) === 1;
            $n = $hashed ? $v : self::norm($k, $v);
            if ($n !== '') { $out[$k] = [preg_match('/^[a-f0-9]{64}$/', $n) ? $n : hash('sha256', $n)]; }
        }
        return $out;
    }

    public static function config(): ?array
    {
        $v = DB::table('site_settings')->where('key', 'meta_tracking_config')->value('value');
        $c = is_string($v) ? json_decode($v, true) : $v;
        return is_array($c) ? $c : null;
    }

    /** @return array{ok: bool, status: int, body: mixed} */
    public static function send(array $config, array $event): array
    {
        $body = ['data' => [$event], 'partner_agent' => 'lovable'];
        if (! empty($config['test_event_code'])) { $body['test_event_code'] = $config['test_event_code']; }
        $r = Http::timeout(20)->post("https://graph.facebook.com/v21.0/{$config['pixel_id']}/events?access_token={$config['capi_access_token']}", $body);
        // While the main Pixel is in test mode (Test Event Code set) nothing goes to the additional Pixels as a real event.
        if (empty($config['test_event_code'])) { self::fanOut(self::extraTargets($config), $event); }
        return ['ok' => $r->successful(), 'status' => $r->status(), 'body' => $r->json() ?? (object) []];
    }

    /**
     * Additional Pixels (Settings → Meta → Additional Pixels, Zabely parity) that get every server event the main Pixel
     * gets, with the same event_id. Each needs its own token (site_settings meta_extra_capi_<pixel id>); skipped without one.
     *
     * @return list<array{pixel: string, token: string}>
     */
    public static function extraTargets(array $config): array
    {
        $list = is_array($config['extra_pixels'] ?? null) ? $config['extra_pixels'] : [];
        if ($list === []) { return []; }
        $tokens = [];
        foreach (DB::table('site_settings')->where('key', 'like', 'meta_extra_capi_%')->pluck('value', 'key') as $key => $raw) {
            $v = is_string($raw) ? json_decode($raw, true) : $raw;
            $tokens[substr((string) $key, strlen('meta_extra_capi_'))] = is_array($v) ? ($v['token'] ?? null) : null;
        }
        $out = [];
        foreach ($list as $p) {
            $id = is_array($p) ? (string) ($p['id'] ?? '') : '';
            $token = $tokens[$id] ?? null;
            if (! preg_match('/^\d{5,30}$/', $id) || $id === (string) ($config['pixel_id'] ?? '') || ($p['server'] ?? true) === false || ! is_string($token) || $token === '') { continue; }
            $out[$id] = ['pixel' => $id, 'token' => $token];
        }
        return array_values(array_slice($out, 0, 5));
    }

    /** Best-effort copies to the additional Pixels; a failure there is logged and never affects the main Pixel. */
    public static function fanOut(array $targets, array $event): void
    {
        foreach ($targets as $t) {
            try {
                $r = Http::timeout(8)->post("https://graph.facebook.com/v21.0/{$t['pixel']}/events?access_token={$t['token']}", ['data' => [$event], 'partner_agent' => 'lovable']);
                if (! $r->successful()) { \Illuminate\Support\Facades\Log::warning('META_EXTRA_PIXEL', ['pixel' => $t['pixel'], 'status' => $r->status()]); }
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::warning('META_EXTRA_PIXEL', ['pixel' => $t['pixel'], 'm' => $e->getMessage()]);
            }
        }
    }

    /** allowedConsent(): latest choice of the visitor must also be advertising=true with the current notice version. */
    public static function consent(mixed $choiceId): ?array
    {
        if (! is_string($choiceId)) { return null; }
        $o = DB::table('ad_consent_choices')->where('id', $choiceId)->first();
        if (! $o || ! $o->advertising || $o->notice_version !== self::CONSENT_VERSION) { return null; }
        $l = DB::table('ad_consent_choices')->where('visitor_id', $o->visitor_id)->orderByDesc('created_at')->first();
        if (! $l || ! $l->advertising || $l->notice_version !== self::CONSENT_VERSION) { return null; }
        $a = (array) $l;
        $a['matching'] = (bool) ($o->matching && $l->matching);
        return $a;
    }
}
