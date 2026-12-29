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
        $recent = $base()->orderByDesc('created_at')->limit(5)->get(['order_number', 'customer_name', 'status', 'total', 'reseller_sale_amount', 'reseller_profit', 'reseller_delivery_prepaid', 'reseller_product_prepaid', 'reseller_customer_paid', 'reseller_advance_prepaid', 'courier_source', 'created_at']);
        return [
            'name' => $r->full_name, 'business_name' => $r->business_name,
            'money' => self::money($r),
            'month' => ['sales' => self::n($sum($month, null, $saleCol)), 'prev_sales' => self::n($sum($prevStart, $month, $saleCol)),
                'profit' => self::n($sum($month, null, 'case when status = \'returned\' then 0 else ' . \App\Services\ResellerApi\Orders::PROFIT_SQL . ' end')),
                'prev_profit' => self::n($sum($prevStart, $month, 'case when status = \'returned\' then 0 else ' . \App\Services\ResellerApi\Orders::PROFIT_SQL . ' end')),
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
                'sale' => self::n($o->reseller_sale_amount ?? $o->total), 'profit' => self::n(\App\Services\ResellerApi\Orders::realProfit($o)), 'reserved' => self::n((float) $o->reseller_delivery_prepaid + (float) $o->reseller_product_prepaid + (float) $o->reseller_advance_prepaid),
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

    // ---- Orders (same lifecycle buckets as the admin orders page) ----

    public const ORDER_BUCKETS = ['all', 'pending_confirmation', 'on_hold', 'ready_to_ship', 'pickup_pending', 'in_transit', 'delivery_pending', 'delivered', 'return_in_transit', 'returned', 'cancelled'];

    public static function orderBucket(array $o, string $b): bool
    {
        return match ($b) {
            'returned' => in_array($o['return_status'] ?? 'none', ['returned_to_merchant', 'inspection_pending', 'inspected', 'damaged', 'missing_item', 'disputed', 'restocked', 'closed'], true)
                || ($o['status'] === 'returned' && ! in_array($o['return_status'] ?? 'none', ['expected', 'in_transit'], true)),
            'cancelled' => $o['status'] === 'cancelled' && ($o['return_status'] ?? 'none') === 'none',
            default => OrderRpc::order_in_bucket($o, $b),
        };
    }

    /** One line for "what happens next", from the order's lifecycle position. */
    public static function nextStep(array $o): array
    {
        foreach ([['returned', 'Returned to Aziz Bazar', 'red'], ['return_in_transit', 'Coming back from the customer', 'red'], ['cancelled', 'Cancelled', 'gray'],
            ['delivered', 'Delivered', 'green'], ['delivery_pending', 'Courier could not deliver yet — will try again', 'amber'], ['in_transit', 'With the courier — on the way', 'violet'],
            ['pickup_pending', 'Packed — waiting for courier pickup', 'blue'], ['ready_to_ship', 'Confirmed — being packed', 'blue'], ['on_hold', 'On hold', 'rose'],
            ['pending_confirmation', 'Aziz Bazar will call to confirm', 'orange']] as [$b, $text, $tone]) {
            if (self::orderBucket($o, $b)) {
                if (! empty($o['courier_self_booked'])) {
                    $text = ['pending_confirmation' => 'Aziz Bazar will confirm and pack it', 'pickup_pending' => 'Packed — waiting to be handed to your courier',
                        'in_transit' => 'Handed to your courier', 'returned' => 'Returned to you by your courier'][$b] ?? $text;
                }
                return ['bucket' => $b, 'text' => $text, 'tone' => $tone];
            }
        }
        return match ($o['status']) {
            'confirmed', 'packaging' => ['bucket' => 'all', 'text' => 'Confirmed — being prepared', 'tone' => 'blue'],
            'shipped' => ['bucket' => 'all', 'text' => 'Handed to the courier', 'tone' => 'violet'],
            default => ['bucket' => 'all', 'text' => ucfirst((string) $o['status']), 'tone' => 'gray'],
        };
    }

    private static function phoneKey(?string $p): string
    {
        $d = preg_replace('/\D/', '', (string) $p);
        return strlen($d) >= 10 ? substr($d, -10) : $d;
    }

    public static function reseller_orders(array $a): mixed
    {
        $r = self::me();
        $base = DB::table('orders')->where('reseller_id', $r->id)->where('is_deleted', 0)->where('status', '<>', 'abandoned');
        if (! empty($a['_from'])) { $base->where('created_at', '>=', CarbonImmutable::parse($a['_from'], 'Asia/Dhaka')->startOfDay()->utc()->format('Y-m-d H:i:s')); }
        if (! empty($a['_to'])) { $base->where('created_at', '<=', CarbonImmutable::parse($a['_to'], 'Asia/Dhaka')->endOfDay()->utc()->format('Y-m-d H:i:s')); }
        if (! empty($a['_zone'])) { $base->where('shipping_zone', $a['_zone']); }
        // Where the order came from: website (API, Shopify, CSV), panel, landing page
        $src = (string) ($a['_source'] ?? '');
        if ($src === 'website') { $base->whereIn('order_source', ['api', 'shopify', 'csv']); }
        elseif (in_array($src, ['panel', 'landing'], true)) { $base->where('order_source', $src); }
        $q = trim((string) ($a['_search'] ?? ''));
        if ($q !== '') {
            $like = '%' . str_replace(['%', '_'], ['\%', '\_'], $q) . '%';
            $base->where(fn ($w) => $w->where('order_number', 'like', $like)->orWhere('customer_name', 'like', $like)->orWhere('customer_phone', 'like', '%' . preg_replace('/\D/', '', $q) . '%')
                ->orWhere('tracking_code', 'like', $like)->orWhere('consignment_id', 'like', $like)
                ->orWhere('external_number', 'like', $like)->orWhere('reseller_external_id', 'like', $like)->orWhere('source_site', 'like', $like));
        }
        $all = $base->orderByDesc('created_at')->limit(2000)->get()->map(fn ($o) => (array) $o)->all();
        $counts = array_fill_keys(self::ORDER_BUCKETS, 0);
        foreach ($all as $o) { foreach (self::ORDER_BUCKETS as $b) { if (self::orderBucket($o, $b)) { $counts[$b]++; } } }
        $bucket = in_array($a['_status'] ?? 'all', self::ORDER_BUCKETS, true) ? ($a['_status'] ?? 'all') : 'all';
        $list = array_values(array_filter($all, fn ($o) => self::orderBucket($o, $bucket)));
        if (($a['_notes'] ?? '') !== '') {
            $withNotes = DB::table('order_courier_notes')->whereIn('order_id', array_column($list, 'id'))
                ->when(($a['_notes'] ?? '') === 'mine', fn ($x) => $x->whereIn('source', ['reseller', 'reseller_rider']), fn ($x) => $x->where('visible_to_reseller', 1)->whereNotIn('source', ['reseller', 'reseller_rider']))
                ->pluck('order_id')->unique()->all();
            $list = array_values(array_filter($list, fn ($o) => in_array($o['id'], $withNotes, true)));
        }
        $size = 25; $page = max(1, (int) ($a['_page'] ?? 1)); $total = count($list);
        $rows = array_slice($list, ($page - 1) * $size, $size);
        $ids = array_column($rows, 'id');
        $items = DB::table('order_items')->whereIn('order_id', $ids)->get(['order_id', 'product_id', 'product_name', 'quantity', 'size', 'color'])->groupBy('order_id');
        $pids = DB::table('order_items')->whereIn('order_id', $ids)->pluck('product_id')->filter()->unique()->all();
        $imgs = DB::table('product_images')->whereIn('product_id', $pids)->orderBy('sort_order')->get(['product_id', 'image_url'])->groupBy('product_id')->map(fn ($g) => $g->first()->image_url);
        $notes = DB::table('order_courier_notes')->whereIn('order_id', $ids)->orderBy('created_at')->get()->groupBy('order_id');
        $couriers = DB::table('couriers')->pluck('name', 'id');
        $rcouriers = DB::table('reseller_couriers')->where('reseller_id', $r->id)->pluck('code', 'id');
        // Customer history across the shop (delivered / returned / cancelled), like the fraud checker.
        $keys = array_unique(array_filter(array_map(fn ($o) => self::phoneKey($o['customer_phone']), $rows)));
        $hist = [];
        if ($keys) {
            $h = DB::table('orders')->where('is_deleted', 0)->where(fn ($w) => array_map(fn ($k) => $w->orWhere('customer_phone', 'like', "%$k"), $keys))->get(['id', 'customer_phone', 'status', 'return_status']);
            foreach ($h as $x) {
                $k = self::phoneKey($x->customer_phone);
                $hist[$k] ??= ['delivered' => 0, 'returned' => 0, 'total' => 0, 'ids' => []];
                $hist[$k]['total']++; $hist[$k]['ids'][] = $x->id;
                if ($x->status === 'delivered') { $hist[$k]['delivered']++; }
                if ($x->status === 'returned' || ! in_array($x->return_status ?? 'none', ['none', null], true)) { $hist[$k]['returned']++; }
            }
        }
        $out = [];
        foreach ($rows as $o) {
            $k = self::phoneKey($o['customer_phone']);
            $hh = $hist[$k] ?? ['delivered' => 0, 'returned' => 0, 'total' => 0, 'ids' => []];
            $prev = ['delivered' => $hh['delivered'] - ($o['status'] === 'delivered' ? 1 : 0), 'returned' => $hh['returned'] - (($o['status'] === 'returned' || ($o['return_status'] ?? 'none') !== 'none') ? 1 : 0), 'orders' => $hh['total'] - 1];
            $on = $notes[$o['id']] ?? collect();
            $rider = $on->filter(fn ($n) => ! empty($n->provider_event_id))->last();
            $its = ($items[$o['id']] ?? collect())->map(fn ($i) => ['name' => $i->product_name, 'qty' => (int) $i->quantity, 'size' => $i->size, 'color' => $i->color, 'image' => $imgs[$i->product_id] ?? null])->values()->all();
            $sale = (float) ($o['reseller_sale_amount'] ?? $o['subtotal']);
            $paid = (float) ($o['reseller_customer_paid'] ?? 0);
            $profitPaid = (float) ($o['reseller_profit'] ?? 0);
            $own = ($o['courier_source'] ?? '') === 'reseller';
            $out[] = [
                'id' => $o['id'], 'order_number' => $o['order_number'], 'created_at' => $o['created_at'], 'status' => $o['status'],
                'customer_name' => $o['customer_name'], 'customer_phone' => $o['customer_phone'], 'customer_address' => $o['customer_address'], 'zone' => $o['shipping_zone'],
                'history' => $prev, 'items' => $its,
                'source' => ['type' => $o['order_source'] ?? null, 'site' => $o['source_site'] ?? null, 'number' => $o['external_number'] ?? null, 'external_id' => $o['reseller_external_id'] ?? null],
                'money' => ['customer_pays' => self::n($o['total']), 'items' => self::n($sale), 'delivery' => self::n($o['shipping_cost']), 'cost' => self::n($o['reseller_base_amount'] ?? 0),
                    'packaging' => self::n($o['reseller_packaging_cost'] ?? 0),
                    'profit' => self::n($paid > 0 && ! $own ? $profitPaid + $paid - (float) ($o['reseller_advance_prepaid'] ?? 0) : $profitPaid),
                    'profit_on_delivery' => self::n($profitPaid), 'customer_paid' => self::n($paid), 'courier_collects' => self::n(\App\Functions\Courier::collectAmount($o)),
                    'profit_state' => $o['reseller_profit_state'] ?? null,
                    'held' => self::n((float) ($o['reseller_delivery_prepaid'] ?? 0) + (float) ($o['reseller_product_prepaid'] ?? 0) + (float) ($o['reseller_advance_prepaid'] ?? 0))],
                'next' => self::nextStep($o),
                'courier' => ['self_booked' => ! empty($o['courier_self_booked']), 'name' => ! empty($o['courier_self_booked']) ? ucfirst((string) $o['external_courier']) . ' (booked by you)' : ($o['courier_source'] === 'reseller' ? ucfirst((string) ($rcouriers[$o['reseller_courier_id'] ?? ''] ?? 'Own courier')) . ' (your account)' : ($couriers[$o['courier_id'] ?? ''] ?? null)),
                    'consignment_id' => $o['consignment_id'], 'tracking_code' => $o['tracking_code'], 'status' => $o['courier_status'] ?? null,
                    'updated_at' => $o['courier_status_at'] ?? $o['courier_last_sync_at'] ?? null, 'rider_note' => $rider->note ?? null],
                'return_reason' => DB::table('order_returns')->where('order_id', $o['id'])->value('reason'),
                'notes' => $on->filter(fn ($n) => in_array($n->source, ['reseller', 'reseller_rider'], true) || (int) ($n->visible_to_reseller ?? 0) === 1)
                    ->map(fn ($n) => ['id' => $n->id, 'mine' => in_array($n->source, ['reseller', 'reseller_rider'], true), 'for_rider' => $n->source === 'reseller_rider',
                        'text' => $n->note, 'created_at' => $n->created_at])->values()->all(),
                'can_rider_note' => empty($o['consignment_id']) && in_array($o['status'], ['pending', 'confirmed'], true),
            ];
        }
        return ['counts' => $counts, 'rows' => $out, 'total' => $total, 'page' => $page, 'page_size' => $size];
    }

    /** A note on one of the reseller's orders: for the Aziz Bazar team (opens a follow-up for staff) or for the delivery rider. */
    public static function reseller_order_note_add(array $a): mixed
    {
        $r = self::me();
        $o = DB::table('orders')->where('id', $a['_order_id'] ?? '')->where('reseller_id', $r->id)->where('is_deleted', 0)->lockForUpdate()->first();
        if (! $o) { self::fail('Order not found'); }
        $note = trim((string) ($a['_note'] ?? ''));
        if ($note === '' || mb_strlen($note) > 1000) { self::fail('Write a note (up to 1000 characters)'); }
        $rider = ($a['_for'] ?? 'team') === 'rider';
        // Before the parcel is booked, a rider note goes into the order note the courier receives with the parcel.
        $toCourier = $rider && empty($o->consignment_id) && in_array($o->status, ['pending', 'confirmed'], true);
        if ($toCourier) {
            DB::table('orders')->where('id', $o->id)->update(['notes' => mb_substr(trim(($o->notes ? $o->notes . "\n" : '') . 'Reseller: ' . $note), 0, 2000), 'updated_at' => now()]);
        }
        $id = (string) \Illuminate\Support\Str::uuid();
        DB::table('order_courier_notes')->insert(['id' => $id, 'order_id' => $o->id, 'source' => $rider ? 'reseller_rider' : 'reseller', 'note' => $note,
            'courier_status' => $o->courier_status ?? null, 'requires_follow_up' => $toCourier ? 0 : 1, 'visible_to_reseller' => 1,
            'created_by' => Ctx::uid(), 'created_by_name' => $r->business_name . ' (reseller)', 'created_at' => now()->format('Y-m-d H:i:s')]);
        \App\Domain\OrderService::logEvent($o->id, 'courier_note', 'note', null, null, null, $note, ['note_id' => $id, 'source' => 'reseller']);
        \App\Domain\OrderService::refreshException($o->id);
        return ['id' => $id, 'sent_to_courier' => $toCourier];
    }

    // ---- API & integrations page ----

    /** Keys (with today's / 7-day usage), webhooks and recent deliveries — shared by the reseller page and the admin tab. */
    public static function apiState(string $resellerId, bool $withSecrets): array
    {
        $keys = DB::table('reseller_api_keys')->where('reseller_id', $resellerId)->whereNull('revoked_at')->orderBy('created_at')->get();
        $today = now('Asia/Dhaka')->toDateString();
        $usage = DB::table('reseller_api_usage')->whereIn('key_id', $keys->pluck('id')->all())->where('day', '>=', now('Asia/Dhaka')->subDays(6)->toDateString())->get()->groupBy('key_id');
        return [
            'premium' => \App\Functions\ManageSubscriptions::isPremiumActive($resellerId),
            'base_url' => rtrim((string) config('app.url'), '/') . '/api/reseller/v1',
            'keys' => $keys->map(function ($k) use ($usage, $today) {
                $u = $usage[$k->id] ?? collect();
                $t = $u->firstWhere('day', $today);
                return ['id' => $k->id, 'label' => $k->label ?: 'API key', 'prefix' => $k->key_prefix, 'created_at' => $k->created_at, 'last_used_at' => $k->last_used_at,
                    'today' => ['requests' => (int) ($t->requests ?? 0), 'errors' => (int) ($t->errors ?? 0)],
                    'week' => ['requests' => (int) $u->sum('requests'), 'errors' => (int) $u->sum('errors')]];
            })->values()->all(),
            'key' => ($k = $keys->last()) ? ['prefix' => $k->key_prefix, 'created_at' => $k->created_at, 'last_used_at' => $k->last_used_at] : null,
            'api_orders' => DB::table('orders')->where('reseller_id', $resellerId)->whereNotNull('reseller_external_id')->count(),
            'api_orders_30d' => DB::table('orders')->where('reseller_id', $resellerId)->whereNotNull('reseller_external_id')->where('created_at', '>=', now()->subDays(30)->format('Y-m-d H:i:s'))->count(),
            'product_count' => \App\Services\ResellerApi\Catalog::base()->count(),
            'webhooks' => \App\Services\ResellerApi\Webhooks::all($resellerId)->map(fn ($h) => ['id' => $h->id, 'url' => $h->url, 'active' => (bool) $h->is_active,
                'consecutive_failures' => (int) $h->consecutive_failures] + ($withSecrets ? ['secret' => $h->secret] : []))->values()->all(),
            'webhook' => null,
            'deliveries' => \App\Services\ResellerApi\Webhooks::recent($resellerId, 20),
        ];
    }

    public static function reseller_api_overview(array $a): mixed
    {
        $r = self::me();
        $st = self::apiState($r->id, true);
        $st['webhook'] = $st['webhooks'][0] ?? null; // older screens
        return $st;
    }

    public static function reseller_api_key_create(array $a): mixed
    {
        $r = self::me();
        self::premiumOnly($r);
        $label = trim(mb_substr((string) ($a['_label'] ?? ''), 0, 60));
        if ($label === '') { self::fail('Give the key a name, e.g. "WordPress shop"'); }
        if (DB::table('reseller_api_keys')->where('reseller_id', $r->id)->whereNull('revoked_at')->count() >= 5) { self::fail('You can have up to 5 keys. Revoke one you no longer use first.'); }
        $plain = 'rsk_' . bin2hex(random_bytes(20));
        DB::table('reseller_api_keys')->insert(['id' => (string) \Illuminate\Support\Str::uuid(), 'reseller_id' => $r->id, 'label' => $label, 'key_prefix' => substr($plain, 0, 12),
            'key_hash' => hash('sha256', $plain), 'created_at' => now(), 'updated_at' => now()]);
        return ['api_key' => $plain, 'label' => $label];
    }

    public static function reseller_api_key_revoke(array $a): mixed
    {
        $r = self::me();
        $n = DB::table('reseller_api_keys')->where('reseller_id', $r->id)->where('id', (string) ($a['_id'] ?? ''))->whereNull('revoked_at')->update(['revoked_at' => now(), 'updated_at' => now()]);
        if (! $n) { self::fail('Key not found'); }
        return ['ok' => true];
    }

    private static function premiumOnly(object $r): void
    {
        if (! \App\Functions\ManageSubscriptions::isPremiumActive($r->id)) { self::fail('This needs an active Premium plan.'); }
    }

    public static function reseller_webhook_save(array $a): mixed
    {
        $r = self::me();
        self::premiumOnly($r);
        $url = trim((string) ($a['_url'] ?? ''));
        if ($bad = \App\Services\ResellerApi\Webhooks::validateUrl($url)) { self::fail($bad); }
        try {
            $h = \App\Services\ResellerApi\Webhooks::save($r->id, $url, ($a['_active'] ?? true) !== false, ! empty($a['_rotate']), ! empty($a['_id']) ? (string) $a['_id'] : null);
        } catch (\DomainException $e) {
            self::fail($e->getMessage());
        }
        return ['id' => $h->id, 'url' => $h->url, 'active' => (bool) $h->is_active, 'secret' => $h->secret];
    }

    public static function reseller_webhook_delete(array $a): mixed
    {
        $r = self::me();
        if (! \App\Services\ResellerApi\Webhooks::remove($r->id, (string) ($a['_id'] ?? ''))) { self::fail('Webhook not found'); }
        return ['ok' => true];
    }

    public static function reseller_webhook_test(array $a): mixed
    {
        $r = self::me();
        self::premiumOnly($r);
        return \App\Services\ResellerApi\Webhooks::test($r->id, ! empty($a['_id']) ? (string) $a['_id'] : null);
    }

    public static function reseller_webhook_retry(array $a): mixed
    {
        $r = self::me();
        if (! \App\Services\ResellerApi\Webhooks::retry($r->id, (string) ($a['_delivery_id'] ?? ''))) { self::fail('Only failed deliveries can be sent again'); }
        return ['ok' => true];
    }

    /** CSV of the whole reseller catalogue for Shopify / WooCommerce import. */
    public static function reseller_export_csv(array $a): mixed
    {
        $r = self::me();
        self::premiumOnly($r);
        $rule = in_array($a['_pricing'] ?? '', \App\Services\ResellerApi\CatalogExport::PRICING, true) ? $a['_pricing'] : 'suggested';
        $value = max(0, min(100000, (float) ($a['_value'] ?? 0)));
        $fmt = ($a['_format'] ?? '') === 'shopify' ? 'shopify' : 'woocommerce';
        $csv = $fmt === 'shopify' ? \App\Services\ResellerApi\CatalogExport::shopify($rule, $value, (string) ($r->store_name ?: $r->business_name)) : \App\Services\ResellerApi\CatalogExport::woocommerce($rule, $value);
        return ['filename' => "azizbazar-{$fmt}-products.csv", 'csv' => $csv];
    }
}
