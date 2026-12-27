<?php

namespace App\Functions;

use App\Domain\Writer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Phase 6: subscription plans + per-reseller subscription state.
 * Payment checkout and gateway verify/webhook for paid plans live in Uddoktapay.php
 * (subscription_checkout_create / markSubscriptionPaid), the same pattern used for
 * reseller_topups, so there is one place that talks to the gateway.
 */
final class ManageSubscriptions
{
    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? $c->request->query('action') ?? $c->request->attributes->get('fn_action');

        if ($action === 'plans') { return self::listPlans(); }

        if (in_array($action, ['my_subscription', 'subscribe_free', 'cancel_auto_renew', 'resume_auto_renew'], true)) {
            if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
            $reseller = DB::table('resellers')->where('user_id', $c->user->getKey())->first();
            if (! $reseller || $reseller->status !== 'approved') { return FunctionContext::fail('Only approved resellers can manage a subscription', 403); }
            return match ($action) {
                'my_subscription' => self::mySubscription($reseller->id),
                'subscribe_free' => self::subscribeFree($b, $reseller->id),
                'cancel_auto_renew' => self::setAutoRenew($reseller->id, false),
                'resume_auto_renew' => self::setAutoRenew($reseller->id, true),
            };
        }

        // Everything else is admin plan + per-reseller subscription management.
        if (! $c->isStaff()) { return FunctionContext::fail('Unauthorized', 401); }
        return match ($action) {
            'plans_admin' => self::listPlans(true),
            'plan_create' => self::planCreate($b),
            'plan_update' => self::planUpdate($b),
            'plan_delete' => self::planDelete($b),
            'admin_list' => self::adminList(),
            'admin_assign' => self::adminAssign($b),
            'admin_cancel' => self::adminCancel($b),
            'admin_delete' => self::adminDelete($b),
            default => FunctionContext::fail('Invalid action'),
        };
    }

    /** Every reseller subscription row, newest first, joined with the reseller and plan for an admin table. */
    private static function adminList(): array
    {
        $rows = DB::table('reseller_subscriptions as s')
            ->join('resellers as r', 'r.id', '=', 's.reseller_id')
            ->join('reseller_subscription_plans as p', 'p.id', '=', 's.plan_id')
            ->orderByDesc('s.created_at')
            ->get(['s.id', 's.reseller_id', 'r.full_name', 'r.business_name', 's.plan_id', 'p.name as plan_name', 'p.slug as plan_slug',
                's.price', 'p.price as plan_live_price', 's.status', 's.started_at', 's.current_period_end', 's.auto_renew', 's.gateway', 's.created_at']);
        return FunctionContext::ok(['subscriptions' => $rows->all()]);
    }

    /**
     * Admin manually grants a reseller an active subscription to a plan, bypassing the payment
     * gateway (e.g. paid outside the platform, a goodwill grant, a migrated client). Price is
     * grandfathered the same way a paid checkout would be: if this reseller already had this plan
     * before, they keep that price; otherwise they lock in today's live plan price. auto_renew
     * defaults off since no payment method is on file for this subscription -- the reseller (or
     * admin) must act again before it lapses.
     */
    private static function adminAssign(array $b): array
    {
        $reseller = DB::table('resellers')->where('id', (string) ($b['reseller_id'] ?? ''))->first();
        if (! $reseller) { return FunctionContext::fail('Reseller not found', 404); }
        $plan = self::plan((string) ($b['plan_id'] ?? ''));
        if (! $plan || ! $plan->is_active) { return FunctionContext::fail('Plan not found', 404); }
        $price = self::priceFor($reseller->id, $plan);
        $days = (int) $plan->billing_period_days;
        $id = (string) Str::uuid();
        DB::table('reseller_subscriptions')->insert([
            'id' => $id, 'reseller_id' => $reseller->id, 'plan_id' => $plan->id, 'price' => $price, 'status' => 'active',
            'started_at' => now(), 'current_period_end' => $days > 0 ? now()->addDays($days) : null,
            'auto_renew' => false, 'gateway' => 'manual', 'created_at' => now(), 'updated_at' => now(),
        ]);
        return FunctionContext::ok(['success' => true, 'subscription_id' => $id, 'price' => $price]);
    }

    /** Turns off auto-renew on an active subscription without deleting it -- the reseller keeps access until current_period_end. */
    private static function adminCancel(array $b): array
    {
        $sub = DB::table('reseller_subscriptions')->where('id', (string) ($b['subscription_id'] ?? ''))->first();
        if (! $sub) { return FunctionContext::fail('Subscription not found', 404); }
        Writer::update('reseller_subscriptions', ['id' => $sub->id], ['auto_renew' => false, 'cancelled_at' => now()]);
        return FunctionContext::ok(['success' => true]);
    }

    /**
     * Deletes a subscription row outright. Refused for an 'active' row: a reseller who currently
     * has this subscription must never have it vanish out from under them -- use admin_cancel (or
     * simply let it lapse) instead. Only a pending/expired/cancelled row (no current access tied
     * to it) can be deleted, e.g. to clean up a stray checkout that never completed.
     */
    private static function adminDelete(array $b): array
    {
        $sub = DB::table('reseller_subscriptions')->where('id', (string) ($b['subscription_id'] ?? ''))->first();
        if (! $sub) { return FunctionContext::fail('Subscription not found', 404); }
        if ($sub->status === 'active') { return FunctionContext::fail('An active subscription cannot be deleted -- the reseller is currently using it. Turn off auto-renew instead, or wait for it to expire.'); }
        DB::table('reseller_subscriptions')->where('id', $sub->id)->delete();
        return FunctionContext::ok(['success' => true]);
    }

    private static function plan(string $id): ?object
    {
        return DB::table('reseller_subscription_plans')->where('id', $id)->first();
    }

    /**
     * Price grandfathering: once a reseller has ever been charged (or granted) a price for a given
     * plan, every later row for that same reseller+plan (a renewal, or a fresh checkout after the
     * previous period lapsed) keeps that same locked price forever -- even if admin later raises
     * the plan's list price from the Plans page. A reseller who has never had this plan before pays
     * today's live plan price, which then becomes their own locked price going forward. Used by both
     * the paid checkout flow (Uddoktapay.php) and admin manual assignment below.
     */
    public static function priceFor(string $resellerId, object $plan): float
    {
        $prior = DB::table('reseller_subscriptions')
            ->where('reseller_id', $resellerId)
            ->where('plan_id', $plan->id)
            ->whereNotNull('price')
            ->orderByDesc('created_at')
            ->value('price');
        return $prior !== null ? (float) $prior : (float) $plan->price;
    }

    /** The reseller's current subscription: the most recent row that is still in effect, or null (= implicitly on Free). */
    public static function current(string $resellerId): ?object
    {
        // An unpaid checkout (pending) must never hide a subscription that is already active.
        return DB::table('reseller_subscriptions')->where('reseller_id', $resellerId)->where('status', 'active')->orderByDesc('created_at')->first()
            ?? DB::table('reseller_subscriptions')->where('reseller_id', $resellerId)->where('status', 'pending')->orderByDesc('created_at')->first();
    }

    public static function graceDays(): int
    {
        return max(0, (int) (DB::table('reseller_settings')->value('plan_grace_days') ?? 3));
    }

    /** True only if the reseller has an active, currently-in-period subscription to a premium plan. Used to gate landing pages / white-label courier. */
    public static function isPremiumActive(string $resellerId): bool
    {
        $sub = self::current($resellerId);
        if (! $sub || $sub->status !== 'active') { return false; }
        // After the period ends the reseller keeps premium for the grace days, so a late renewal loses nothing.
        if ($sub->current_period_end && strtotime($sub->current_period_end) + self::graceDays() * 86400 <= time()) { return false; }
        $plan = self::plan($sub->plan_id);
        return (bool) ($plan->is_premium ?? false);
    }

    private static function listPlans(bool $includeInactive = false): array
    {
        $q = DB::table('reseller_subscription_plans')->orderBy('sort_order');
        if (! $includeInactive) { $q->where('is_active', true); }
        return FunctionContext::ok(['plans' => $q->get()->map(fn ($p) => self::withFeatures($p))->all()]);
    }

    private static function mySubscription(string $resellerId): array
    {
        $sub = self::current($resellerId);
        if (! $sub) {
            $free = DB::table('reseller_subscription_plans')->where('slug', 'free')->first();
            return FunctionContext::ok(['subscription' => null, 'plan' => $free ? self::withFeatures($free) : null, 'grace_days' => self::graceDays()]);
        }
        $plan = self::plan($sub->plan_id);
        return FunctionContext::ok(['subscription' => $sub, 'plan' => $plan ? self::withFeatures($plan) : null, 'grace_days' => self::graceDays()]);
    }

    private static function subscribeFree(array $b, string $resellerId): array
    {
        $plan = DB::table('reseller_subscription_plans')->where('slug', 'free')->first();
        if (! $plan) { return FunctionContext::fail('Free plan is not configured'); }
        $current = self::current($resellerId);
        if ($current && $current->status === 'active') {
            $cp = self::plan($current->plan_id);
            if ($cp && $cp->is_premium && $current->current_period_end && strtotime($current->current_period_end) > time()) {
                return FunctionContext::fail('You are on a paid Premium plan until ' . date('Y-m-d', strtotime($current->current_period_end)) . '. Turn off auto-renew instead if you want to move to Free after that date.');
            }
        }
        $id = (string) Str::uuid();
        DB::table('reseller_subscriptions')->insert(['id' => $id, 'reseller_id' => $resellerId, 'plan_id' => $plan->id, 'status' => 'active', 'started_at' => now(), 'current_period_end' => null, 'auto_renew' => false, 'created_at' => now(), 'updated_at' => now()]);
        return FunctionContext::ok(['success' => true, 'subscription_id' => $id]);
    }

    private static function setAutoRenew(string $resellerId, bool $on): array
    {
        $sub = self::current($resellerId);
        if (! $sub) { return FunctionContext::fail('No active subscription to update'); }
        Writer::update('reseller_subscriptions', ['id' => $sub->id], ['auto_renew' => $on]);
        return FunctionContext::ok(['success' => true, 'auto_renew' => $on]);
    }

    private static function planCreate(array $b): array
    {
        $slug = trim((string) ($b['slug'] ?? ''));
        $name = trim((string) ($b['name'] ?? ''));
        if ($slug === '' || $name === '') { return FunctionContext::fail('Slug and name are required'); }
        if (! preg_match('/^[a-z0-9_]+$/', $slug)) { return FunctionContext::fail('Slug may only contain lowercase letters, numbers and underscores'); }
        if (DB::table('reseller_subscription_plans')->where('slug', $slug)->exists()) { return FunctionContext::fail('A plan with this slug already exists'); }
        $price = (float) ($b['price'] ?? 0);
        if ($price < 0) { return FunctionContext::fail('Price cannot be negative'); }
        $days = (int) ($b['billing_period_days'] ?? 0);
        if ($days < 0) { return FunctionContext::fail('Billing period cannot be negative'); }
        $limit = $b['landing_page_limit'] ?? null;
        $limit = ($limit === null || $limit === '') ? null : max(0, (int) $limit);
        $id = (string) Str::uuid();
        DB::table('reseller_subscription_plans')->insert([
            'id' => $id, 'slug' => $slug, 'name' => $name, 'price' => $price, 'billing_period_days' => $days,
            'landing_page_limit' => $limit, 'is_premium' => (bool) ($b['is_premium'] ?? false), 'is_active' => (bool) ($b['is_active'] ?? true),
            'sort_order' => (int) ($b['sort_order'] ?? 0), 'created_at' => now(), 'updated_at' => now(),
        ]);
        if (array_key_exists('features', $b)) { DB::table('reseller_subscription_plans')->where('id', $id)->update(['features' => self::cleanFeatures($b['features'])]); }
        return FunctionContext::ok(['success' => true, 'plan_id' => $id]);
    }

    private static function planUpdate(array $b): array
    {
        $plan = self::plan((string) ($b['plan_id'] ?? ''));
        if (! $plan) { return FunctionContext::fail('Plan not found', 404); }
        $name = trim((string) ($b['name'] ?? $plan->name));
        if ($name === '') { return FunctionContext::fail('Name is required'); }
        $price = (float) ($b['price'] ?? $plan->price);
        if ($price < 0) { return FunctionContext::fail('Price cannot be negative'); }
        $days = (int) ($b['billing_period_days'] ?? $plan->billing_period_days);
        if ($days < 0) { return FunctionContext::fail('Billing period cannot be negative'); }
        $limit = array_key_exists('landing_page_limit', $b) ? $b['landing_page_limit'] : $plan->landing_page_limit;
        $limit = ($limit === null || $limit === '') ? null : max(0, (int) $limit);
        Writer::update('reseller_subscription_plans', ['id' => $plan->id], [
            'name' => $name, 'price' => $price, 'billing_period_days' => $days, 'landing_page_limit' => $limit,
            'is_premium' => array_key_exists('is_premium', $b) ? (bool) $b['is_premium'] : $plan->is_premium,
            'is_active' => array_key_exists('is_active', $b) ? (bool) $b['is_active'] : $plan->is_active,
            'sort_order' => (int) ($b['sort_order'] ?? $plan->sort_order),
        ]);
        if (array_key_exists('features', $b)) { DB::table('reseller_subscription_plans')->where('id', $plan->id)->update(['features' => self::cleanFeatures($b['features'])]); }
        return FunctionContext::ok(['success' => true]);
    }

    private static function planDelete(array $b): array
    {
        $plan = self::plan((string) ($b['plan_id'] ?? ''));
        if (! $plan) { return FunctionContext::fail('Plan not found', 404); }
        if (DB::table('reseller_subscriptions')->where('plan_id', $plan->id)->exists()) {
            return FunctionContext::fail('This plan has subscription history. Deactivate it instead of deleting.');
        }
        DB::table('reseller_subscription_plans')->where('id', $plan->id)->delete();
        return FunctionContext::ok(['success' => true]);
    }

    /** Plan row with `features` as a list of strings (admin-written, one per line). */
    public static function withFeatures(object $p): object
    {
        $f = $p->features ?? null;
        $list = is_string($f) ? json_decode($f, true) : $f;
        $p->features = is_array($list) ? array_values(array_filter(array_map('strval', $list), fn ($x) => trim($x) !== '')) : [];
        return $p;
    }

    private static function cleanFeatures(mixed $v): ?string
    {
        $list = is_array($v) ? $v : preg_split('/\r?\n/', (string) $v);
        $list = array_values(array_filter(array_map(fn ($x) => mb_substr(trim((string) $x), 0, 160), $list), fn ($x) => $x !== ''));
        return $list ? json_encode(array_slice($list, 0, 20), JSON_UNESCAPED_UNICODE) : null;
    }

    /**
     * Starts or extends a paid plan period. Unused days of a running premium period carry over:
     * the new period starts when the current one ends. Same plan = the current row is extended;
     * another plan = a new row, and the old row is closed.
     */
    public static function activate(string $resellerId, object $plan, float $price, string $gateway, bool $autoRenew, ?string $rowId = null): object
    {
        $days = max(1, (int) $plan->billing_period_days);
        $cur = DB::table('reseller_subscriptions')->where('reseller_id', $resellerId)->where('status', 'active')->when($rowId, fn ($q) => $q->where('id', '!=', $rowId))->orderByDesc('created_at')->first();
        $curPlan = $cur ? self::plan($cur->plan_id) : null;
        $running = $cur && $curPlan && $curPlan->is_premium && $cur->current_period_end && strtotime($cur->current_period_end) > time();
        $start = $running ? \Carbon\Carbon::parse($cur->current_period_end) : now();
        $end = $start->copy()->addDays($days);
        if ($cur && ! $rowId && $cur->plan_id === $plan->id && $running) {
            DB::table('reseller_subscriptions')->where('id', $cur->id)->update(['current_period_end' => $end, 'auto_renew' => $autoRenew, 'renewal_stage' => null, 'renewal_notified_at' => null, 'updated_at' => now()]);
            return DB::table('reseller_subscriptions')->where('id', $cur->id)->first();
        }
        if ($cur) { DB::table('reseller_subscriptions')->where('id', $cur->id)->update(['status' => 'expired', 'auto_renew' => false, 'updated_at' => now()]); }
        if ($rowId) {
            DB::table('reseller_subscriptions')->where('id', $rowId)->update(['status' => 'active', 'started_at' => now(), 'current_period_end' => $end, 'updated_at' => now()]);
            return DB::table('reseller_subscriptions')->where('id', $rowId)->first();
        }
        $id = (string) Str::uuid();
        DB::table('reseller_subscriptions')->insert(['id' => $id, 'reseller_id' => $resellerId, 'plan_id' => $plan->id, 'price' => $price, 'status' => 'active',
            'started_at' => now(), 'current_period_end' => $end, 'auto_renew' => $autoRenew, 'gateway' => $gateway, 'created_at' => now(), 'updated_at' => now()]);
        return DB::table('reseller_subscriptions')->where('id', $id)->first();
    }

    /** Pays a premium plan from the reseller's withdrawable profit. Caller holds the reseller row lock. */
    public static function payFromBalance(object $reseller, object $plan, bool $autoRenew): array
    {
        $price = self::priceFor($reseller->id, $plan);
        if ((float) $reseller->wallet_balance + 0.000001 < $price) {
            return ['ok' => false, 'error' => 'Not enough withdrawable profit. You need ৳' . number_format($price, 0) . '.', 'price' => $price];
        }
        $sub = self::activate($reseller->id, $plan, $price, 'balance', $autoRenew);
        \App\Domain\Hooks::adjustReseller($reseller->id, ['wallet_balance' => -$price], log: ['type' => 'plan_payment', 'note' => $plan->name . ' paid from profit', 'no_repay' => true]);
        return ['ok' => true, 'price' => $price, 'current_period_end' => $sub->current_period_end, 'subscription_id' => $sub->id];
    }
}
