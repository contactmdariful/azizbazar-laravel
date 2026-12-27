<?php

namespace App\Services\ResellerApi;

use Illuminate\Support\Facades\DB;

/**
 * A customer's delivery record before a reseller sends their order: deliveries and returns across couriers
 * (the Fraud Checker lookup, when it is switched on) and their orders with Aziz Bazar. Counts only, no personal data.
 */
final class CustomerRisk
{
    /** @return array|null null when the phone is not a Bangladeshi mobile number */
    public static function lookup(string $phone): ?array
    {
        $raw = preg_replace('/\D/', '', $phone);
        if (str_starts_with($raw, '880')) { $raw = substr($raw, 2); }
        if (! preg_match('/^01[3-9]\d{8}$/', $raw)) { return null; }
        $own = DB::table('orders')->where('is_deleted', false)->whereIn('customer_phone', [$raw, '88' . $raw, '+88' . $raw])
            ->selectRaw("count(*) n, sum(case when status = 'delivered' then 1 else 0 end) d, sum(case when status = 'returned' then 1 else 0 end) rt, sum(case when status = 'cancelled' then 1 else 0 end) c")->first();
        $out = ['phone' => $raw, 'aziz_bazar' => ['orders' => (int) ($own->n ?? 0), 'delivered' => (int) ($own->d ?? 0), 'returned' => (int) ($own->rt ?? 0), 'cancelled' => (int) ($own->c ?? 0)], 'couriers' => null];
        $fc = DB::table('site_settings')->where('key', 'fraud_check_config')->value('value');
        $fc = is_string($fc) ? json_decode($fc, true) : $fc;
        if (! empty($fc['is_enabled'])) {
            try {
                $l = \App\Services\Courier\Rating::lookup($raw);
                if ($l['ok']) {
                    $d = $l['data'];
                    $tot = (int) ($d['totalDeliveries'] ?? 0); $ok = (int) ($d['successfulDeliveries'] ?? 0);
                    $out['couriers'] = ['total' => $tot, 'delivered' => $ok, 'failed' => (int) ($d['failedDeliveries'] ?? 0),
                        'success_rate' => $tot > 0 ? round($ok * 100 / $tot) : null, 'rating' => ($d['source'] ?? '') === 'new_customer' ? null : ($d['rating'] ?? null), 'checked_at' => $d['checkedAt'] ?? null];
                }
            } catch (\Throwable) { /* courier history is optional here */ }
        }
        $tot = $out['couriers']['total'] ?? 0; $rate = $out['couriers']['success_rate'] ?? null;
        $ret = $out['aziz_bazar']['returned']; $del = $out['aziz_bazar']['delivered'];
        $out['level'] = match (true) {
            ($tot === 0 && $del + $ret === 0) => 'new',
            ($rate !== null && $tot >= 3 && $rate < 60) || ($ret >= 2 && $ret >= $del) => 'high',
            ($rate !== null && $tot >= 3 && $rate < 80) || $ret > 0 => 'medium',
            default => 'low',
        };
        return $out;
    }
}
