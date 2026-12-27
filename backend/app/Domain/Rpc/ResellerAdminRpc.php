<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Domain\Hooks;
use App\Domain\Writer;
use App\Services\ResellerNotify;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Admin → Resellers: list, profile, wallet ledger, balance adjustments, withdrawal queue, account tools.
 * Staff only (Rpc::STAFF_ONLY); money changes (adjust, withdrawals) need an admin or accounting staff.
 */
final class ResellerAdminRpc
{
    private const DONE = ['delivered'];
    private const BACK = ['returned'];

    private static function fail(string $m): never
    {
        throw new DomainException($m);
    }

    private static function requireMoney(): void
    {
        $a = Ctx::access();
        if (! $a->isStaff() || ! ($a->isTeamAdmin() || $a->hasPermission('accounting.view'))) {
            self::fail('Only an admin or accounts staff can change reseller money');
        }
    }

    private static function reseller(mixed $id, bool $lock = false): object
    {
        $id = (string) $id;
        $q = DB::table('resellers')->where('id', $id);
        $r = Str::isUuid($id) ? ($lock ? $q->lockForUpdate()->first() : $q->first()) : null;
        if (! $r) { self::fail('Reseller not found'); }
        return $r;
    }

    public static function n(mixed $v): int|float
    {
        $f = round((float) $v, 2);
        return $f == (int) $f ? (int) $f : $f;
    }

    public static function monthStart(): string
    {
        return CarbonImmutable::now('Asia/Dhaka')->startOfMonth()->utc()->format('Y-m-d H:i:s');
    }

    public static function log(string $resellerId, string $action, ?string $details = null): void
    {
        $uid = Ctx::uid();
        DB::table('reseller_activity')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $resellerId, 'action' => $action,
            'details' => $details === null ? null : mb_substr($details, 0, 2000), 'actor_id' => $uid, 'actor_name' => $uid ? Ctx::actorName() : 'System',
            'created_at' => Ctx::now()]);
    }

    /** Current plan per reseller: [reseller_id => ['name','is_premium','ends']]. */
    public static function plans(array $ids): array
    {
        if (! $ids) { return []; }
        $rows = DB::table('reseller_subscriptions as s')->join('reseller_subscription_plans as p', 'p.id', '=', 's.plan_id')
            ->whereIn('s.reseller_id', $ids)->where('s.status', 'active')
            ->where(fn ($w) => $w->whereNull('s.current_period_end')->orWhere('s.current_period_end', '>', now()->utc()->format('Y-m-d H:i:s')))
            ->orderBy('s.created_at')->get(['s.reseller_id', 'p.name', 'p.is_premium', 's.current_period_end']);
        $out = [];
        foreach ($rows as $r) { $out[$r->reseller_id] = ['name' => $r->name, 'is_premium' => (bool) $r->is_premium, 'ends' => $r->current_period_end]; }
        return $out;
    }

    /** Orders stats per reseller: this month's sales/orders, 90-day delivered/returned, last order. */
    public static function stats(array $ids): array
    {
        if (! $ids) { return []; }
        $month = self::monthStart();
        $d90 = now()->utc()->subDays(90)->format('Y-m-d H:i:s');
        $rows = DB::table('orders')->whereIn('reseller_id', $ids)->where('is_deleted', false)->groupBy('reseller_id')->selectRaw(
            "reseller_id,
             sum(case when created_at >= ? and status <> 'cancelled' then coalesce(reseller_sale_amount, total) else 0 end) month_sales,
             sum(case when created_at >= ? then 1 else 0 end) month_orders,
             sum(case when created_at >= ? and status = 'delivered' then 1 else 0 end) done90,
             sum(case when created_at >= ? and status = 'returned' then 1 else 0 end) back90,
             count(*) total_orders, max(created_at) last_order_at", [$month, $month, $d90, $d90])->get();
        $out = [];
        foreach ($rows as $r) {
            $fin = (int) $r->done90 + (int) $r->back90;
            $out[$r->reseller_id] = ['month_sales' => self::n($r->month_sales), 'month_orders' => (int) $r->month_orders, 'total_orders' => (int) $r->total_orders,
                'delivered_rate' => $fin ? (int) round(100 * (int) $r->done90 / $fin) : null, 'return_rate' => $fin ? (int) round(100 * (int) $r->back90 / $fin) : null,
                'finished_90' => $fin, 'last_order_at' => $r->last_order_at];
        }
        return $out;
    }

    public static function risk(?array $s): ?string
    {
        return $s && $s['finished_90'] >= 10 && $s['return_rate'] !== null && $s['return_rate'] >= 25 ? 'high_return' : null;
    }

    public static function admin_resellers_summary(array $a): mixed
    {
        $all = DB::table('resellers');
        $month = self::monthStart();
        return [
            'total' => (clone $all)->count(),
            'new_this_month' => (clone $all)->where('created_at', '>=', $month)->count(),
            'pending' => (clone $all)->where('status', 'pending')->count(),
            'active_this_month' => DB::table('orders')->whereNotNull('reseller_id')->where('is_deleted', false)->where('created_at', '>=', $month)->distinct()->count('reseller_id'),
            'wallet_owed' => self::n((clone $all)->sum('wallet_balance')),
            'pending_owed' => self::n((clone $all)->sum('pending_balance')),
            'withdrawals_pending' => DB::table('reseller_withdrawals')->where('status', 'pending')->count(),
            'withdrawals_pending_amount' => self::n(DB::table('reseller_withdrawals')->where('status', 'pending')->sum('amount')),
            'status_counts' => DB::table('resellers')->groupBy('status')->selectRaw('status, count(*) n')->pluck('n', 'status'),
            'open_tickets' => DB::table('reseller_tickets')->where('status', '!=', 'resolved')->where('needs_reply', true)->count(),
        ];
    }

    public static function admin_resellers_list(array $a): mixed
    {
        $q = DB::table('resellers');
        $st = (string) ($a['_status'] ?? 'all');
        if (in_array($st, ['pending', 'approved', 'rejected', 'suspended'], true)) { $q->where('status', $st); }
        $s = trim((string) ($a['_search'] ?? ''));
        if ($s !== '') {
            $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $s) . '%';
            $q->where(fn ($w) => $w->where('full_name', 'like', $like)->orWhere('business_name', 'like', $like)->orWhere('phone', 'like', $like)->orWhere('email', 'like', $like));
        }
        if (($a['_courier'] ?? '') === 'own') { $q->where('use_own_courier', true); }
        if (($a['_courier'] ?? '') === 'aziz') { $q->where('use_own_courier', false); }
        $rows = $q->orderByDesc('created_at')->limit(2000)->get(['id', 'full_name', 'business_name', 'phone', 'email', 'status', 'avatar_url', 'wallet_balance',
            'pending_balance', 'prepaid_balance', 'use_own_courier', 'created_at']);
        $ids = $rows->pluck('id')->all();
        $stats = self::stats($ids);
        $plans = self::plans($ids);
        $out = [];
        foreach ($rows as $r) {
            $sx = $stats[$r->id] ?? null;
            $plan = $plans[$r->id] ?? null;
            $item = ['id' => $r->id, 'full_name' => $r->full_name, 'business_name' => $r->business_name, 'phone' => $r->phone, 'email' => $r->email,
                'status' => $r->status, 'avatar_url' => $r->avatar_url, 'wallet_balance' => self::n($r->wallet_balance), 'pending_balance' => self::n($r->pending_balance),
                'prepaid_balance' => self::n($r->prepaid_balance), 'own_courier' => (bool) $r->use_own_courier, 'created_at' => $r->created_at,
                'month_sales' => $sx['month_sales'] ?? 0, 'month_orders' => $sx['month_orders'] ?? 0, 'total_orders' => $sx['total_orders'] ?? 0,
                'delivered_rate' => $sx['delivered_rate'] ?? null, 'return_rate' => $sx['return_rate'] ?? null, 'last_order_at' => $sx['last_order_at'] ?? null,
                'plan' => $plan['name'] ?? 'Free', 'premium' => (bool) ($plan['is_premium'] ?? false), 'risk' => self::risk($sx)];
            $plf = (string) ($a['_plan'] ?? '');
            if ($plf === 'premium' && ! $item['premium']) { continue; }
            if ($plf === 'free' && $item['premium']) { continue; }
            if (($a['_risk'] ?? '') === 'high_return' && $item['risk'] !== 'high_return') { continue; }
            $out[] = $item;
        }
        $sort = (string) ($a['_sort'] ?? 'newest');
        usort($out, match ($sort) {
            'sales' => fn ($x, $y) => $y['month_sales'] <=> $x['month_sales'],
            'wallet' => fn ($x, $y) => $y['wallet_balance'] <=> $x['wallet_balance'],
            'returns' => fn ($x, $y) => ($y['return_rate'] ?? -1) <=> ($x['return_rate'] ?? -1),
            'last_order' => fn ($x, $y) => strcmp((string) $y['last_order_at'], (string) $x['last_order_at']),
            default => fn ($x, $y) => strcmp((string) $y['created_at'], (string) $x['created_at']),
        });
        return $out;
    }

    public static function admin_reseller_overview(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $sx = self::stats([$r->id])[$r->id] ?? null;
        $plan = self::plans([$r->id])[$r->id] ?? null;
        $prevStart = CarbonImmutable::now('Asia/Dhaka')->startOfMonth()->subMonth()->utc()->format('Y-m-d H:i:s');
        $prevSales = DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', false)->where('status', '!=', 'cancelled')
            ->where('created_at', '>=', $prevStart)->where('created_at', '<', self::monthStart())->sum(DB::raw('coalesce(reseller_sale_amount, total)'));
        $from = CarbonImmutable::now('Asia/Dhaka')->startOfDay()->subDays(29);
        $daily = DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', false)->where('created_at', '>=', $from->utc()->format('Y-m-d H:i:s'))
            ->get(['created_at', 'status']);
        $series = [];
        for ($i = 0; $i < 30; $i++) { $series[$from->addDays($i)->format('Y-m-d')] = ['orders' => 0, 'delivered' => 0]; }
        foreach ($daily as $o) {
            $d = CarbonImmutable::parse($o->created_at, 'UTC')->setTimezone('Asia/Dhaka')->format('Y-m-d');
            if (isset($series[$d])) { $series[$d]['orders']++; $series[$d]['delivered'] += $o->status === 'delivered' ? 1 : 0; }
        }
        $recent = DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', false)->orderByDesc('created_at')->limit(8)
            ->get(['id', 'order_number', 'customer_name', 'customer_address', 'status', 'total', 'reseller_sale_amount', 'reseller_profit', 'reseller_customer_paid', 'reseller_advance_prepaid', 'courier_source', 'created_at']);
        $wd = DB::table('reseller_withdrawals')->where('reseller_id', $r->id)->where('status', 'pending')->first(['id', 'amount', 'method', 'created_at']);
        $tickets = DB::table('reseller_tickets')->where('reseller_id', $r->id)->where('status', '!=', 'resolved')->orderByDesc('last_message_at')->limit(3)
            ->get(['id', 'number', 'subject', 'needs_reply', 'last_message_at']);
        $notes = DB::table('reseller_activity')->where('reseller_id', $r->id)->where('action', 'note')->orderByDesc('created_at')->limit(5)->get(['id', 'details', 'actor_name', 'created_at']);
        $lastPaid = DB::table('reseller_withdrawals')->where('reseller_id', $r->id)->where('status', 'paid')->max('processed_at');
        $attention = [];
        if ($wd) { $attention[] = ['kind' => 'withdrawal', 'id' => $wd->id, 'amount' => self::n($wd->amount), 'method' => $wd->method, 'since' => $wd->created_at]; }
        foreach ($tickets as $t) { if ($t->needs_reply) { $attention[] = ['kind' => 'ticket', 'id' => $t->id, 'number' => $t->number, 'subject' => $t->subject, 'since' => $t->last_message_at]; } }
        if ($r->nid_number && ! $r->nid_verified_at) { $attention[] = ['kind' => 'nid']; }
        if ($r->status === 'pending') { $attention[] = ['kind' => 'approval']; }
        if (self::risk($sx)) { $attention[] = ['kind' => 'high_return', 'rate' => $sx['return_rate']]; }
        return [
            'reseller' => ['id' => $r->id, 'user_id' => $r->user_id, 'full_name' => $r->full_name, 'business_name' => $r->business_name, 'phone' => $r->phone, 'email' => $r->email,
                'status' => $r->status, 'avatar_url' => $r->avatar_url, 'address' => $r->address, 'nid_number' => $r->nid_number, 'page_url' => $r->page_url,
                'admin_note' => $r->admin_note, 'created_at' => $r->created_at, 'approved_at' => $r->approved_at,
                'phone_verified' => (bool) $r->phone_verified_at, 'email_verified' => (bool) $r->email_verified_at, 'nid_verified' => (bool) $r->nid_verified_at,
                'own_courier' => (bool) $r->use_own_courier, 'store_name' => $r->store_name ?? null,
                'own_courier_code' => DB::table('reseller_couriers')->where('reseller_id', $r->id)->where('is_active', true)->value('code')],
            'plan' => $plan ? ['name' => $plan['name'], 'premium' => $plan['is_premium'], 'ends' => $plan['ends']] : ['name' => 'Free', 'premium' => false, 'ends' => null],
            'kpis' => ['month_sales' => $sx['month_sales'] ?? 0, 'prev_month_sales' => self::n($prevSales), 'month_orders' => $sx['month_orders'] ?? 0,
                'total_orders' => $sx['total_orders'] ?? 0, 'delivered_rate' => $sx['delivered_rate'] ?? null, 'return_rate' => $sx['return_rate'] ?? null,
                'wallet' => self::n($r->wallet_balance), 'pending' => self::n($r->pending_balance), 'prepaid' => self::n($r->prepaid_balance),
                'withdrawn' => self::n($r->total_withdrawn), 'last_paid_at' => $lastPaid,
                'credit_limit' => self::n($r->credit_limit ?? 0), 'credit_used' => self::n($r->credit_used ?? 0), 'credit_due_at' => $r->credit_due_at ?? null],
            'series' => array_map(fn ($d, $v) => ['day' => $d] + $v, array_keys($series), $series),
            'recent_orders' => $recent->map(fn ($o) => array_merge((array) $o, ['sale' => self::n($o->reseller_sale_amount ?? $o->total), 'profit' => self::n(\App\Services\ResellerApi\Orders::realProfit($o))]))->all(),
            'attention' => $attention,
            'notes' => $notes->all(),
            'open_tickets' => DB::table('reseller_tickets')->where('reseller_id', $r->id)->where('status', '!=', 'resolved')->count(),
        ];
    }

    public static function admin_reseller_orders(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $q = DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', false);
        $st = (string) ($a['_status'] ?? 'all');
        if ($st !== 'all') { $q->where('status', $st); }
        $counts = DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', false)->groupBy('status')->selectRaw('status, count(*) n')->pluck('n', 'status');
        $rows = $q->orderByDesc('created_at')->limit(200)->get(['id', 'order_number', 'customer_name', 'customer_phone', 'status', 'total', 'reseller_sale_amount',
            'reseller_profit', 'reseller_customer_paid', 'reseller_advance_prepaid', 'courier_source', 'created_at']);
        return ['counts' => $counts, 'orders' => $rows->map(fn ($o) => array_merge((array) $o, ['sale' => self::n($o->reseller_sale_amount ?? $o->total), 'profit' => self::n(\App\Services\ResellerApi\Orders::realProfit($o))]))->all()];
    }

    public static function admin_reseller_ledger(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $q = DB::table('reseller_wallet_transactions')->where('reseller_id', $r->id);
        $type = (string) ($a['_type'] ?? 'all');
        $groups = ['orders' => ['order_pending', 'order_credit', 'order_void', 'order_clawback', 'order_change'], 'withdrawals' => ['withdrawal_request', 'withdrawal_paid', 'withdrawal_rejected'],
            'prepaid' => ['prepaid_topup', 'prepaid_reserve', 'prepaid_refund', 'transfer_to_prepaid'], 'returns' => ['order_clawback', 'order_void'], 'adjustments' => ['adjustment'],
            'credit' => ['credit_use', 'credit_repay'], 'plan' => ['plan_payment']];
        if (isset($groups[$type])) { $q->whereIn('type', $groups[$type]); }
        foreach (['_from' => '>=', '_to' => '<'] as $k => $op) {
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($a[$k] ?? ''))) {
                $d = CarbonImmutable::parse($a[$k], 'Asia/Dhaka');
                $q->where('created_at', $op, ($k === '_to' ? $d->addDay() : $d)->utc()->format('Y-m-d H:i:s'));
            }
        }
        return ['balances' => ['wallet' => self::n($r->wallet_balance), 'pending' => self::n($r->pending_balance), 'prepaid' => self::n($r->prepaid_balance),
                'withdrawn' => self::n($r->total_withdrawn), 'withdrawal_pending' => self::n(DB::table('reseller_withdrawals')->where('reseller_id', $r->id)->where('status', 'pending')->sum('amount')),
                'credit_limit' => self::n($r->credit_limit ?? 0), 'credit_used' => self::n($r->credit_used ?? 0), 'credit_due_at' => $r->credit_due_at ?? null],
            'rows' => $q->orderByDesc('created_at')->limit(500)->get()->map(fn ($x) => array_merge((array) $x, ['amount' => self::n($x->amount), 'balance_after' => self::n($x->balance_after)]))->all()];
    }

    /** Adds to or takes from a reseller's available (wallet) or prepaid balance, with a reason. */
    public static function admin_reseller_adjust(array $a): mixed
    {
        self::requireMoney();
        $r = self::reseller($a['_id'] ?? null, true);
        $dir = $a['_direction'] ?? '';
        if (! in_array($dir, ['add', 'subtract'], true)) { self::fail('Choose add or subtract'); }
        $bucket = ($a['_bucket'] ?? 'wallet') === 'prepaid' ? 'prepaid_balance' : 'wallet_balance';
        $amt = is_numeric($a['_amount'] ?? null) ? round((float) $a['_amount'], 2) : 0;
        if ($amt <= 0 || $amt > 1_000_000) { self::fail('Enter an amount above 0'); }
        $reason = trim((string) ($a['_reason'] ?? ''));
        if (mb_strlen($reason) < 3) { self::fail('Write the reason'); }
        if ($dir === 'subtract' && (float) $r->{$bucket} < $amt) { self::fail('The balance is less than this amount'); }
        $orderId = null; $orderNo = null;
        $on = trim((string) ($a['_order_number'] ?? ''));
        if ($on !== '') {
            $o = DB::table('orders')->where('order_number', $on)->where('reseller_id', $r->id)->first(['id', 'order_number']);
            if (! $o) { self::fail("Order $on is not one of this reseller's orders"); }
            [$orderId, $orderNo] = [$o->id, $o->order_number];
        }
        $delta = $dir === 'add' ? $amt : -$amt;
        Hooks::adjustReseller($r->id, [$bucket => $delta], log: ['type' => 'adjustment', 'order_id' => $orderId, 'order_number' => $orderNo, 'note' => mb_substr($reason, 0, 480)]);
        $label = $bucket === 'prepaid_balance' ? 'prepaid' : 'wallet';
        self::log($r->id, 'balance_adjusted', ($dir === 'add' ? '+' : '−') . ResellerNotify::taka($amt) . " $label · $reason" . ($orderNo ? " · $orderNo" : ''));
        if (($a['_notify'] ?? true) !== false) {
            ResellerNotify::send($r->id, "Aziz Bazar: আপনার " . ($label === 'prepaid' ? 'প্রিপেইড ব্যালেন্সে' : 'ওয়ালেটে') . ' ' . ResellerNotify::taka($amt)
                . ($dir === 'add' ? ' যোগ' : ' কাটা') . " হয়েছে। কারণ: $reason");
        }
        $fresh = DB::table('resellers')->where('id', $r->id)->first();
        return ['wallet' => self::n($fresh->wallet_balance), 'prepaid' => self::n($fresh->prepaid_balance)];
    }

    public static function admin_reseller_withdrawals(array $a): mixed
    {
        $st = (string) ($a['_status'] ?? 'pending');
        $q = DB::table('reseller_withdrawals as w')->join('resellers as r', 'r.id', '=', 'w.reseller_id');
        if (in_array($st, ['pending', 'paid', 'rejected'], true)) { $q->where('w.status', $st); }
        if (! empty($a['_reseller_id'])) { $q->where('w.reseller_id', (string) $a['_reseller_id']); }
        $m = (string) ($a['_method'] ?? '');
        if ($m !== '') { $q->where('w.method', $m); }
        $rows = $q->orderBy($st === 'pending' ? 'w.created_at' : 'w.updated_at', $st === 'pending' ? 'asc' : 'desc')->limit(500)
            ->get(['w.*', 'r.business_name', 'r.full_name', 'r.phone', 'r.wallet_balance']);
        $ids = $rows->pluck('reseller_id')->unique()->values()->all();
        $stats = self::stats($ids);
        $accounts = DB::table('reseller_payout_accounts')->whereIn('reseller_id', $ids)->get()->groupBy('reseller_id');
        $week = now()->utc()->subDays(7)->format('Y-m-d H:i:s');
        $month = self::monthStart();
        $today = CarbonImmutable::now('Asia/Dhaka')->startOfDay()->utc()->format('Y-m-d H:i:s');
        return [
            'summary' => [
                'pending' => DB::table('reseller_withdrawals')->where('status', 'pending')->count(),
                'pending_amount' => self::n(DB::table('reseller_withdrawals')->where('status', 'pending')->sum('amount')),
                'oldest_pending_at' => DB::table('reseller_withdrawals')->where('status', 'pending')->min('created_at'),
                'paid_today' => DB::table('reseller_withdrawals')->where('status', 'paid')->where('processed_at', '>=', $today)->count(),
                'paid_today_amount' => self::n(DB::table('reseller_withdrawals')->where('status', 'paid')->where('processed_at', '>=', $today)->sum('amount')),
                'paid_month_amount' => self::n(DB::table('reseller_withdrawals')->where('status', 'paid')->where('processed_at', '>=', $month)->sum('amount')),
                'rejected_month' => DB::table('reseller_withdrawals')->where('status', 'rejected')->where('processed_at', '>=', $month)->count(),
            ],
            'rows' => $rows->map(function ($w) use ($stats, $accounts, $week) {
                $method = $w->method === 'other' ? 'bank' : $w->method;
                $acc = ($accounts[$w->reseller_id] ?? collect())->firstWhere('method', $method);
                $s = $stats[$w->reseller_id] ?? null;
                return ['id' => $w->id, 'reseller_id' => $w->reseller_id, 'business_name' => $w->business_name, 'full_name' => $w->full_name, 'phone' => $w->phone,
                    'amount' => self::n($w->amount), 'method' => $method, 'account_number' => $w->account_number, 'account_name' => $w->account_name, 'note' => $w->note,
                    'status' => $w->status, 'transaction_ref' => $w->transaction_ref, 'admin_note' => $w->admin_note, 'created_at' => $w->created_at, 'processed_at' => $w->processed_at,
                    'wallet_left' => self::n($w->wallet_balance), 'account_verified' => (bool) ($acc->verified_at ?? null),
                    'account_new' => $acc && (string) $acc->updated_at >= $week, 'delivered_rate' => $s['delivered_rate'] ?? null, 'return_rate' => $s['return_rate'] ?? null,
                    'risk' => self::risk($s)];
            })->all(),
        ];
    }

    /** Marks one or many pending withdrawals paid (money sent outside the site). */
    public static function admin_withdrawals_pay(array $a): mixed
    {
        self::requireMoney();
        $ids = array_values(array_filter((array) ($a['_ids'] ?? []), fn ($x) => is_string($x) && Str::isUuid($x)));
        if (! $ids) { self::fail('Choose at least one request'); }
        if (count($ids) > 100) { self::fail('At most 100 at a time'); }
        $ref = trim((string) ($a['_transaction_ref'] ?? ''));
        if (count($ids) === 1 && $ref === '') { self::fail('Enter the transaction ID'); }
        $done = 0;
        foreach ($ids as $id) {
            $w = DB::table('reseller_withdrawals')->where('id', $id)->first();
            if (! $w || $w->status !== 'pending') { continue; }
            ResellerRpc::process_reseller_withdrawal(['_id' => $id, '_action' => 'paid', '_transaction_ref' => $ref ?: null]);
            self::log($w->reseller_id, 'withdrawal_paid', ResellerNotify::taka($w->amount) . ($ref ? " · TrxID $ref" : ''));
            ResellerNotify::send($w->reseller_id, 'Aziz Bazar: আপনার উইথড্র ' . ResellerNotify::taka($w->amount) . ' পাঠানো হয়েছে' . ($ref ? " (TrxID $ref)" : '') . '।');
            $done++;
        }
        return ['paid' => $done];
    }

    public static function admin_withdrawal_reject(array $a): mixed
    {
        self::requireMoney();
        $w = DB::table('reseller_withdrawals')->where('id', (string) ($a['_id'] ?? ''))->first();
        if (! $w || $w->status !== 'pending') { self::fail('Request is not pending'); }
        $reason = trim((string) ($a['_reason'] ?? ''));
        if (mb_strlen($reason) < 3) { self::fail('Choose or write the reason'); }
        ResellerRpc::process_reseller_withdrawal(['_id' => $w->id, '_action' => 'rejected', '_admin_note' => $reason]);
        self::log($w->reseller_id, 'withdrawal_rejected', ResellerNotify::taka($w->amount) . " · $reason");
        ResellerNotify::send($w->reseller_id, 'Aziz Bazar: আপনার উইথড্র ' . ResellerNotify::taka($w->amount) . " বাতিল হয়েছে, টাকা ওয়ালেটে ফেরত গেছে। কারণ: $reason");
        return null;
    }

    /** Approve / suspend / reject one or many resellers. */
    public static function admin_resellers_set_status(array $a): mixed
    {
        $st = (string) ($a['_status'] ?? '');
        if (! in_array($st, ['approved', 'suspended', 'rejected', 'pending'], true)) { self::fail('Invalid status'); }
        $ids = array_values(array_filter((array) ($a['_ids'] ?? []), fn ($x) => is_string($x) && Str::isUuid($x)));
        if (! $ids) { self::fail('Choose at least one reseller'); }
        $n = 0;
        foreach (DB::table('resellers')->whereIn('id', $ids)->get(['id', 'status', 'approved_at']) as $r) {
            if ($r->status === $st) { continue; }
            Writer::update('resellers', ['id' => $r->id], ['status' => $st] + ($st === 'approved' ? ['approved_at' => $r->approved_at ?? Ctx::now()] : []));
            self::log($r->id, 'status_' . $st, trim((string) ($a['_reason'] ?? '')) ?: null);
            if ($st === 'approved') { ResellerNotify::send($r->id, 'Aziz Bazar: আপনার রিসেলার অ্যাকাউন্ট অনুমোদিত হয়েছে। এখন লগইন করে অর্ডার দিতে পারবেন।'); }
            if ($st === 'suspended') { ResellerNotify::send($r->id, 'Aziz Bazar: আপনার রিসেলার অ্যাকাউন্ট সাময়িক বন্ধ করা হয়েছে। বিস্তারিত জানতে সাপোর্টে যোগাযোগ করুন।'); }
            $n++;
        }
        return ['changed' => $n];
    }

    /** A notice on their dashboard (one per reseller) and, if asked, SMS / WhatsApp. */
    public static function admin_resellers_message(array $a): mixed
    {
        $ids = array_values(array_filter((array) ($a['_ids'] ?? []), fn ($x) => is_string($x) && Str::isUuid($x)));
        if (! $ids) { self::fail('Choose at least one reseller'); }
        $title = trim((string) ($a['_title'] ?? ''));
        $msg = trim((string) ($a['_message'] ?? ''));
        if ($title === '' || $msg === '') { self::fail('Write a title and a message'); }
        $now = Ctx::now();
        foreach ($ids as $id) {
            if (! DB::table('resellers')->where('id', $id)->exists()) { continue; }
            DB::table('reseller_notices')->insert(['id' => (string) Str::uuid(), 'title' => mb_substr($title, 0, 200), 'message' => mb_substr($msg, 0, 2000), 'priority' => 'normal',
                'is_active' => true, 'starts_at' => $now, 'ends_at' => null, 'target_reseller_id' => $id, 'created_by' => Ctx::uid(), 'created_at' => $now, 'updated_at' => $now]);
            self::log($id, 'message_sent', $title);
            if (! empty($a['_sms'])) { ResellerNotify::send($id, "Aziz Bazar: $title — $msg"); }
        }
        return ['sent' => count($ids)];
    }

    public static function admin_reseller_note(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $t = trim((string) ($a['_text'] ?? ''));
        if ($t === '') { self::fail('Write the note'); }
        self::log($r->id, 'note', mb_substr($t, 0, 2000));
        return null;
    }

    public static function admin_reseller_activity(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        return DB::table('reseller_activity')->where('reseller_id', $r->id)->orderByDesc('created_at')->limit(200)->get()->all();
    }

    /** Payout accounts, subscriptions, couriers, API keys and landing pages of one reseller. */
    public static function admin_reseller_account(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $week = now()->utc()->subDays(7)->format('Y-m-d H:i:s');
        $subs = DB::table('reseller_subscriptions as s')->join('reseller_subscription_plans as p', 'p.id', '=', 's.plan_id')->where('s.reseller_id', $r->id)
            ->orderByDesc('s.created_at')->limit(24)->get(['s.id', 's.status', 's.started_at', 's.current_period_end', 's.gateway', 's.auto_renew', 's.created_at', 's.price', 'p.name', 'p.is_premium', 's.plan_id']);
        $pages = DB::table('landing_pages')->where('owner_type', 'reseller')->where('owner_reseller_id', $r->id)->orderByDesc('updated_at')->get(['id', 'title', 'slug', 'status', 'views', 'updated_at']);
        $orders = DB::table('orders')->whereIn('landing_page_id', $pages->pluck('id'))->where('is_deleted', false)->groupBy('landing_page_id')->selectRaw('landing_page_id, count(*) n')->pluck('n', 'landing_page_id');
        return [
            'payout_accounts' => DB::table('reseller_payout_accounts')->where('reseller_id', $r->id)->orderBy('created_at')->get()
                ->map(fn ($x) => array_merge((array) $x, ['is_new' => (string) $x->updated_at >= $week]))->all(),
            'subscriptions' => $subs->map(fn ($x) => array_merge((array) $x, ['price' => self::n($x->price)]))->all(),
            'own_courier' => (bool) $r->use_own_courier,
            'couriers' => DB::table('reseller_couriers')->where('reseller_id', $r->id)->get(['id', 'code', 'is_active', 'store_id', 'created_at', 'updated_at'])->all(),
            'last_own_booking' => DB::table('orders')->where('reseller_id', $r->id)->where('courier_source', 'reseller')->whereNotNull('consignment_id')->max('updated_at'),
            'api_keys' => DB::table('reseller_api_keys')->where('reseller_id', $r->id)->orderByDesc('created_at')->get(['id', 'key_prefix', 'last_used_at', 'revoked_at', 'created_at'])->all(),
            'landing_pages' => $pages->map(fn ($p) => array_merge((array) $p, ['orders' => (int) ($orders[$p->id] ?? 0)]))->all(),
            'nid_verified' => (bool) $r->nid_verified_at,
            'prepaid' => self::n($r->prepaid_balance),
        ];
    }

    public static function admin_reseller_verify_nid(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $on = ($a['_verified'] ?? true) !== false;
        Writer::update('resellers', ['id' => $r->id], ['nid_verified_at' => $on ? Ctx::now() : null]);
        self::log($r->id, $on ? 'nid_verified' : 'nid_unverified');
        return null;
    }

    public static function admin_payout_account_edit(array $a): mixed
    {
        $acc = DB::table('reseller_payout_accounts')->where('id', (string) ($a['_id'] ?? ''))->first();
        if (! $acc) { self::fail('Account not found'); }
        $allow = ($a['_allow_edit'] ?? false) === true;
        Writer::update('reseller_payout_accounts', ['id' => $acc->id], ['allow_edit' => $allow]);
        self::log($acc->reseller_id, $allow ? 'payout_edit_allowed' : 'payout_locked', $acc->method . ' ' . $acc->account_number);
        return null;
    }

    public static function admin_reseller_own_courier(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $on = ($a['_on'] ?? false) === true;
        Writer::update('resellers', ['id' => $r->id], ['use_own_courier' => $on]);
        self::log($r->id, $on ? 'own_courier_on' : 'own_courier_off');
        return null;
    }

    public static function admin_reseller_revoke_api(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $n = DB::table('reseller_api_keys')->where('reseller_id', $r->id)->whereNull('revoked_at')->update(['revoked_at' => Ctx::now(), 'updated_at' => Ctx::now()]);
        self::log($r->id, 'api_key_revoked', $n ? null : 'no active key');
        return ['revoked' => $n];
    }

    public static function admin_reseller_landing_status(array $a): mixed
    {
        $p = DB::table('landing_pages')->where('id', (string) ($a['_page_id'] ?? ''))->where('owner_type', 'reseller')->first(['id', 'owner_reseller_id', 'title', 'status']);
        if (! $p) { self::fail('Page not found'); }
        $on = ($a['_on'] ?? false) === true;
        if ($on && $p->status !== 'published') { self::fail('Only the reseller can publish a page (it needs products); you can take it down'); }
        if (! $on && $p->status === 'published') {
            DB::table('landing_pages')->where('id', $p->id)->update(['status' => 'draft', 'updated_at' => Ctx::now()]);
            self::log($p->owner_reseller_id, 'landing_unpublished', $p->title);
        }
        return null;
    }

    /** Reseller report: top sellers this month, highest returns, payouts and reseller sales by month (last 6). */
    public static function admin_resellers_report(array $a): mixed
    {
        $list = self::admin_resellers_list(['_status' => 'approved', '_sort' => 'sales']);
        $top = array_slice(array_values(array_filter($list, fn ($r) => $r['month_orders'] > 0)), 0, 10);
        $returns = array_values(array_filter($list, fn ($r) => $r['return_rate'] !== null));
        usort($returns, fn ($x, $y) => $y['return_rate'] <=> $x['return_rate']);
        $months = [];
        $now = CarbonImmutable::now('Asia/Dhaka')->startOfMonth();
        for ($i = 5; $i >= 0; $i--) {
            $m = $now->subMonths($i);
            [$from, $to] = [$m->utc()->format('Y-m-d H:i:s'), $m->addMonth()->utc()->format('Y-m-d H:i:s')];
            $o = DB::table('orders')->whereNotNull('reseller_id')->where('is_deleted', false)->where('created_at', '>=', $from)->where('created_at', '<', $to);
            $months[] = ['month' => $m->format('Y-m'),
                'sales' => self::n((clone $o)->where('status', '!=', 'cancelled')->sum(DB::raw('coalesce(reseller_sale_amount, total)'))),
                'orders' => (clone $o)->count(),
                'delivered' => (clone $o)->where('status', 'delivered')->count(),
                'profit_paid_out' => self::n(DB::table('reseller_withdrawals')->where('status', 'paid')->where('processed_at', '>=', $from)->where('processed_at', '<', $to)->sum('amount')),
                'active' => (clone $o)->distinct()->count('reseller_id')];
        }
        return ['top' => $top, 'returns' => array_slice(array_values(array_filter($returns, fn ($r) => $r['return_rate'] > 0)), 0, 10), 'months' => $months];
    }

    /** Adds days to the reseller's current paid plan (a gift, or payment taken outside the site). */
    public static function admin_reseller_extend_plan(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $days = (int) ($a['_days'] ?? 0);
        if ($days < 1 || $days > 730) { self::fail('Days: 1 to 730'); }
        $sub = DB::table('reseller_subscriptions')->where('reseller_id', $r->id)->where('status', 'active')->whereNotNull('current_period_end')
            ->orderByDesc('current_period_end')->first();
        if (! $sub) { self::fail('No paid plan to extend. Give a plan first.'); }
        $from = max(now()->utc()->getTimestamp(), strtotime($sub->current_period_end . ' UTC'));
        $end = gmdate('Y-m-d H:i:s', $from + $days * 86400);
        DB::table('reseller_subscriptions')->where('id', $sub->id)->update(['current_period_end' => $end, 'renewal_notified_at' => null, 'updated_at' => Ctx::now()]);
        self::log($r->id, 'plan_extended', "+$days days → $end");
        return ['current_period_end' => $end];
    }

    /** Signs the reseller out of every device (all their tokens). */
    public static function admin_reseller_logout_all(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $n = DB::table('personal_access_tokens')->where('tokenable_id', $r->user_id)->delete();
        self::log($r->id, 'logged_out_everywhere', "$n session(s)");
        return ['sessions' => $n];
    }

    /** Credit line for one reseller (0 = no credit). Used credit can't be set below what is already used. */
    public static function admin_reseller_set_credit(array $a): mixed
    {
        self::requireMoney();
        $r = self::reseller($a['_id'] ?? null, true);
        $limit = round((float) ($a['_limit'] ?? 0), 2);
        if ($limit < 0 || $limit > 10000000) { self::fail('Enter a valid credit limit'); }
        DB::table('resellers')->where('id', $r->id)->update(['credit_limit' => $limit]);
        self::log($r->id, 'credit_limit', 'Credit limit ৳' . number_format((float) $r->credit_limit, 0) . ' → ৳' . number_format($limit, 0));
        if (! empty($a['_notify'])) {
            ResellerNotify::send($r->id, $limit > 0 ? 'Aziz Bazar: আপনার ক্রেডিট লিমিট এখন ' . ResellerNotify::taka($limit) . '। প্রিপেইড কম পড়লে এটা দিয়ে অর্ডার করা যাবে।' : 'Aziz Bazar: আপনার ক্রেডিট সুবিধা বন্ধ করা হয়েছে।');
        }
        return ['credit_limit' => $limit, 'credit_used' => self::n($r->credit_used)];
    }

    private const SETTING_FIELDS = ['credit_repay_days', 'plan_grace_days', 'withdraw_processing_text', 'rules_extra', 'rules_change_note', 'suspension_profit_text'];

    public static function admin_reseller_settings_get(array $a): mixed
    {
        $s = DB::table('reseller_settings')->first();
        $out = ['rules_version' => (int) ($s->rules_version ?? 1), 'rules_updated_at' => $s->rules_updated_at ?? null,
            'accepted_count' => DB::table('resellers')->where('status', 'approved')->where('rules_accepted_version', '>=', (int) ($s->rules_version ?? 1))->count(),
            'approved_count' => DB::table('resellers')->where('status', 'approved')->count()];
        foreach (self::SETTING_FIELDS as $f) { $out[$f] = $s->{$f} ?? null; }
        return $out;
    }

    /** Saves the reseller money / rules settings. _publish = true bumps the rules version so every reseller accepts again. */
    public static function admin_reseller_settings_save(array $a): mixed
    {
        $acc = Ctx::access();
        if (! $acc->isTeamAdmin()) { self::fail('Only an admin can change reseller rules and settings'); }
        $s = DB::table('reseller_settings')->first();
        $upd = [];
        if (array_key_exists('_credit_repay_days', $a)) { $upd['credit_repay_days'] = max(1, min(365, (int) $a['_credit_repay_days'])); }
        if (array_key_exists('_plan_grace_days', $a)) { $upd['plan_grace_days'] = max(0, min(60, (int) $a['_plan_grace_days'])); }
        foreach (['withdraw_processing_text' => 200, 'suspension_profit_text' => 500, 'rules_extra' => 8000, 'rules_change_note' => 2000] as $f => $max) {
            if (array_key_exists("_$f", $a)) { $v = trim((string) ($a["_$f"] ?? '')); $upd[$f] = $v === '' ? null : mb_substr($v, 0, $max); }
        }
        if (! empty($a['_publish'])) {
            $upd['rules_version'] = (int) ($s->rules_version ?? 1) + 1;
            $upd['rules_updated_at'] = now()->format('Y-m-d H:i:s.u');
        }
        if ($upd) {
            if ($s) { DB::table('reseller_settings')->where('id', $s->id)->update($upd + ['updated_at' => now()]); }
            else { DB::table('reseller_settings')->insert($upd + ['id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]); }
        }
        return self::admin_reseller_settings_get([]);
    }

    // ---- API & integrations (admin view of a reseller's website connections) ----

    public static function admin_reseller_api(array $a): mixed
    {
        $r = self::reseller($a['_id'] ?? null);
        $st = ResellerSelfRpc::apiState($r->id, false);
        $st['recent_api_orders'] = DB::table('orders')->where('reseller_id', $r->id)->whereNotNull('reseller_external_id')->orderByDesc('created_at')->limit(10)
            ->get(['id', 'order_number', 'reseller_external_id', 'source_site', 'external_number', 'reseller_customer_paid', 'status', 'total', 'created_at'])->map(fn ($o) => (array) $o)->all();
        return $st;
    }

    /** Revoke one of the reseller's API keys (e.g. a leaked key or abuse). */
    public static function admin_reseller_api_revoke(array $a): mixed
    {
        $a2 = Ctx::access();
        if (! $a2->isTeamAdmin()) { self::fail('Only an admin can revoke reseller API keys'); }
        $r = self::reseller($a['_id'] ?? null);
        $n = DB::table('reseller_api_keys')->where('reseller_id', $r->id)->where('id', (string) ($a['_key_id'] ?? ''))->whereNull('revoked_at')->update(['revoked_at' => now(), 'updated_at' => now()]);
        if (! $n) { self::fail('Key not found'); }
        return ['ok' => true];
    }
}
