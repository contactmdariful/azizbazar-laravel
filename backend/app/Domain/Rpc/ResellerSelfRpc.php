<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Domain\Hooks;
use App\Functions\ManageSubscriptions;
use App\Services\Courier\CourierTracking as T;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * The reseller's own dashboard: home summary, balances / credit / transactions, move profit to
 * prepaid, low balance alert, plan payment from balance, payment history, courier test and the
 * rules they accept. Every call acts only on the signed-in reseller's own row.
 */
final class ResellerSelfRpc
{
    private const DEFAULT_WITHDRAW_TEXT = '30 minutes to 24 hours';

    private static function fail(string $m): never
    {
        throw new DomainException($m);
    }

    private static function me(bool $lock = false): object
    {
        $uid = Ctx::uid();
        $q = DB::table('resellers')->where('user_id', $uid ?? '-');
        $r = $uid ? ($lock ? $q->lockForUpdate()->first() : $q->first()) : null;
        if (! $r) { self::fail('Reseller account not found'); }
        if ($r->status !== 'approved') { self::fail('Your reseller account is not active'); }
        return $r;
    }

    private static function n(mixed $v): int|float
    {
        return ResellerAdminRpc::n($v);
    }

    public static function settings(): object
    {
        return DB::table('reseller_settings')->first() ?? (object) [];
    }

    /** Delivery charge per zone (same source as order creation). */
    public static function shippingRates(): array
    {
        $raw = DB::table('site_settings')->where('key', 'shipping_rates')->value('value');
        $rates = is_string($raw) ? (json_decode($raw, true) ?: []) : ($raw ?: []);
        return ['inside_dhaka' => (float) ($rates['inside_dhaka'] ?? 60), 'outside_dhaka' => (float) ($rates['outside_dhaka'] ?? 120)];
    }

    private static function money(object $r): array
    {
        $s = self::settings();
        $rates = self::shippingRates();
        $packaging = (float) ($s->packaging_cost ?? 0);
        $avg = DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', false)->orderByDesc('created_at')->limit(20)
            ->get(['reseller_delivery_prepaid', 'reseller_product_prepaid'])->map(fn ($o) => (float) $o->reseller_delivery_prepaid + (float) $o->reseller_product_prepaid)->filter(fn ($v) => $v > 0);
        $perOrder = $avg->count() ? $avg->avg() : $rates['inside_dhaka'] + $packaging;
        $used = (float) $r->credit_used;
        return [
            'prepaid' => self::n($r->prepaid_balance), 'pending' => self::n($r->pending_balance), 'wallet' => self::n($r->wallet_balance), 'withdrawn' => self::n($r->total_withdrawn),
            'credit_limit' => self::n($r->credit_limit), 'credit_used' => self::n($used), 'credit_available' => self::n(max(0, (float) $r->credit_limit - $used)),
            'credit_due_at' => $r->credit_due_at, 'credit_overdue' => $used > 0 && $r->credit_due_at && strtotime($r->credit_due_at) < time(),
            'per_order' => self::n($perOrder), 'orders_covered' => $perOrder > 0 ? (int) floor((float) $r->prepaid_balance / $perOrder) : 0,
            'low_balance_alert' => $r->low_balance_alert === null ? null : self::n($r->low_balance_alert),
            'min_withdraw' => self::n($s->min_withdraw_amount ?? 0), 'packaging' => self::n($packaging),
            'delivery_inside' => self::n($rates['inside_dhaka']), 'delivery_outside' => self::n($rates['outside_dhaka']),
            'withdraw_processing' => trim((string) ($s->withdraw_processing_text ?? '')) ?: self::DEFAULT_WITHDRAW_TEXT,
            'credit_repay_days' => (int) ($s->credit_repay_days ?? 15),
            'pending_withdrawal' => DB::table('reseller_withdrawals')->where('reseller_id', $r->id)->where('status', 'pending')->value('amount'),
            'own_courier' => (bool) $r->use_own_courier,
        ];
    }

    public static function reseller_money_summary(array $a): mixed
    {
        return self::money(self::me());
    }

    private const TX_GROUPS = [
        'orders' => ['order_pending', 'order_credit', 'order_void', 'order_clawback', 'order_change', 'prepaid_reserve', 'prepaid_refund'],
        'topup' => ['prepaid_topup'], 'withdraw' => ['withdrawal_request', 'withdrawal_paid', 'withdrawal_rejected'],
        'credit' => ['credit_use', 'credit_repay'], 'plan' => ['plan_payment'], 'transfer' => ['transfer_to_prepaid'], 'adjustment' => ['adjustment'],
    ];

    public static function reseller_transactions(array $a): mixed
    {
        $r = self::me();
        $q = DB::table('reseller_wallet_transactions')->where('reseller_id', $r->id);
        $g = (string) ($a['_type'] ?? 'all');
        if (isset(self::TX_GROUPS[$g])) { $q->whereIn('type', self::TX_GROUPS[$g]); }
        // A credit repayment writes two rows (money leaving the balance + credit going down); the credit filter shows the credit side only.
        if ($g === 'credit') { $q->where('bucket', 'credit'); }
        if (! empty($a['_from'])) { $q->where('created_at', '>=', CarbonImmutable::parse($a['_from'], 'Asia/Dhaka')->startOfDay()->utc()->format('Y-m-d H:i:s')); }
        if (! empty($a['_to'])) { $q->where('created_at', '<=', CarbonImmutable::parse($a['_to'], 'Asia/Dhaka')->endOfDay()->utc()->format('Y-m-d H:i:s')); }
        return $q->orderByDesc('created_at')->limit(min(500, max(1, (int) ($a['_limit'] ?? 300))))
            ->get(['id', 'bucket', 'type', 'amount', 'balance_after', 'order_number', 'note', 'created_at'])
            ->map(fn ($t) => array_merge((array) $t, ['amount' => self::n($t->amount), 'balance_after' => self::n($t->balance_after)]))->all();
    }

    public static function reseller_move_to_prepaid(array $a): mixed
    {
        $r = self::me(true);
        $amt = round((float) ($a['_amount'] ?? 0), 2);
        if ($amt <= 0) { self::fail('Enter an amount'); }
        if ($amt > (float) $r->wallet_balance + 0.000001) { self::fail('Amount is more than your withdrawable profit'); }
        Hooks::adjustReseller($r->id, ['wallet_balance' => -$amt], log: ['type' => 'transfer_to_prepaid', 'note' => 'Moved to prepaid', 'no_repay' => true]);
        Hooks::adjustReseller($r->id, ['prepaid_balance' => $amt], log: ['type' => 'transfer_to_prepaid', 'note' => 'Moved from profit']);
        return self::money(DB::table('resellers')->where('id', $r->id)->first());
    }

    public static function reseller_set_low_alert(array $a): mixed
    {
        $r = self::me();
        $v = $a['_amount'] ?? null;
        $v = ($v === null || $v === '') ? null : round((float) $v, 2);
        if ($v !== null && ($v < 0 || $v > 1000000)) { self::fail('Enter a valid amount'); }
        DB::table('resellers')->where('id', $r->id)->update(['low_balance_alert' => $v]);
        return ['low_balance_alert' => $v];
    }

    public static function reseller_home(array $a): mixed
    {
        $r = self::me();
        $sx = ResellerAdminRpc::stats([$r->id])[$r->id] ?? null;
        $month = ResellerAdminRpc::monthStart();
        $prevStart = CarbonImmutable::now('Asia/Dhaka')->startOfMonth()->subMonth()->utc()->format('Y-m-d H:i:s');
        $base = fn () => DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', false);
        $sum = fn ($from, $to, $col) => (float) $base()->whereNotIn('status', ['cancelled'])->where('created_at', '>=', $from)->when($to, fn ($q) => $q->where('created_at', '<', $to))->sum(DB::raw($col));
        $saleCol = 'coalesce(reseller_sale_amount, total)';
        $monthOrders = $base()->where('created_at', '>=', $month)->get(['status']);
        $fin = $monthOrders->whereIn('status', ['delivered', 'returned'])->count();
        $from = CarbonImmutable::now('Asia/Dhaka')->startOfDay()->subDays(13);
        $series = [];
        for ($i = 0; $i < 14; $i++) { $series[$from->addDays($i)->format('Y-m-d')] = 0.0; }
        foreach ($base()->where('status', '!=', 'cancelled')->where('created_at', '>=', $from->utc()->format('Y-m-d H:i:s'))->get(['created_at', 'reseller_sale_amount', 'total']) as $o) {
            $d = CarbonImmutable::parse($o->created_at, 'UTC')->setTimezone('Asia/Dhaka')->format('Y-m-d');
            if (isset($series[$d])) { $series[$d] += (float) ($o->reseller_sale_amount ?? $o->total); }
        }
        $returnedMonth = $base()->where('status', 'returned')->where('updated_at', '>=', $month)->count();
        $reversed = abs((float) DB::table('reseller_wallet_transactions')->where('reseller_id', $r->id)->whereIn('type', ['order_clawback', 'order_void'])
            ->where('amount', '<', 0)->where('created_at', '>=', $month)->sum('amount'));
        $sub = ManageSubscriptions::current($r->id);
        $plan = $sub ? DB::table('reseller_subscription_plans')->where('id', $sub->plan_id)->first() : null;
        $ends = $sub->current_period_end ?? null;
        $reply = DB::table('reseller_tickets')->where('reseller_id', $r->id)->where('status', 'waiting')->orderByDesc('last_message_at')->first(['id', 'number', 'subject']);
        $s = self::settings();
        $recent = $base()->orderByDesc('created_at')->limit(5)->get(['order_number', 'customer_name', 'status', 'total', 'reseller_sale_amount', 'reseller_profit', 'reseller_delivery_prepaid', 'reseller_product_prepaid', 'created_at']);
        return [
            'name' => $r->full_name, 'business_name' => $r->business_name,
            'money' => self::money($r),
            'month' => ['sales' => self::n($sum($month, null, $saleCol)), 'prev_sales' => self::n($sum($prevStart, $month, $saleCol)),
                'profit' => self::n($sum($month, null, 'case when status = \'returned\' then 0 else coalesce(reseller_profit, 0) end')),
                'prev_profit' => self::n($sum($prevStart, $month, 'case when status = \'returned\' then 0 else coalesce(reseller_profit, 0) end')),
                'orders' => $monthOrders->count(), 'delivered' => $monthOrders->where('status', 'delivered')->count(), 'finished' => $fin],
            'return_rate_90' => $sx['return_rate'] ?? null, 'finished_90' => $sx['finished_90'] ?? 0,
            'series' => array_map(fn ($d, $v) => ['day' => $d, 'sales' => self::n($v)], array_keys($series), $series),
            'returned_month' => $returnedMonth, 'profit_reversed_month' => self::n($reversed),
            'plan' => ['name' => $plan->name ?? 'Free', 'premium' => (bool) ($plan->is_premium ?? false), 'ends' => $ends, 'auto_renew' => (bool) ($sub->auto_renew ?? false),
                'price' => $sub ? self::n($sub->price ?? $plan->price ?? 0) : 0,
                'days_left' => $ends ? (int) ceil((strtotime($ends) - time()) / 86400) : null, 'premium_active' => ManageSubscriptions::isPremiumActive($r->id)],
            'support_reply' => $reply,
            'rules_need_accept' => (int) ($r->rules_accepted_version ?? 0) < (int) ($s->rules_version ?? 1),
            'phone_verified' => (bool) $r->phone_verified_at, 'email_verified' => (bool) $r->email_verified_at,
            'recent_orders' => $recent->map(fn ($o) => ['order_number' => $o->order_number, 'customer_name' => $o->customer_name, 'status' => $o->status,
                'sale' => self::n($o->reseller_sale_amount ?? $o->total), 'profit' => self::n($o->reseller_profit), 'reserved' => self::n((float) $o->reseller_delivery_prepaid + (float) $o->reseller_product_prepaid),
                'created_at' => $o->created_at])->all(),
        ];
    }

    // ---- Plans ----

    public static function reseller_plan_pay_from_balance(array $a): mixed
    {
        $r = self::me(true);
        $plan = DB::table('reseller_subscription_plans')->where('id', $a['_plan_id'] ?? null)->first();
        if (! $plan || ! $plan->is_active) { self::fail('Plan not found'); }
        if (! $plan->is_premium || (float) $plan->price <= 0) { self::fail('This plan has no charge'); }
        $res = ManageSubscriptions::payFromBalance($r, $plan, (bool) ($a['_auto_renew'] ?? true));
        if (! $res['ok']) { self::fail($res['error']); }
        return $res;
    }

    public static function reseller_plan_history(array $a): mixed
    {
        $r = self::me();
        return DB::table('reseller_subscriptions as s')->join('reseller_subscription_plans as p', 'p.id', '=', 's.plan_id')
            ->where('s.reseller_id', $r->id)->whereIn('s.status', ['active', 'expired'])->where('p.is_premium', true)
            ->orderByDesc('s.created_at')->limit(50)
            ->get(['s.id', 'p.name', 's.price', 's.gateway', 's.invoice_id', 's.status', 's.started_at', 's.current_period_end', 's.created_at'])
            ->map(fn ($x) => array_merge((array) $x, ['price' => self::n($x->price)]))->all();
    }

    // ---- Courier ----

    public static function reseller_courier_test(array $a): mixed
    {
        $r = self::me();
        $code = strtolower((string) ($a['_code'] ?? ''));
        $c = DB::table('reseller_couriers')->where('reseller_id', $r->id)->where('code', $code)->first();
        if (! $c) { self::fail('Connect this courier first'); }
        try {
            if ($code === 'steadfast') {
                $res = Http::withHeaders(['Api-Key' => $c->api_key, 'Secret-Key' => (string) $c->api_secret])->acceptJson()->timeout(20)->get(T::STEADFAST . '/get_balance');
                if (! $res->successful() || $res->json('status') === 401) { return ['ok' => false, 'message' => 'Steadfast did not accept these keys (HTTP ' . $res->status() . ')']; }
                return ['ok' => true, 'message' => 'Connected', 'balance' => $res->json('current_balance')];
            }
            if ($code === 'pathao') {
                T::pathaoToken($c->api_key, (string) $c->api_secret);
                return ['ok' => true, 'message' => 'Connected'];
            }
            if ($code === 'redx') {
                $res = Http::withHeaders(['API-ACCESS-TOKEN' => 'Bearer ' . $c->api_key])->acceptJson()->timeout(20)->get(T::REDX . '/areas');
                if (! $res->successful()) { return ['ok' => false, 'message' => 'RedX did not accept this token (HTTP ' . $res->status() . ')']; }
                return ['ok' => true, 'message' => 'Connected'];
            }
        } catch (\Throwable $e) {
            return ['ok' => false, 'message' => 'Could not connect to ' . ucfirst($code) . '. Check the keys and try again.'];
        }
        self::fail('Unsupported courier');
    }

    public static function reseller_set_default_courier(array $a): mixed
    {
        $r = self::me();
        $code = strtolower((string) ($a['_code'] ?? ''));
        if (! DB::table('reseller_couriers')->where('reseller_id', $r->id)->where('code', $code)->where('is_active', true)->exists()) { self::fail('Connect this courier first'); }
        DB::table('resellers')->where('id', $r->id)->update(['default_courier_code' => $code]);
        return ['default_courier_code' => $code];
    }

    public static function reseller_courier_status(array $a): mixed
    {
        $r = self::me();
        $last = DB::table('orders')->where('reseller_id', $r->id)->where('courier_source', 'reseller')->whereNotNull('consignment_id')->orderByDesc('updated_at')->first(['order_number', 'consignment_id', 'updated_at']);
        return ['use_own_courier' => (bool) $r->use_own_courier, 'premium' => ManageSubscriptions::isPremiumActive($r->id), 'default_courier_code' => $r->default_courier_code,
            'couriers' => DB::table('reseller_couriers')->where('reseller_id', $r->id)->orderBy('code')->get(['code', 'store_id', 'is_active', 'updated_at'])->all(),
            'last_booking' => $last, 'money' => self::money($r)];
    }

    // ---- Rules ----

    public static function reseller_rules(array $a): mixed
    {
        $r = self::me();
        $s = self::settings();
        return ['version' => (int) ($s->rules_version ?? 1), 'updated_at' => $s->rules_updated_at ?? null, 'accepted_version' => $r->rules_accepted_version, 'accepted_at' => $r->rules_accepted_at,
            'extra' => $s->rules_extra ?? null, 'change_note' => $s->rules_change_note ?? null, 'suspension_profit_text' => $s->suspension_profit_text ?? null,
            'grace_days' => (int) ($s->plan_grace_days ?? 3), 'money' => self::money($r)];
    }

    public static function reseller_rules_accept(array $a): mixed
    {
        $r = self::me();
        $v = (int) (self::settings()->rules_version ?? 1);
        if ((int) ($a['_version'] ?? 0) !== $v) { self::fail('The rules were just updated. Please read the new version.'); }
        DB::table('resellers')->where('id', $r->id)->update(['rules_accepted_version' => $v, 'rules_accepted_at' => now()->format('Y-m-d H:i:s.u')]);
        ResellerAdminRpc::log($r->id, 'rules_accepted', "Version $v");
        return ['accepted_version' => $v];
    }
}
