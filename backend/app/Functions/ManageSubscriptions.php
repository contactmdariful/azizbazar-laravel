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

        // Everything else is admin plan management.
        if (! $c->isStaff()) { return FunctionContext::fail('Unauthorized', 401); }
        return match ($action) {
            'plans_admin' => self::listPlans(true),
            'plan_create' => self::planCreate($b),
            'plan_update' => self::planUpdate($b),
            'plan_delete' => self::planDelete($b),
            default => FunctionContext::fail('Invalid action'),
        };
    }

    private static function plan(string $id): ?object
    {
        return DB::table('reseller_subscription_plans')->where('id', $id)->first();
    }

    /** The reseller's current subscription: the most recent row that is still in effect, or null (= implicitly on Free). */
    public static function current(string $resellerId): ?object
    {
        return DB::table('reseller_subscriptions')
            ->where('reseller_id', $resellerId)
            ->whereIn('status', ['active', 'pending'])
            ->orderByDesc('created_at')
            ->first();
    }

    /** True only if the reseller has an active, currently-in-period subscription to a premium plan. Used to gate landing pages / white-label courier. */
    public static function isPremiumActive(string $resellerId): bool
    {
        $sub = self::current($resellerId);
        if (! $sub || $sub->status !== 'active') { return false; }
        if ($sub->current_period_end && strtotime($sub->current_period_end) <= time()) { return false; }
        $plan = self::plan($sub->plan_id);
        return (bool) ($plan->is_premium ?? false);
    }

    private static function listPlans(bool $includeInactive = false): array
    {
        $q = DB::table('reseller_subscription_plans')->orderBy('sort_order');
        if (! $includeInactive) { $q->where('is_active', true); }
        return FunctionContext::ok(['plans' => $q->get()->all()]);
    }

    private static function mySubscription(string $resellerId): array
    {
        $sub = self::current($resellerId);
        if (! $sub) {
            $free = DB::table('reseller_subscription_plans')->where('slug', 'free')->first();
            return FunctionContext::ok(['subscription' => null, 'plan' => $free]);
        }
        $plan = self::plan($sub->plan_id);
        return FunctionContext::ok(['subscription' => $sub, 'plan' => $plan]);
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
}
