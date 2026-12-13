<?php

namespace App\Functions;

use App\Services\Courier\Rating as R;
use Illuminate\Support\Facades\DB;

/** Port of check-courier-history (rating lookup, staff provider tools, order-limit/blocked upsert for checkout). */
final class CheckCourierHistory
{
    private static function setting(string $key): mixed
    {
        $v = DB::table('site_settings')->where('key', $key)->value('value');
        return is_string($v) ? json_decode($v, true) : $v;
    }

    private static function phone(string $p): string
    {
        $n = preg_replace('/\D/', '', $p);
        return str_starts_with($n, '880') ? $n : (str_starts_with($n, '0') ? '880' . substr($n, 1) : '880' . $n);
    }

    private static function ts(int $o = 0): string { return gmdate('Y-m-d H:i:s', time() + $o) . '.000000'; }

    public static function handle(array $b, FunctionContext $c): array
    {
        $phone = $b['phone'] ?? null; $action = $b['action'] ?? null;
        if ($action === 'provider_status' || $action === 'test_provider') {
            if (! $c->isStaff()) { return ['status' => 403, 'body' => ['success' => false, 'message' => 'Staff sign-in required.']]; }
            $ctx = R::context();
            if ($action === 'provider_status') {
                $prov = [];
                foreach (R::PROVIDERS as $p) {
                    $cd = R::activeCooldown($ctx, $p);
                    $prov[$p] = ['label' => R::LABELS[$p], 'enabled' => $ctx['config']['providers'][$p]['enabled'], 'configured' => $p === 'pathao' ? false : isset($ctx['creds'][$p]), 'verifiedAdapter' => $p !== 'pathao',
                        'cooldown' => $cd ? ['kind' => $cd['kind'], 'message' => $cd['message'], 'until' => $ctx['state'][$p]['until'] ?? null, 'resetSource' => $ctx['state'][$p]['resetSource'] ?? 'estimated'] : null,
                        'lastIssue' => isset($ctx['state'][$p]) ? ['kind' => $ctx['state'][$p]['kind'], 'at' => $ctx['state'][$p]['at']] : null];
                }
                return FunctionContext::ok(['success' => true, 'config' => $ctx['config'], 'providers' => $prov]);
            }
            $p = $b['provider'] ?? null;
            if (! in_array($p, R::PROVIDERS, true)) { return ['status' => 400, 'body' => ['success' => false, 'message' => 'Unknown provider.']]; }
            $local = R::normalizeMobile($phone);
            if (! $local) { return ['status' => 400, 'body' => ['success' => false, 'kind' => 'invalid_phone', 'message' => 'Enter a valid Bangladesh mobile number (01XXXXXXXXX).']]; }
            if (! $ctx['config']['providers'][$p]['enabled']) { return FunctionContext::ok(['success' => false, 'kind' => 'disabled', 'message' => R::LABELS[$p] . ' is disabled. Enable it and save before testing.']); }
            $paused = R::activeCooldown($ctx, $p);
            if ($paused && $paused['kind'] === 'rate_limited') { return FunctionContext::ok(['success' => false, 'provider' => $p, 'kind' => 'rate_limited', 'httpStatus' => $paused['status'], 'skipped' => true, 'until' => $ctx['state'][$p]['until'] ?? null, 'message' => R::LABELS[$p] . ' search limit reached. No request sent; try after the pause ends.']); }
            $ad = R::adapterFor($ctx, $p, $local);
            if (! $ad) { return FunctionContext::ok(['success' => false, 'kind' => $p === 'pathao' ? 'not_verified' : 'not_configured', 'message' => $p === 'pathao' ? 'Pathao rating is not available yet.' : R::LABELS[$p] . ' credentials are not saved.']); }
            $r = $ad();
            try { R::updateState($ctx, [['provider' => $p, 'outcome' => $r['ok'] ? 'success' : 'failed']], $r['ok'] ? [] : [$r['failure']]); } catch (\Throwable) { }
            if (! $r['ok']) { return FunctionContext::ok(['success' => false, 'provider' => $p, 'kind' => $r['failure']['kind'], 'httpStatus' => $r['failure']['status']] + R::failureStatus($r['failure'])); }
            $fields = array_keys($r['result']['raw_response']); if ($p === 'steadfast') { $fields[] = 'phone'; } sort($fields);
            return FunctionContext::ok(['success' => true, 'provider' => $p, 'httpStatus' => 200, 'fieldsDetected' => $fields, 'normalized' => R::publicNormalized($r['result'])]);
        }
        if (! is_string($phone) || strlen($phone) > 30 || ! R::normalizeMobile($phone)) { return ['status' => 400, 'body' => ['success' => false, 'message' => 'Phone number required']]; }
        $np = self::phone($phone);
        if ($action === 'upsert') { return self::upsert($b, $np); }

        $skip = ($b['skipCache'] ?? false) === true && $c->isStaff();
        $l = R::lookup($phone, $skip, ($b['cacheOnly'] ?? false) === true && ! $skip);
        $custId = DB::table('customers')->where('phone', $np)->value('id');
        if ($l['ok']) {
            $d = $l['data'];
            $resp = ['success' => true, 'rating' => $d['rating'], 'totalDeliveries' => $d['totalDeliveries'], 'successfulDeliveries' => $d['successfulDeliveries'], 'failedDeliveries' => $d['failedDeliveries'], 'returnedDeliveries' => 0,
                'customerId' => $custId, 'source' => $d['source']] + ($d['courierData'] ? ['courierData' => $d['courierData']] : []);
            if ($d['source'] === 'new_customer') { $resp['message'] = "No {$d['providerLabel']} delivery history found for this number (new customer)."; }
            elseif ($d['rating'] < 60) { $resp['message'] = 'Customer has poor delivery history. Recommend advance payment.'; }
            elseif ($d['rating'] < 80) { $resp['message'] = 'Customer has moderate delivery history. Monitor closely.'; }
            return FunctionContext::ok($resp + ['provider' => $d['provider'], 'providerLabel' => $d['providerLabel'], 'normalized' => $d['normalized'], 'fallbackUsed' => $d['fallbackUsed'], 'isFallback' => false,
                'cached' => $l['cached'], 'stale' => $l['stale'], 'checkedAt' => $d['checkedAt']] + (($l['stale'] || $d['fallbackUsed']) ? R::failureStatus($l['failure']) : []));
        }
        if (! empty($l['invalidPhone'])) { return ['status' => 400, 'body' => ['success' => false, 'message' => 'Phone number required']]; }
        if (! empty($l['notChecked'])) { return FunctionContext::ok(['success' => false, 'notChecked' => true, 'message' => 'Not checked yet']); }
        $del = DB::table('orders')->where('customer_phone', $np)->where('is_deleted', 0)->where('status', 'delivered')->count();
        $failed = DB::table('orders')->where('customer_phone', $np)->where('is_deleted', 0)->whereIn('status', ['returned', 'cancelled'])->count();
        $tot = $del + $failed;
        return FunctionContext::ok(['success' => true, 'rating' => $tot > 0 ? (int) round($del / $tot * 100) : 50, 'totalDeliveries' => $tot, 'successfulDeliveries' => $del, 'failedDeliveries' => $failed, 'returnedDeliveries' => 0, 'customerId' => $custId,
            'source' => $tot > 0 ? 'internal' : 'new_customer', 'message' => 'Courier history could not be checked.', 'provider' => 'internal', 'providerLabel' => 'Our orders', 'isFallback' => true, 'cached' => false, 'checkedAt' => gmdate('Y-m-d\TH:i:s.v\Z')] + R::failureStatus($l['failure']));
    }

    private static function scheduleCooldown(string $phone, ?string $name, int $hours): void
    {
        try {
            $at = self::ts($hours * 3600);
            if (DB::table('order_limit_notifications')->where('phone', $phone)->exists()) {
                DB::table('order_limit_notifications')->where('phone', $phone)->update(['customer_name' => $name ?: 'Customer', 'notify_at' => $at, 'is_sent' => 0]);
            } else {
                DB::table('order_limit_notifications')->insert(['id' => (string) \Illuminate\Support\Str::uuid(), 'phone' => $phone, 'customer_name' => $name ?: 'Customer', 'notify_at' => $at, 'is_sent' => 0]);
            }
        } catch (\Throwable $e) { report($e); }
    }

    private static function upsert(array $b, string $np): array
    {
        $device = $b['device_id'] ?? null; $name = $b['name'] ?? null; $address = $b['address'] ?? null;
        $blocked = DB::table('blocked_entries')->where(fn ($q) => $q->where('value', $np)->when($device, fn ($q2) => $q2->orWhere('value', $device)))->exists();
        if ($blocked || DB::table('customers')->where('phone', $np)->where('is_blocked', 1)->exists()) {
            return ['status' => 403, 'body' => ['success' => false, 'error_code' => 'CUSTOMER_BLOCKED', 'message' => 'This customer is blocked.']];
        }
        if ($device) {
            $ol = self::setting('order_limit_config') ?: ['is_enabled' => true, 'time_window_hours' => 24, 'max_orders' => 1];
            if (($ol['is_enabled'] ?? true) !== false) {
                $hours = ($ol['time_window_hours'] ?? 24) ?: 24; $max = ($ol['max_orders'] ?? 1) ?: 1; $cut = self::ts(-$hours * 3600);
                $base = fn () => DB::table('orders')->where('is_deleted', 0)->whereNotIn('status', ['cancelled', 'abandoned'])->where('created_at', '>=', $cut)->limit($max);
                if ($base()->where('customer_phone', $np)->count() >= $max) {
                    self::scheduleCooldown($np, $name, $hours);
                    return ['status' => 429, 'body' => ['success' => false, 'error_code' => 'ORDER_COOLDOWN', 'message' => "Order limit reached within last $hours hours.", 'time_window_hours' => $hours, 'max_orders' => $max]];
                }
                if ($base()->where('device_id', $device)->count() >= $max) {
                    self::scheduleCooldown($np, $name, $hours);
                    return ['status' => 429, 'body' => ['success' => false, 'error_code' => 'ORDER_COOLDOWN', 'message' => "Order limit reached within last $hours hours from this device.", 'time_window_hours' => $hours, 'max_orders' => $max]];
                }
            }
        }
        $ex = DB::table('customers')->where('phone', $np)->first(['id']);
        if ($ex) {
            $u = array_filter(['name' => $name, 'address' => $address]);
            if ($u) { DB::table('customers')->where('id', $ex->id)->update($u + ['updated_at' => self::ts()]); }
            return FunctionContext::ok(['success' => true, 'customerId' => $ex->id]);
        }
        $id = (string) \Illuminate\Support\Str::uuid();
        DB::table('customers')->insert(['id' => $id, 'name' => $name ?: 'Customer', 'phone' => $np, 'address' => $address ?: '', 'total_orders' => 1]);
        return FunctionContext::ok(['success' => true, 'customerId' => $id]);
    }
}
