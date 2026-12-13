<?php

namespace App\Services\Courier;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** Port of _shared/courier-rating.ts, courier-rating-service.ts and bdcourier-history.ts. */
final class Rating
{
    public const PROVIDERS = ['steadfast', 'bdcourier', 'pathao'];
    public const LABELS = ['bdcourier' => 'BD Courier', 'steadfast' => 'Steadfast', 'pathao' => 'Pathao'];
    public const CACHE_VERSION = 3;
    public const BD_CACHE_VERSION = 2;
    public const CONFIG_KEY = 'courier_rating_config';
    public const STATE_KEY = 'courier_rating_state';

    // ---------- config / phone ----------
    public static function readConfig(mixed $raw): array
    {
        $r = is_array($raw) ? $raw : [];
        $prov = ['steadfast' => ['enabled' => true], 'bdcourier' => ['enabled' => false], 'pathao' => ['enabled' => false]];
        foreach (self::PROVIDERS as $id) { if (isset($r['providers'][$id]['enabled']) && is_bool($r['providers'][$id]['enabled'])) { $prov[$id] = ['enabled' => $r['providers'][$id]['enabled']]; } }
        $prov['pathao'] = ['enabled' => false];
        $hours = is_numeric($r['cache_hours'] ?? null) ? (float) $r['cache_hours'] : 0;
        $primary = array_key_exists('primary', $r) && $r['primary'] === null ? null : (in_array($r['primary'] ?? null, self::PROVIDERS, true) ? $r['primary'] : 'steadfast');
        $fb = in_array($r['fallback'] ?? null, self::PROVIDERS, true) && $r['fallback'] !== $primary ? $r['fallback'] : null;
        return ['primary' => $primary, 'fallback' => $fb, 'cache_hours' => ($hours >= 1 && $hours <= 168) ? $hours : 24, 'providers' => $prov];
    }

    public static function normalizeMobile(mixed $in): ?string
    {
        if (! is_string($in) || strlen($in) > 30) { return null; }
        $d = preg_replace('/[\s().\-]/', '', $in);
        if (! preg_match('/^\+?\d+$/', $d)) { return null; }
        $d = ltrim($d, '+');
        if (str_starts_with($d, '00880')) { $d = '0' . substr($d, 5); }
        elseif (str_starts_with($d, '880')) { $d = '0' . substr($d, 3); }
        elseif (preg_match('/^1[3-9]\d{8}$/', $d)) { $d = '0' . $d; }
        return preg_match('/^01[3-9]\d{8}$/', $d) ? $d : null;
    }

    public static function cacheKey(string $local): string { return '880' . substr($local, 1); }
    public static function mask(string $p): string { return strlen($p) >= 8 ? substr($p, 0, 3) . '****' . substr($p, -4) : '****'; }

    private static function num(mixed $v): int|float|null
    {
        if ($v === null || $v === '' || is_bool($v)) { return null; }
        $s = preg_replace('/%$/', '', (string) $v);
        if (! is_numeric($s) || (float) $s < 0) { return null; }
        return $s + 0;
    }
    private static function pct(mixed $v): int|float|null { $n = self::num($v); return $n !== null && $n <= 100 ? $n : null; }

    // ---------- parsers ----------
    public static function parseSteadfast(mixed $data, string $phone): ?array
    {
        if (! is_array($data) || (int) ($data['status'] ?? 0) !== 200) { return null; }
        $delivered = self::num($data['delivered_count'] ?? null); $cancelled = self::num($data['cancelled_count'] ?? null);
        if ($delivered === null && $cancelled === null) { return null; }
        $d = $delivered ?? 0; $c = $cancelled ?? 0; $has = $d + $c > 0;
        $rate = $has ? self::pct($data['delivery_ratio'] ?? null) : null;
        unset($data['phone']);
        return ['provider' => 'steadfast', 'status' => 'success', 'phone' => $phone, 'has_history' => $has, 'total_parcels' => null, 'delivered_parcels' => $delivered, 'cancelled_parcels' => $cancelled, 'returned_parcels' => null,
            'success_rate' => $rate, 'cancellation_rate' => $has ? self::pct($data['cancellation_ratio'] ?? null) : null, 'return_rate' => $has ? self::pct($data['return_ratio'] ?? null) : null,
            'risk_label' => is_string($data['level'] ?? null) && $data['level'] !== '' ? $data['level'] : null, 'risk_score' => self::num($data['score'] ?? null),
            'volume_range' => is_string($data['volume_range'] ?? null) && $data['volume_range'] !== '' ? $data['volume_range'] : null, 'total_reports' => self::num($data['total_reports'] ?? null),
            'doubtful_reports' => is_bool($data['doubtful_reports'] ?? null) ? $data['doubtful_reports'] : null,
            'fraud_categories' => array_values(array_filter((array) ($data['fraud_categories'] ?? []), 'is_string')),
            'breakdown' => $has ? ['steadfast' => ['success' => $d, 'cancel' => $c, 'total' => $d + $c] + ($rate !== null ? ['rate' => $rate] : [])] : [],
            'raw_response' => $data, 'checked_at' => gmdate('Y-m-d\TH:i:s.v\Z')];
    }

    public static function parseBdCourier(mixed $data): ?array
    {
        if (! is_array($data) || ($data['status'] ?? null) !== 'success' || ! is_array($data['data'] ?? null)) { return null; }
        $cd = []; $ts = $tc = $td = 0;
        foreach ($data['data'] as $key => $value) {
            if ($key === 'summary' || $key === 'phone' || ! is_array($value)) { continue; }
            $sc = self::num($value['success_parcel'] ?? $value['success'] ?? $value['delivered'] ?? null);
            $cc = self::num($value['cancelled_parcel'] ?? $value['cancel'] ?? $value['cancelled'] ?? null);
            $s = $sc ?? 0; $c = $cc ?? 0; $t = $s + $c;
            $vol = self::num($value['total_parcel'] ?? $value['total'] ?? null); $rate = self::num($value['success_ratio'] ?? $value['success_rate'] ?? null);
            $st = ['success' => $s, 'cancel' => $c, 'total' => $t];
            if ($vol !== null) { $st['volume'] = $vol; }
            if ($rate !== null && $rate <= 100) { $st['rate'] = $rate; }
            if (($sc === null && $cc === null) || ($t === 0 && ($rate ?? 0) > 0)) { $st['countsAvailable'] = false; }
            $cd[strtolower((string) (($value['name'] ?? '') ?: $key))] = $st;
            $ts += $s; $tc += $c; $td += $t;
        }
        if (! $cd) { return null; }
        $rep = self::num($data['success_ratio'] ?? $data['data']['summary']['success_ratio'] ?? $data['data']['summary']['success_rate'] ?? null);
        return ['courierData' => $cd, 'totalSuccess' => $ts, 'totalCancel' => $tc, 'totalDeliveries' => $td, 'rating' => ($rep !== null && $rep <= 100) ? $rep : ($td > 0 ? $ts / $td * 100 : null)];
    }

    // ---------- failures ----------
    public static function classify(int $status, string $message): string
    {
        if ($status === 429 || (preg_match('/limit/i', $message) && $status !== 401 && $status !== 403)) { return 'rate_limited'; }
        if ($status === 401 || $status === 403) { return 'auth_failed'; }
        if ($status === 408) { return 'timeout'; }
        return $status >= 500 ? 'server_error' : 'client_error';
    }

    private static function fail(?string $provider, string $kind, int $status, string $msg, ?string $resetAt = null): array
    {
        return ['ok' => false, 'failure' => ['provider' => $provider, 'kind' => $kind, 'status' => $status, 'message' => $msg] + ($resetAt ? ['resetAt' => $resetAt] : [])];
    }

    public static function fallbackAllowed(array $f): bool { return in_array($f['kind'], ['timeout', 'network', 'server_error', 'rate_limited'], true); }

    private static function resetAt(array $headers, mixed $data): ?string
    {
        $h = fn ($k) => $headers[$k][0] ?? null;
        $now = time() * 1000;
        foreach ([$h('retry-after'), $h('x-ratelimit-reset'), $h('ratelimit-reset'), $data['retry_after'] ?? null, $data['reset_at'] ?? null, $data['reset'] ?? null, $data['resets_at'] ?? null] as $c) {
            if ($c === null || $c === '') { continue; }
            $n = is_numeric($c) ? (float) $c : null; $t = null;
            if ($n !== null && $n > 0) { $t = $n > 1e12 ? $n : ($n > 1e9 ? $n * 1000 : $now + $n * 1000); }
            elseif (($d = strtotime((string) $c)) !== false) { $t = $d * 1000; }
            if ($t && $t > $now && $t < $now + 31 * 864e5) { return gmdate('Y-m-d\TH:i:s.v\Z', (int) ($t / 1000)); }
        }
        return null;
    }

    // ---------- adapters ----------
    public static function checkSteadfast(array $creds, string $phone): array
    {
        $local = self::normalizeMobile($phone);
        if (! $local) { return self::fail('steadfast', 'invalid_phone', 0, 'Invalid Bangladesh mobile number.'); }
        if (empty($creds['apiKey']) || empty($creds['secretKey'])) { return self::fail('steadfast', 'not_configured', 0, 'Steadfast API key/secret are not saved in Couriers settings.'); }
        try {
            $res = Http::withHeaders(['Api-Key' => $creds['apiKey'], 'Secret-Key' => $creds['secretKey']])->acceptJson()->timeout(10)->get(CourierTracking::STEADFAST . "/fraud_check/score/$local");
        } catch (\Illuminate\Http\Client\ConnectionException $e) {
            $timeout = str_contains(strtolower($e->getMessage()), 'timed out');
            return self::fail('steadfast', $timeout ? 'timeout' : 'network', 0, $timeout ? 'Steadfast did not answer in time.' : 'Could not reach Steadfast.');
        }
        $text = $res->body(); $data = json_decode($text, true);
        $status = ($res->successful() && is_array($data) && (int) ($data['status'] ?? 0) && (int) $data['status'] !== 200) ? (int) $data['status'] : $res->status();
        if ($res->successful() && $status === 200) {
            $r = self::parseSteadfast($data, $local);
            return $r ? ['ok' => true, 'result' => $r] : self::fail('steadfast', 'bad_response', $status, 'Steadfast answered without delivery counts.');
        }
        $msg = mb_substr(trim(preg_replace('/\s+/', ' ', (string) ((is_array($data) ? ($data['message'] ?? '') : '') ?: (mb_substr($text, 0, 200) ?: "HTTP $status")))), 0, 200);
        $kind = self::classify($status, $msg);
        return self::fail('steadfast', $kind, $status, $msg, $kind === 'rate_limited' ? self::resetAt($res->headers(), $data) : null);
    }

    public static function checkBdCourier(string $apiKey, string $phone, string $base = 'https://api.bdcourier.com'): array
    {
        $local = self::normalizeMobile($phone);
        if (! $local) { return self::fail('bdcourier', 'invalid_phone', 0, 'Invalid Bangladesh mobile number.'); }
        if ($apiKey === '') { return self::fail('bdcourier', 'not_configured', 0, 'BD Courier API key is not saved.'); }
        try {
            $res = Http::withToken($apiKey)->acceptJson()->timeout(15)->post(rtrim($base, '/') . '/courier-check', ['phone' => $local]);
        } catch (\Illuminate\Http\Client\ConnectionException $e) {
            return str_contains(strtolower($e->getMessage()), 'timed out') ? self::fail('bdcourier', 'timeout', 0, 'BD Courier did not answer in time.') : self::fail('bdcourier', 'network', 0, $e->getMessage());
        }
        $raw = $res->body(); $data = json_decode($raw, true);
        if (! $res->successful() || ! is_array($data) || ($data['status'] ?? null) !== 'success' || ! is_array($data['data'] ?? null)) {
            $msg = mb_substr(trim(preg_replace('/\s+/', ' ', (string) ((is_array($data) ? ($data['message'] ?? '') : '') ?: (mb_substr($raw, 0, 200) ?: 'HTTP ' . $res->status())))), 0, 200);
            $limit = $res->status() === 429 || preg_match('/limit/i', $msg);
            return self::fail('bdcourier', $limit ? 'rate_limited' : self::classify($res->status(), $msg), $res->status(), $msg);
        }
        $r = self::parseBdCourier($data);
        if (! $r) { return self::fail('bdcourier', 'network', 200, 'BD Courier returned no data.'); }
        return ['ok' => true, 'result' => ['provider' => 'bdcourier', 'status' => 'success', 'phone' => $local, 'has_history' => $r['totalDeliveries'] > 0 || $r['rating'] !== null, 'total_parcels' => $r['totalDeliveries'],
            'delivered_parcels' => $r['totalSuccess'], 'cancelled_parcels' => $r['totalCancel'], 'returned_parcels' => null, 'success_rate' => $r['rating'], 'cancellation_rate' => null, 'return_rate' => null,
            'risk_label' => null, 'risk_score' => null, 'volume_range' => null, 'total_reports' => null, 'doubtful_reports' => null, 'fraud_categories' => [], 'breakdown' => $r['courierData'],
            'raw_response' => ['couriers' => array_keys($r['courierData'])], 'checked_at' => gmdate('Y-m-d\TH:i:s.v\Z')]];
    }

    public static function cooldownMinutes(string $p, string $kind): int
    {
        return match ($kind) { 'rate_limited' => $p === 'bdcourier' ? 60 : 15, 'auth_failed' => 360, 'server_error', 'timeout', 'network' => 2, default => 0 };
    }

    public static function legacy(array $r): array
    {
        $d = $r['delivered_parcels'] ?? 0; $c = $r['cancelled_parcels'] ?? 0;
        $known = $r['provider'] === 'bdcourier' ? ($r['total_parcels'] ?? $d + $c) : $d + $c;
        return ['rating' => $r['has_history'] ? (int) round($r['success_rate'] ?? 50) : 50, 'totalDeliveries' => $known, 'successfulDeliveries' => $d, 'failedDeliveries' => $c, 'source' => $r['has_history'] ? 'courier' : 'new_customer'];
    }

    public static function publicNormalized(array $r): array { unset($r['raw_response']); return $r; }

    // ---------- chain ----------
    /** @param array<string, callable> $adapters */
    public static function runChain(array $config, array $adapters, callable $cooldown): array
    {
        $attempts = []; $failures = [];
        $try = function (string $p) use (&$attempts, &$failures, $config, $adapters, $cooldown): array {
            if (! ($config['providers'][$p]['enabled'] ?? false)) { return self::fail($p, 'disabled', 0, self::LABELS[$p] . ' rating is disabled.'); }
            if ($cd = $cooldown($p)) { $attempts[] = ['provider' => $p, 'outcome' => 'skipped', 'kind' => $cd['kind'], 'status' => $cd['status']]; return ['ok' => false, 'failure' => $cd + ['cooldown' => true]]; }
            if (! isset($adapters[$p])) {
                $kind = $p === 'pathao' ? 'not_verified' : 'not_configured';
                $attempts[] = ['provider' => $p, 'outcome' => 'skipped', 'kind' => $kind];
                return self::fail($p, $kind, 0, $p === 'pathao' ? 'Pathao rating is not verified yet.' : self::LABELS[$p] . ' is not configured.');
            }
            $r = $adapters[$p]();
            $attempts[] = $r['ok'] ? ['provider' => $p, 'outcome' => 'success'] : ['provider' => $p, 'outcome' => 'failed', 'kind' => $r['failure']['kind'], 'status' => $r['failure']['status']];
            if (! $r['ok']) { $failures[] = $r['failure']; }
            return $r;
        };
        if (! $config['primary']) { return ['result' => null, 'failure' => ['provider' => null, 'kind' => 'no_provider', 'status' => 0, 'message' => 'No rating provider is selected.'], 'failures' => $failures, 'attempts' => $attempts, 'fallbackUsed' => false]; }
        $first = $try($config['primary']);
        if ($first['ok']) { return ['result' => $first['result'], 'failure' => null, 'failures' => $failures, 'attempts' => $attempts, 'fallbackUsed' => false]; }
        $fb = $config['fallback'];
        if ($fb && $fb !== $config['primary'] && ($config['providers'][$fb]['enabled'] ?? false) && self::fallbackAllowed($first['failure'])) {
            $second = $try($fb);
            if ($second['ok']) { return ['result' => $second['result'], 'failure' => $first['failure'], 'failures' => $failures, 'attempts' => $attempts, 'fallbackUsed' => true]; }
        }
        return ['result' => null, 'failure' => $first['failure'], 'failures' => $failures, 'attempts' => $attempts, 'fallbackUsed' => false];
    }

    // ---------- DB-bound ----------
    private static function fp(string $v): string { return substr(hash('sha256', $v), 0, 12); }

    private static function jv(mixed $v): mixed { return is_string($v) ? json_decode($v, true) : $v; }

    public static function context(): array
    {
        $by = [];
        foreach (DB::table('site_settings')->whereIn('key', [self::CONFIG_KEY, self::STATE_KEY, 'fraud_check_config'])->get(['key', 'value']) as $r) { $by[$r->key] = self::jv($r->value); }
        $sf = DB::table('couriers')->where('code', 'steadfast')->first(['api_key', 'api_secret']);
        $fc = is_array($by['fraud_check_config'] ?? null) ? $by['fraud_check_config'] : [];
        $creds = []; $fps = [];
        if ($sf && $sf->api_key && $sf->api_secret) { $creds['steadfast'] = ['apiKey' => $sf->api_key, 'secretKey' => $sf->api_secret]; $fps['steadfast'] = self::fp($sf->api_key . ':' . $sf->api_secret); }
        if (! empty($fc['bdcourier_api_key'])) { $creds['bdcourier'] = ['apiKey' => $fc['bdcourier_api_key'], 'baseUrl' => $fc['bdcourier_base_url'] ?? 'https://api.bdcourier.com']; $fps['bdcourier'] = self::fp($fc['bdcourier_api_key']); }
        return ['config' => self::readConfig($by[self::CONFIG_KEY] ?? null), 'state' => is_array($by[self::STATE_KEY] ?? null) ? $by[self::STATE_KEY] : [], 'creds' => $creds, 'fps' => $fps, 'fraudCheckEnabled' => ($fc['is_enabled'] ?? null) === true];
    }

    public static function adapterFor(array $ctx, string $p, string $phone): ?callable
    {
        if ($p === 'steadfast' && isset($ctx['creds']['steadfast'])) { return fn () => self::checkSteadfast($ctx['creds']['steadfast'], $phone); }
        if ($p === 'bdcourier' && isset($ctx['creds']['bdcourier'])) { return fn () => self::checkBdCourier($ctx['creds']['bdcourier']['apiKey'], $phone, $ctx['creds']['bdcourier']['baseUrl']); }
        return null;
    }

    public static function activeCooldown(array $ctx, string $p): ?array
    {
        $s = $ctx['state'][$p] ?? null;
        if (! $s || strtotime($s['until']) <= time()) { return null; }
        if (! empty($s['fingerprint']) && ! empty($ctx['fps'][$p]) && $s['fingerprint'] !== $ctx['fps'][$p]) { return null; }
        return ['provider' => $p, 'kind' => $s['kind'], 'status' => $s['status'], 'message' => $s['message']];
    }

    public static function updateState(array &$ctx, array $attempts, array $failures): void
    {
        $changed = false; $next = $ctx['state'];
        foreach ($attempts as $a) { if ($a['outcome'] === 'success' && isset($next[$a['provider']])) { unset($next[$a['provider']]); $changed = true; } }
        foreach ($failures as $f) {
            if (! $f['provider'] || ! empty($f['cooldown'])) { continue; }
            $base = self::cooldownMinutes($f['provider'], $f['kind']);
            if (! $base) { continue; }
            $prev = $ctx['state'][$f['provider']] ?? null;
            $streak = ($f['kind'] === 'rate_limited' && ($prev['kind'] ?? null) === 'rate_limited') ? min(($prev['streak'] ?? 1) + 1, 6) : 1;
            $min = $f['kind'] === 'rate_limited' ? min($base * 2 ** ($streak - 1), 360) : $base;
            $next[$f['provider']] = ['kind' => $f['kind'], 'status' => $f['status'], 'message' => $f['message'], 'until' => $f['resetAt'] ?? gmdate('Y-m-d\TH:i:s.v\Z', time() + $min * 60), 'resetSource' => isset($f['resetAt']) ? 'provider' : 'estimated',
                'streak' => $streak, 'fingerprint' => $ctx['fps'][$f['provider']] ?? null, 'at' => gmdate('Y-m-d\TH:i:s.v\Z')];
            $changed = true;
        }
        if ($changed) {
            $ctx['state'] = $next;
            $json = json_encode($next ?: new \stdClass);
            if (DB::table('site_settings')->where('key', self::STATE_KEY)->exists()) { DB::table('site_settings')->where('key', self::STATE_KEY)->update(['value' => $json]); }
            else { DB::table('site_settings')->insert(['id' => (string) \Illuminate\Support\Str::uuid(), 'key' => self::STATE_KEY, 'value' => $json]); }
        }
    }

    private static function cachedProvider(?object $row): ?string
    {
        $cd = $row ? self::jv($row->courier_data) : null; $m = $cd['_meta'] ?? null;
        if (! $m || empty($m['verified'])) { return null; }
        if (($m['version'] ?? null) === self::CACHE_VERSION && ! empty($m['provider'])) { return $m['provider']; }
        return ($m['version'] ?? null) === self::BD_CACHE_VERSION ? 'bdcourier' : null;
    }

    private static function fromCache(object $row, string $provider): array
    {
        $cd = self::jv($row->courier_data) ?: []; $meta = $cd['_meta'] ?? []; unset($cd['_meta']);
        return ['rating' => (int) $row->rating, 'totalDeliveries' => (int) $row->total_deliveries, 'successfulDeliveries' => (int) $row->successful_deliveries, 'failedDeliveries' => (int) $row->failed_deliveries, 'source' => $row->source, 'courierData' => $cd,
            'provider' => $provider, 'providerLabel' => self::LABELS[$provider], 'normalized' => $meta['normalized'] ?? null, 'fallbackUsed' => (bool) ($meta['fallbackUsed'] ?? false), 'checkedAt' => gmdate('Y-m-d\TH:i:s.v\Z', strtotime($row->cached_at . ' UTC'))];
    }

    /** @return array{ok: bool, ...} */
    public static function lookup(mixed $phoneInput, bool $skipCache = false, bool $cacheOnly = false): array
    {
        $local = self::normalizeMobile($phoneInput);
        if (! $local) { return ['ok' => false, 'invalidPhone' => true, 'failure' => ['provider' => null, 'kind' => 'invalid_phone', 'status' => 0, 'message' => 'Invalid Bangladesh mobile number.'], 'attempts' => []]; }
        $key = self::cacheKey($local);
        $ctx = self::context();
        $row = DB::table('fraud_check_cache')->where('phone', $key)->first();
        $chain = array_values(array_filter([$ctx['config']['primary'], $ctx['config']['fallback']], fn ($p) => $p && ($ctx['config']['providers'][$p]['enabled'] ?? false)));
        $rowProv = self::cachedProvider($row);
        $expired = $row ? strtotime($row->expires_at . ' UTC') <= time() : true;
        if (! $skipCache && $row && $rowProv && in_array($rowProv, $chain, true) && ! $expired) { return ['ok' => true, 'data' => self::fromCache($row, $rowProv), 'cached' => true, 'stale' => false, 'failure' => null, 'attempts' => []]; }
        if ($cacheOnly) {
            if ($row && $rowProv) { return ['ok' => true, 'data' => self::fromCache($row, $rowProv), 'cached' => true, 'stale' => $expired, 'failure' => null, 'attempts' => []]; }
            return ['ok' => false, 'notChecked' => true, 'failure' => null, 'attempts' => []];
        }
        $adapters = [];
        foreach (self::PROVIDERS as $p) { if ($a = self::adapterFor($ctx, $p, $local)) { $adapters[$p] = $a; } }
        $o = self::runChain($ctx['config'], $adapters, fn ($p) => self::activeCooldown($ctx, $p));
        try { self::updateState($ctx, $o['attempts'], $o['failures']); } catch (\Throwable $e) { report($e); }
        if ($o['result']) {
            $r = $o['result']; $leg = self::legacy($r); $now = gmdate('Y-m-d H:i:s') . '.000000';
            $payload = ['rating' => $leg['rating'], 'total_deliveries' => $leg['totalDeliveries'], 'successful_deliveries' => $leg['successfulDeliveries'], 'failed_deliveries' => $leg['failedDeliveries'], 'source' => $leg['source'],
                'courier_data' => json_encode($r['breakdown'] + ['_meta' => ['version' => self::CACHE_VERSION, 'verified' => true, 'provider' => $r['provider'], 'fallbackUsed' => $o['fallbackUsed'], 'normalized' => self::publicNormalized($r), 'raw' => $r['raw_response']]], JSON_UNESCAPED_UNICODE),
                'cached_at' => $now, 'checked_at' => $now, 'expires_at' => gmdate('Y-m-d H:i:s', time() + (int) ($ctx['config']['cache_hours'] * 3600)) . '.000000', 'updated_at' => $now, 'is_fallback' => 0];
            if ($row) { DB::table('fraud_check_cache')->where('phone', $key)->update($payload); }
            else { DB::table('fraud_check_cache')->insert(['id' => (string) \Illuminate\Support\Str::uuid(), 'phone' => $key] + $payload); }
            return ['ok' => true, 'cached' => false, 'stale' => false, 'failure' => $o['failure'], 'attempts' => $o['attempts'], 'data' => $leg + ['courierData' => $r['breakdown'], 'provider' => $r['provider'], 'providerLabel' => self::LABELS[$r['provider']],
                'normalized' => self::publicNormalized($r), 'fallbackUsed' => $o['fallbackUsed'], 'checkedAt' => $r['checked_at']]];
        }
        if ($row && $rowProv) { return ['ok' => true, 'data' => self::fromCache($row, $rowProv), 'cached' => true, 'stale' => true, 'failure' => $o['failure'], 'attempts' => $o['attempts']]; }
        return ['ok' => false, 'failure' => $o['failure'], 'attempts' => $o['attempts']];
    }

    public static function failureStatus(?array $f): array
    {
        if (! $f) { return []; }
        $label = $f['provider'] ? self::LABELS[$f['provider']] : 'Courier rating';
        $status = match ($f['kind']) { 'rate_limited' => 'limit_reached', 'auth_failed' => 'auth_failed', 'disabled', 'no_provider' => 'disabled', default => 'error' };
        $reason = match (true) {
            $f['kind'] === 'auth_failed' => "$label rejected the saved API credentials ({$f['message']}). Check them in Settings → Couriers.",
            $f['kind'] === 'rate_limited' => "$label usage limit reached ({$f['message']}).",
            in_array($f['kind'], ['timeout', 'network', 'server_error'], true) => "$label is temporarily unavailable ({$f['message']}).",
            default => $f['message'],
        };
        return ['providerStatus' => $status, 'providerMessage' => ! empty($f['cooldown']) ? "$reason Paused for now to avoid repeated requests." : $reason, 'failedProvider' => $f['provider']];
    }
}
