<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Marketing pages from Zabely's admin (same names and JSON), on Aziz Bazar's tables. */
final class MarketingRpc
{
    /** Admin → Marketing → Meta events: events sent to Meta per Bangladesh hour of one day, next to that hour's orders. */
    public static function admin_meta_event_stats(array $a): mixed
    {
        if (! Ctx::access()->isStaff()) { throw new DomainException('Not authorized'); }
        $day = is_string($a['_day'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $a['_day']) ? $a['_day'] : now('Asia/Dhaka')->format('Y-m-d');
        $from = CarbonImmutable::parse("$day 00:00:00", 'Asia/Dhaka')->utc();
        $range = [$from->format('Y-m-d H:i:s'), $from->addDay()->format('Y-m-d H:i:s')];
        $hour = fn ($utc) => (int) CarbonImmutable::parse((string) $utc, 'UTC')->setTimezone('Asia/Dhaka')->format('G');

        $cells = [];
        foreach (DB::table('meta_event_logs')->where('created_at', '>=', $range[0])->where('created_at', '<', $range[1])->get(['created_at', 'event_name', 'result']) as $e) {
            $res = strtolower((string) $e->result);
            if (! in_array($res, ['success', 'failed', 'error'], true)) { continue; } // skipped / already sent: nothing went to Meta
            $k = $hour($e->created_at) . '|' . $e->event_name;
            $cells[$k] ??= ['hour' => $hour($e->created_at), 'event' => $e->event_name, 'source' => 'server', 'sent' => 0, 'not_sent' => 0,
                'product_page' => 0, 'with_fbc' => 0, 'with_ipv6' => 0, 'flagged' => 0];
            $cells[$k][$res === 'success' ? 'sent' : 'not_sent']++;
        }
        $orders = [];
        foreach (DB::table('orders')->where('created_at', '>=', $range[0])->where('created_at', '<', $range[1])->where('is_deleted', 0)->get(['created_at', 'status']) as $o) {
            $h = $hour($o->created_at);
            $orders[$h] ??= ['hour' => $h, 'orders' => 0, 'incomplete' => 0];
            $orders[$h][$o->status === 'abandoned' ? 'incomplete' : 'orders']++;
        }
        $last = DB::table('meta_event_logs')->where('result', 'success')->max('created_at');

        return ['day' => $day, 'events' => array_values($cells), 'orders' => array_values($orders), 'waiting' => 0, 'last_sent_at' => $last];
    }
}
