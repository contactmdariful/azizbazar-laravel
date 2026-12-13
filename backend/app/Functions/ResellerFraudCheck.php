<?php

namespace App\Functions;

use App\Services\Courier\Rating as R;
use Illuminate\Support\Facades\DB;

final class ResellerFraudCheck
{
    public static function handle(array $b, FunctionContext $c): array
    {
        $m = fn (string $s, int $st) => ['status' => $st, 'body' => ['message' => $s]];
        if (! $c->user) { return $m('Please sign in to check a customer.', 401); }
        if (! $c->access()->isApprovedReseller()) { return $m('Only approved resellers can use Fraud Checker.', 403); }
        $phone = preg_replace('/^\+?880/', '0', preg_replace('/[\s()-]/', '', trim((string) ($b['phone'] ?? ''))));
        if (strlen((string) ($b['phone'] ?? '')) > 20 || ! preg_match('/^01[3-9]\d{8}$/', $phone) || array_diff(array_keys($b), ['phone'])) { return $m('Enter a valid Bangladesh mobile number.', 400); }
        $fc = DB::table('site_settings')->where('key', 'fraud_check_config')->value('value');
        $fc = is_string($fc) ? json_decode($fc, true) : $fc;
        if (empty($fc['is_enabled'])) { return $m('Fraud Checker is unavailable. Please contact support.', 503); }
        try { $l = R::lookup($phone); } catch (\Throwable) { return $m('Courier history could not be verified. Please try again later.', 500); }
        if (! $l['ok']) {
            if (! empty($l['invalidPhone'])) { return $m('Enter a valid Bangladesh mobile number.', 400); }
            $st = R::failureStatus($l['failure']);
            return $m(($st['providerStatus'] ?? null) === 'disabled' ? 'Fraud Checker is unavailable. Please contact support.' : 'Courier history could not be verified. Please try again later.', 503);
        }
        $d = $l['data'];
        $cd = [];
        foreach ($d['courierData'] ?? [] as $name => $s) {
            $cd[$name] = ['success' => (int) ($s['success'] ?? 0), 'cancel' => (int) ($s['cancel'] ?? 0), 'total' => (int) ($s['total'] ?? 0)] + (array_key_exists('volume', $s) ? ['volume' => $s['volume']] : []) + (array_key_exists('rate', $s) ? ['rate' => $s['rate']] : []) + (array_key_exists('countsAvailable', $s) ? ['countsAvailable' => $s['countsAvailable']] : []);
        }
        return FunctionContext::ok(['success' => true, 'phone' => $phone, 'rating' => $d['source'] === 'new_customer' ? null : $d['rating'], 'totalDeliveries' => $d['totalDeliveries'], 'successfulDeliveries' => $d['successfulDeliveries'], 'failedDeliveries' => $d['failedDeliveries'],
            'courierData' => (object) $cd, 'provider' => $d['provider'], 'providerLabel' => $d['providerLabel'], 'cached' => $l['cached'], 'checkedAt' => $d['checkedAt']]);
    }
}
