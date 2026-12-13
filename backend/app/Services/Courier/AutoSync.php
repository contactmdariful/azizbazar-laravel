<?php

namespace App\Services\Courier;

use App\Services\OrderNotifier;
use Illuminate\Support\Facades\DB;

/** Port of courier-auto-sync: polls active shipped orders, oldest-synced first. */
final class AutoSync
{
    public const BATCH = 40;
    public const MIN_RESYNC_MINUTES = 20;

    /** @return array{checked: int, updated: int, errors: int, remaining: bool} */
    public static function run(bool $manual, int $sleepMicros = 250000): array
    {
        $couriers = DB::table('couriers')->get(['id', 'code', 'api_key', 'api_secret'])->keyBy('id');
        $q = DB::table('orders')->where('status', 'shipped')->where('is_deleted', 0)->whereNotNull('courier_id')
            ->where(fn ($w) => $w->whereNotNull('consignment_id')->orWhereNotNull('tracking_code'))
            ->orderByRaw('courier_last_sync_at IS NOT NULL')->orderBy('courier_last_sync_at')->limit(self::BATCH);
        if (! $manual) {
            $cut = now()->utc()->subMinutes(self::MIN_RESYNC_MINUTES)->format('Y-m-d H:i:s.u');
            $q->where(fn ($w) => $w->whereNull('courier_last_sync_at')->orWhere('courier_last_sync_at', '<', $cut));
        }
        $orders = $q->get(['id', 'order_number', 'status', 'courier_id', 'consignment_id', 'tracking_code', 'courier_last_sync_at']);
        $checked = $updated = $errors = 0;
        foreach ($orders as $o) {
            $c = $couriers[$o->courier_id] ?? null;
            if (! $c) { continue; }
            try {
                $r = DB::transaction(fn () => CourierTracking::syncOrder((array) $o, strtolower($c->code), $c->api_key, $c->api_secret,
                    fn ($id, $st, $trk) => OrderNotifier::handle(['order_id' => $id, 'new_status' => $st, 'tracking_code' => $trk], true), $manual ? 'bulk_status_check' : 'auto_status_check'));
                $checked++;
                if ($r['updated']) { $updated++; }
            } catch (\Throwable $e) {
                $errors++;
                logger()->warning("Courier sync failed for {$o->order_number}: " . $e->getMessage());
            }
            if ($sleepMicros) { usleep($sleepMicros); }
        }
        return ['checked' => $checked, 'updated' => $updated, 'errors' => $errors, 'remaining' => $orders->count() >= self::BATCH];
    }
}
