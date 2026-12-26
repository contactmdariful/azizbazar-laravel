<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Domain\OrderService;
use App\Domain\Writer;
use App\Services\FinanceReport;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Dashboard summary and the accounting RPCs (Zabely parity, same names, arguments and JSON). */
final class FinanceRpc
{
    private static function fail(string $m, string $code = 'P0001'): never
    {
        throw new DomainException($m, $code);
    }

    private static function requireStaff(): void
    {
        if (! Ctx::access()->isStaff()) { self::fail('Not authorized'); }
    }

    private static function requireAccounting(): void
    {
        $a = Ctx::access();
        if (! $a->isStaff() || ! ($a->isTeamAdmin() || $a->hasPermission('accounting.view'))) {
            self::fail('Not allowed to see accounts', '42501');
        }
    }

    private static function day(mixed $v): ?string
    {
        return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
    }

    /** [from, to] Dhaka days; this month so far when not given. */
    private static function range(array $a): array
    {
        $from = self::day($a['_from'] ?? null) ?? now('Asia/Dhaka')->startOfMonth()->toDateString();
        $to = self::day($a['_to'] ?? null) ?? now('Asia/Dhaka')->toDateString();
        return $from > $to ? [$to, $from] : [$from, $to];
    }

    private static function num(mixed $v): int|float
    {
        $f = round((float) ($v ?? 0), 2);
        return $f == (int) $f ? (int) $f : $f;
    }

    public static function admin_dashboard_summary(array $a): mixed
    {
        self::requireStaff();
        $raw = (string) ($a['_today_start'] ?? '');
        try {
            $todayStart = ($raw !== '' ? CarbonImmutable::parse($raw) : now('Asia/Dhaka')->startOfDay())->utc()->format('Y-m-d H:i:s.u');
        } catch (\Throwable) {
            $todayStart = now('Asia/Dhaka')->startOfDay()->utc()->format('Y-m-d H:i:s.u');
        }
        $sale = "'confirmed','shipped','delivered'";
        $today = DB::selectOne("select count(*) as n,
              coalesce(sum(case when status in ($sale) then total end), 0) as sales,
              coalesce(sum(case when status = 'delivered' then total end), 0) as delivered
            from orders where is_deleted = 0 and created_at >= ?", [$todayStart]);
        $agg = DB::selectOne("select count(*) as total,
              sum(case when status = 'pending' then 1 else 0 end) as pending, coalesce(sum(case when status = 'pending' then total end), 0) as pending_value,
              sum(case when status = 'confirmed' then 1 else 0 end) as confirmed, sum(case when status = 'shipped' then 1 else 0 end) as shipped,
              sum(case when status = 'delivered' then 1 else 0 end) as delivered, sum(case when status = 'cancelled' then 1 else 0 end) as cancelled,
              sum(case when status = 'returned' then 1 else 0 end) as returned, sum(case when status = 'abandoned' then 1 else 0 end) as abandoned,
              sum(case when is_flagged = 1 then 1 else 0 end) as flagged, coalesce(sum(case when status in ($sale) then total end), 0) as revenue,
              sum(case when status in ($sale) then 1 else 0 end) as sale_count, sum(case when status <> 'abandoned' then 1 else 0 end) as new_orders
            from orders where is_deleted = 0");
        $i = fn ($v) => (int) ($v ?? 0);
        $saleCount = $i($agg->sale_count);
        $revenue = (float) $agg->revenue;
        $customers = DB::table('customers')->where('is_deleted', 0);

        return [
            'total' => $i($agg->total),
            'todayOrders' => $i($today->n),
            'todaySales' => self::num($today->sales),
            'todayDeliveredRevenue' => self::num($today->delivered),
            'pending' => $i($agg->pending),
            'pendingValue' => self::num($agg->pending_value),
            'confirmed' => $i($agg->confirmed),
            'shipped' => $i($agg->shipped),
            'delivered' => $i($agg->delivered),
            'cancelled' => $i($agg->cancelled),
            'returned' => $i($agg->returned),
            'abandoned' => $i($agg->abandoned),
            'flagged' => $i($agg->flagged),
            'totalRevenue' => self::num($revenue),
            'saleCount' => $saleCount,
            'aov' => $saleCount > 0 ? (int) round($revenue / $saleCount) : 0,
            'conversionRate' => $i($agg->new_orders) > 0 ? (int) round($saleCount / $i($agg->new_orders) * 100) : 0,
            'products' => DB::table('products')->where('is_active', 1)->count(),
            'featuredProducts' => DB::table('products')->where('is_active', 1)->where('is_featured', 1)->count(),
            'customersTotal' => (clone $customers)->count(),
            'customersToday' => (clone $customers)->where('created_at', '>=', $todayStart)->count(),
            'customersBlocked' => (clone $customers)->where('is_blocked', 1)->count(),
        ];
    }

    /** Profit for a Dhaka-day range: earned on delivery, real courier charges, returns as losses. */
    public static function admin_finance_report(array $a): mixed
    {
        self::requireAccounting();
        [$from, $to] = self::range($a);
        return FinanceReport::report($from, $to, (bool) ($a['_with_orders'] ?? false));
    }

    /** Day / week / month rows of the same profit numbers, with a total row (Reports → Profit & Loss). */
    public static function admin_finance_series(array $a): mixed
    {
        self::requireAccounting();
        [$from, $to] = self::range($a);
        return FinanceReport::series($from, $to, (string) ($a['_by'] ?? 'day'));
    }

    /** Products, ads or courier money for a range (Reports pages). */
    public static function admin_finance_breakdown(array $a): mixed
    {
        self::requireAccounting();
        [$from, $to] = self::range($a);
        return match ((string) ($a['_kind'] ?? '')) {
            'products' => FinanceReport::products($from, $to),
            'ads' => FinanceReport::ads($from, $to),
            'courier' => FinanceReport::courier($from, $to),
            default => self::fail('Unknown report', '22023'),
        };
    }

    /** Closed months, newest first (month, net profit, who and when). */
    public static function admin_finance_closings(array $a): mixed
    {
        self::requireAccounting();
        $rows = DB::table('finance_closings')->orderByDesc('month')->limit(60)->get();
        $names = DB::table('users')->whereIn('id', $rows->pluck('closed_by')->filter()->all())->pluck('email', 'id');
        return $rows->map(fn ($r) => ['month' => $r->month, 'net_profit' => (float) $r->net_profit, 'closed_at' => $r->closed_at, 'closed_by' => $names[$r->closed_by] ?? null,
            'snapshot' => json_decode((string) $r->snapshot, true)])->all();
    }

    /** Close a finished month (keeps its numbers as they are now) or reopen it. Admins only; both go to the activity log. */
    public static function admin_finance_close(array $a): mixed
    {
        if (! Ctx::access()->isTeamAdmin()) { self::fail('Only an admin can close a month', '42501'); }
        $month = (string) ($a['_month'] ?? '');
        if (! preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month)) { self::fail('Month must look like 2026-11', '22023'); }
        $first = $month . '-01';
        $last = CarbonImmutable::parse($first, 'Asia/Dhaka')->endOfMonth()->format('Y-m-d');
        $log = fn (string $action) => DB::table('activity_logs')->insert(['id' => (string) Str::uuid(), 'user_id' => Ctx::uid(), 'action' => $action,
            'entity_type' => 'finance_month', 'details' => json_encode(['month' => $month]), 'created_at' => Ctx::now()]);
        if (($a['_reopen'] ?? false) === true) {
            DB::table('finance_closings')->where('month', $month)->delete();
            $log('finance_month_reopened');
            return ['month' => $month, 'closed' => false];
        }
        if ($last >= now('Asia/Dhaka')->toDateString()) { self::fail('A month can be closed only after its last day', '22023'); }
        $report = FinanceReport::report($first, $last);
        $report['courier'] = FinanceReport::courier($first, $last);
        DB::table('finance_closings')->updateOrInsert(['month' => $month], ['snapshot' => json_encode($report, JSON_UNESCAPED_UNICODE),
            'net_profit' => $report['net_profit'], 'closed_by' => Ctx::uid(), 'closed_at' => now('UTC')->format('Y-m-d H:i:s')]);
        $log('finance_month_closed');
        return ['month' => $month, 'closed' => true, 'net_profit' => $report['net_profit']];
    }

    /** Steadfast payouts read from its API, newest first. */
    public static function admin_courier_payments(array $a): mixed
    {
        self::requireAccounting();
        $n = fn ($v) => round((float) $v, 2);
        return DB::table('courier_payments')->orderByDesc('paid_at')->orderByDesc('requested_at')->limit(200)->get()
            ->map(fn ($p) => ['payment_id' => $p->payment_id, 'method' => $p->method, 'status' => $p->status, 'amount' => $n($p->amount),
                'due_bills' => $n($p->due_bills), 'charges' => $n($p->charges), 'total' => $n($p->total), 'parcels' => (int) $p->parcels,
                'matched_orders' => (int) $p->matched_orders, 'requested_at' => $p->requested_at, 'paid_at' => $p->paid_at, 'synced_at' => $p->synced_at])->all();
    }

    /** Money rows for a page of the order list (up to 200 ids). */
    public static function admin_orders_finance(array $a): mixed
    {
        self::requireAccounting();
        $ids = array_values(array_unique(array_filter((array) ($a['_order_ids'] ?? []), fn ($v) => is_string($v) && Str::isUuid($v))));
        if (! $ids) { return []; }
        if (count($ids) > 200) { self::fail('Too many orders', '22023'); }
        return FinanceReport::rows(fn ($q) => $q->whereIn('o.id', $ids));
    }

    /** Money breakdown of one order (order details). */
    public static function admin_order_finance(array $a): mixed
    {
        self::requireAccounting();
        $rows = FinanceReport::rows(fn ($q) => $q->where('o.id', (string) ($a['_order_id'] ?? '')));
        if (! $rows) { self::fail('Order not found'); }
        return $rows[0];
    }

    /** Staff types the courier's actual charge (and optionally COD charge / cash collected) for one order. */
    public static function staff_set_courier_charge(array $a): mixed
    {
        self::requireAccounting();
        $num = function ($v, string $label) {
            if ($v === null || $v === '') { return null; }
            if (! is_numeric($v) || (float) $v < 0 || (float) $v > 100000) { self::fail("Invalid $label"); }
            return round((float) $v, 2);
        };
        $o = DB::table('orders')->where('id', (string) ($a['_order_id'] ?? ''))->first();
        if (! $o || $o->is_deleted) { self::fail('Order unavailable or in Trash'); }
        $col = $o->status === 'returned' ? 'courier_return_charge' : 'courier_delivery_charge';
        $charge = $num($a['_courier_charge'] ?? null, 'courier charge');
        $changes = [$col => $charge, 'courier_charge_source' => $charge === null ? null : 'manual'];
        if (array_key_exists('_cod_charge', $a)) { $changes['cod_charge'] = $num($a['_cod_charge'], 'COD charge'); }
        if (array_key_exists('_cod_collected', $a)) { $changes['cod_collected'] = $num($a['_cod_collected'], 'collected amount'); }
        Writer::update('orders', ['id' => $o->id], $changes);
        OrderService::logEvent($o->id, 'courier_charge_set', $col, $o->{$col} === null ? null : (string) $o->{$col}, $charge === null ? null : (string) $charge, null, null);
        return FinanceReport::rows(fn ($q) => $q->where('o.id', $o->id))[0];
    }
}
