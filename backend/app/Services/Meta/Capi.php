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
        return ['ok' => $r->successful(), 'status' => $r->status(), 'body' => $r->json() ?? (object) []];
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
