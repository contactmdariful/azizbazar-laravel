<?php

namespace App\Gateway;

use Closure;
use Illuminate\Database\Query\Builder;

/**
 * Row-level security, ported 1:1 from the 131 Supabase RLS policies.
 * Default is DENY: a table without an entry here is not reachable through the gateway.
 *
 * A policy = ['roles' => anon|authenticated|public, 'using' => fn(Access): bool|Closure(Builder), 'check' => fn(Access, array $row): bool]
 *  - using: true = every row, false = none, Closure = restrict rows (select/update/delete)
 *  - check: evaluated on the NEW row after insert/update (WITH CHECK)
 */
final class TablePolicies
{
    private static ?array $map = null;

    public const HIDDEN_SETTING_KEYS = [
        'steadfast_credentials', 'courier_credentials', 'api_credentials', 'sms_credentials', 'payment_credentials',
        'fraud_check_config', 'bdcourier_limit_state', 'courier_rating_config', 'courier_rating_state', 'tracking_secrets',
        'vapid_keys', 'landing_ai', 'courier_cost_rates',
    ];

    /** @return array<string, list<array>> command => policies */
    public static function for(string $table): array
    {
        return self::map()[$table] ?? [];
    }

    private static function p(string $roles, ?Closure $using, ?Closure $check = null): array
    {
        return ['roles' => $roles, 'using' => $using, 'check' => $check];
    }

    /** ALL policy => select/insert/update/delete */
    private static function all(string $roles, Closure $using, ?Closure $check = null): array
    {
        $rowCheck = $check ?? fn (Access $a, array $row) => $using($a) === true;
        return [
            'select' => [self::p($roles, $using)],
            'insert' => [self::p($roles, null, $rowCheck)],
            'update' => [self::p($roles, $using, $rowCheck)],
            'delete' => [self::p($roles, $using)],
        ];
    }

    private static function merge(array ...$parts): array
    {
        $out = ['select' => [], 'insert' => [], 'update' => [], 'delete' => []];
        foreach ($parts as $part) {
            foreach ($part as $cmd => $list) {
                $out[$cmd] = array_merge($out[$cmd], $list);
            }
        }
        return $out;
    }

    private static function map(): array
    {
        if (self::$map !== null) {
            return self::$map;
        }
        $staff = fn (Access $a) => $a->isStaff();
        $staffRow = fn (Access $a, array $row) => $a->isStaff();
        $allStaff = self::all('public', $staff);
        $allAdmin = self::all('public', fn (Access $a) => $a->isTeamAdmin());
        $allStaffAuth = self::all('authenticated', $staff);
        $selStaffAuth = ['select' => [self::p('authenticated', $staff)]];
        $selStaff = ['select' => [self::p('public', $staff)]];

        // "col OR is_staff"
        $orStaff = fn (string $col, mixed $val = true) => ['select' => [self::p('public',
            fn (Access $a) => $a->isStaff() ? true : fn (Builder $q) => $q->where($col, $val))]];
        $coalesceActive = fn (string $col) => ['select' => [self::p('public',
            fn (Access $a) => $a->isStaff() ? true : fn (Builder $q) => $q->where(fn ($w) => $w->where($col, true)->orWhereNull($col)))]];
        // children of an active product
        $ofActiveProduct = fn (string $t) => ['select' => [self::p('public',
            fn (Access $a) => $a->isStaff() ? true : fn (Builder $q) => $q->whereExists(
                fn ($s) => $s->selectRaw('1')->from('products')->whereColumn('products.id', "$t.product_id")->where('products.is_active', true)))]];
        $orderOfSharedInvoice = fn (string $t) => fn (Access $a) => fn (Builder $q) => $q->whereExists(
            fn ($s) => $s->selectRaw('1')->from('orders')->whereColumn('orders.id', "$t.order_id")->whereNotNull('orders.invoice_share_token'));
        $orderOfMyReseller = fn (string $t) => fn (Access $a) => $a->resellerId()
            ? fn (Builder $q) => $q->whereExists(fn ($s) => $s->selectRaw('1')->from('orders')->whereColumn('orders.id', "$t.order_id")
                ->whereNotNull('orders.reseller_id')->where('orders.reseller_id', $a->resellerId()))
            : false;

        $map = [];
        foreach (['announcement_bar' => 'is_active', 'banners' => 'is_active', 'brands' => 'is_active', 'categories' => 'is_active',
                  'colors' => 'is_active', 'sizes' => 'is_active', 'menus' => 'is_active', 'homepage_sections' => 'is_visible',
                  'products' => 'is_active', 'static_pages' => 'is_published'] as $t => $col) {
            $map[$t] = self::merge($allStaff, $orStaff($col));
        }
        foreach (['blocked_entries', 'fraud_check_cache', 'meta_tracking_config', 'order_limit_notifications',
                  'payments', 'stock_adjustments', 'theme_settings', 'webhook_logs'] as $t) {
            $map[$t] = $allStaff;
        }
        // Couriers and accounting (income/expense) are admin-only pages on the frontend (requireAdmin
        // route guard), but the gateway itself had accepted writes from any staff role -- a lower-
        // privilege account could still reach these through the API directly. Original intent (confirmed
        // against the live Supabase history) was admin-only for couriers; accounting ledgers should be
        // the same for an e-commerce business's financial records.
        foreach (['expense_categories', 'expenses', 'income_categories', 'incomes'] as $t) {
            $map[$t] = $allAdmin;
        }
        // couriers: any staff still needs to READ the list to pick a courier while processing an order/
        // shipment (Orders and Pickup Batches pages are not admin-only); only managing courier config
        // itself (API keys, settings) is admin-only.
        $map['couriers'] = [
            'select' => [self::p('public', $staff)],
            'insert' => $allAdmin['insert'], 'update' => $allAdmin['update'], 'delete' => $allAdmin['delete'],
        ];
        // Role/permission/team-account tables grant real access (including self-escalation to super_admin), so
        // writes go only through the admin-gated manage-team function, never the open gateway. This mirrors the
        // ORIGINAL intended Supabase RLS design (admin/super_admin manage, staff view, self reads/updates own row) --
        // a later, broader "authenticated can manage" policy had silently overridden those on the live site.
        $teamAdmin = fn (Access $a) => $a->isTeamAdmin();
        $selfOrStaff = fn (Access $a) => $a->isStaff() ? true : (fn (Builder $q) => $q->where('user_id', $a->userId));
        $selfOrTeamAdmin = fn (Access $a) => $a->isTeamAdmin() ? true : (fn (Builder $q) => $q->where('user_id', $a->userId));
        $map['user_roles'] = [
            'select' => [self::p('public', $selfOrStaff)],
            'insert' => [], 'update' => [], 'delete' => [], // no direct writes at all -- manage-team only
        ];
        $map['role_permissions'] = [
            'select' => [self::p('public', $staff)],
            'insert' => [self::p('public', null, fn (Access $a, array $row) => $teamAdmin($a))],
            'update' => [self::p('public', $teamAdmin, fn (Access $a, array $row) => $teamAdmin($a))],
            'delete' => [self::p('public', $teamAdmin)],
        ];
        $map['user_permissions'] = [
            'select' => [self::p('public', $selfOrTeamAdmin)],
            'insert' => [self::p('public', null, fn (Access $a, array $row) => $teamAdmin($a))],
            'update' => [self::p('public', $teamAdmin, fn (Access $a, array $row) => $teamAdmin($a))],
            'delete' => [self::p('public', $teamAdmin)],
        ];
        $map['team_profiles'] = [
            'select' => [self::p('public', $staff)],
            'insert' => [self::p('public', null, fn (Access $a, array $row) => $teamAdmin($a))],
            'update' => [self::p('public', $selfOrTeamAdmin, fn (Access $a, array $row) => $teamAdmin($a) || ($row['user_id'] ?? null) === $a->userId)],
            'delete' => [self::p('public', $teamAdmin)],
        ];
        foreach (['footer_links', 'menu_items'] as $t) {
            $map[$t] = self::merge($allStaff, $coalesceActive('is_active'));
        }
        $map['footer_settings'] = self::merge($allStaff, ['select' => [self::p('public', fn (Access $a) => true)]]);
        $map['manual_payment_methods'] = self::merge($allStaff, ['select' => [self::p('public', fn (Access $a) => fn (Builder $q) => $q->where('is_enabled', true))]]);
        foreach (['product_categories', 'product_images', 'product_sizes', 'product_specifications', 'product_variants'] as $t) {
            $map[$t] = self::merge($allStaff, $ofActiveProduct($t));
        }
        // staff-only readable logs (authenticated)
        foreach (['courier_sync_runs', 'courier_tracking_events', 'email_logs', 'inventory_movements', 'meta_event_logs',
                  'order_courier_notes', 'order_events', 'order_return_items', 'order_returns', 'order_tracking',
                  'pickup_batch_items', 'pickup_batches'] as $t) {
            $map[$t] = $selStaffAuth;
        }
        $map['permissions'] = $selStaff;
        $map['abandoned_checkouts'] = [
            'select' => [self::p('public', $staff)],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => ! ($r['is_recovered'] ?? false) && ($r['converted_order_id'] ?? null) === null)],
            'update' => [self::p('public', $staff, $staffRow)], 'delete' => [],
        ];
        $map['activity_logs'] = ['select' => [self::p('public', $staff)], 'insert' => [self::p('public', null, $staffRow)], 'update' => [], 'delete' => []];
        $map['contact_messages'] = [
            'select' => [self::p('authenticated', $staff)],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => ! ($r['is_read'] ?? false))],
            'update' => [self::p('authenticated', $staff, $staffRow)],
            'delete' => [self::p('authenticated', $staff)],
        ];
        $map['customers'] = [
            'select' => [self::p('public', $staff)],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => ! ($r['is_blocked'] ?? false) && ! ($r['is_deleted'] ?? false)
                && (float) ($r['risk_score'] ?? 0) == 0 && (int) ($r['cancelled_orders'] ?? 0) == 0
                && (int) ($r['successful_orders'] ?? 0) == 0 && (int) ($r['total_orders'] ?? 0) == 0)],
            'update' => [self::p('public', $staff, $staffRow)],
            'delete' => [self::p('public', $staff)],
        ];
        $map['newsletter_subscribers'] = [
            'select' => [self::p('public', $staff)],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => isset($r['email']) && strlen($r['email']) <= 255
                && preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/i', $r['email']) === 1)],
            'update' => [], 'delete' => [self::p('public', $staff)],
        ];
        $map['order_advance_payments'] = [
            'select' => [self::p('public', $staff), self::p('public', $orderOfSharedInvoice('order_advance_payments'))],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => ($r['verification_status'] ?? null) === 'submitted'
                && ($r['admin_note'] ?? null) === null && ($r['rejection_reason'] ?? null) === null
                && ($r['verified_at'] ?? null) === null && ($r['verified_by'] ?? null) === null)],
            'update' => [self::p('public', $staff, $staffRow)],
            'delete' => [self::p('public', $staff)],
        ];
        $map['order_items'] = [
            'select' => [self::p('public', $staff), self::p('anon', $orderOfSharedInvoice('order_items')), self::p('authenticated', $orderOfMyReseller('order_items'))],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => (float) ($r['quantity'] ?? 0) > 0
                && (float) ($r['product_price'] ?? -1) >= 0 && (float) ($r['total'] ?? -1) >= 0)],
            'update' => [self::p('public', $staff, $staffRow)],
            'delete' => [self::p('public', $staff)],
        ];
        $map['orders'] = [
            'select' => [
                self::p('public', $staff),
                self::p('anon', fn (Access $a) => fn (Builder $q) => $q->whereNotNull('invoice_share_token')),
                self::p('authenticated', fn (Access $a) => $a->resellerId()
                    ? fn (Builder $q) => $q->whereNotNull('reseller_id')->where('reseller_id', $a->resellerId()) : false),
            ],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => ($r['status'] ?? null) === 'pending'
                && ($r['payment_status'] ?? null) === 'pending' && ! ($r['is_deleted'] ?? false)
                && ($r['admin_notes'] ?? null) === null && ($r['consignment_id'] ?? null) === null
                && ($r['tracking_code'] ?? null) === null && ($r['courier_id'] ?? null) === null
                && ($a->isStaff() || self::plainShopOrder($r)))],
            'update' => [self::p('public', $staff, $staffRow)],
            'delete' => [self::p('public', $staff)],
        ];
        $map['product_reseller_prices'] = [
            'select' => [self::p('authenticated', fn (Access $a) => ($a->isStaff() || $a->isApprovedReseller()))],
            'insert' => [self::p('authenticated', null, $staffRow)],
            'update' => [self::p('authenticated', $staff, $staffRow)],
            'delete' => [self::p('authenticated', $staff)],
        ];
        $map['product_reviews'] = [
            'select' => [self::p('public', fn (Access $a) => $a->isStaff() ? true : fn (Builder $q) => $q->where('is_approved', true))],
            'insert' => [self::p('public', null, fn (Access $a, array $r) => ! ($r['is_approved'] ?? false)
                && (int) ($r['rating'] ?? 0) >= 1 && (int) ($r['rating'] ?? 0) <= 5),
                // Staff add a buyer's review (from chat or phone) already approved: Admin → Reviews → Add review.
                self::p('public', null, $staffRow)],
            'update' => [self::p('public', $staff, $staffRow)],
            'delete' => [self::p('public', $staff)],
        ];
        $marketing = fn (Access $a) => $a->hasPermission('marketing.manage');
        $marketingRow = fn (Access $a, array $r) => $a->hasPermission('marketing.manage');
        $map['purchase_notification_entries'] = self::all('authenticated', $marketing, $marketingRow);
        $map['purchase_notification_settings'] = self::all('authenticated', $marketing, $marketingRow);
        $map['reseller_notices'] = self::merge(self::all('authenticated', $staff, $staffRow), ['select' => [self::p('authenticated',
            fn (Access $a) => $a->isStaff() ? true : (! $a->isApprovedReseller() ? false : function (Builder $q) use ($a) {
                $now = now()->utc()->format('Y-m-d H:i:s.u');
                $q->where('is_active', true)->where('starts_at', '<=', $now)
                    ->where(fn ($w) => $w->whereNull('ends_at')->orWhere('ends_at', '>', $now))
                    ->where(fn ($w) => $w->whereNull('target_reseller_id')->orWhere('target_reseller_id', $a->resellerId()));
            }))]]);
        $ownReseller = fn (Access $a) => $a->isStaff() ? true : ($a->resellerId() ? fn (Builder $q) => $q->where('reseller_id', $a->resellerId()) : false);
        $map['reseller_payout_accounts'] = ['select' => [self::p('authenticated', $ownReseller)], 'insert' => [],
            'update' => [self::p('authenticated', $staff, $staffRow)], 'delete' => []];
        $map['reseller_withdrawals'] = ['select' => [self::p('authenticated', $ownReseller)], 'insert' => [], 'update' => [], 'delete' => []];
        $map['reseller_settings'] = [
            'select' => [self::p('authenticated', fn (Access $a) => ($a->isStaff() || $a->isApprovedReseller()))],
            'insert' => [self::p('authenticated', null, $staffRow)],
            'update' => [self::p('authenticated', $staff, $staffRow)], 'delete' => [],
        ];
        $map['reseller_tutorials'] = self::merge(self::all('authenticated', $staff, $staffRow), ['select' => [self::p('authenticated',
            fn (Access $a) => $a->isApprovedReseller() ? fn (Builder $q) => $q->where('is_published', true) : false)]]);
        $map['resellers'] = [
            'select' => [self::p('authenticated', fn (Access $a) => $a->isStaff() ? true : fn (Builder $q) => $q->where('user_id', $a->userId))],
            'insert' => [self::p('authenticated', null, fn (Access $a, array $r) => ($r['user_id'] ?? null) === $a->userId
                && ($r['status'] ?? null) === 'pending' && (float) ($r['wallet_balance'] ?? 0) == 0
                && (float) ($r['pending_balance'] ?? 0) == 0 && (float) ($r['total_withdrawn'] ?? 0) == 0)],
            'update' => [self::p('authenticated', $staff, $staffRow)], 'delete' => [],
        ];
        // The shop's "has anything public changed?" number: everyone reads it, only the server writes it.
        $map['storefront_revision'] = ['select' => [self::p('public', fn () => true)], 'insert' => [], 'update' => [], 'delete' => []];
        $map['site_settings'] = self::merge($allStaff, ['select' => [self::p('public',
            fn (Access $a) => fn (Builder $q) => $q->whereNotIn('key', self::HIDDEN_SETTING_KEYS))]]);
        $map['sms_logs'] = ['select' => [self::p('public', $staff)], 'insert' => [self::p('public', null, $staffRow)], 'update' => [], 'delete' => [self::p('public', $staff)]];

        // normalise: every table has all four commands
        foreach ($map as $t => $cmds) {
            foreach (['select', 'insert', 'update', 'delete'] as $c) {
                $map[$t][$c] ??= [];
            }
        }
        return self::$map = $map;
    }

    /**
     * A shop checkout (anyone may place one) cannot carry reseller money, a source, courier routing or an advance
     * marked as already paid: those are set only by the server (reseller orders, payment callbacks) or by staff.
     * Without this, a hand-made request could create an order that credits a reseller's profit or makes the
     * courier collect nothing.
     */
    public static function plainShopOrder(array $r): bool
    {
        foreach (['reseller_id', 'reseller_profit', 'reseller_profit_state', 'reseller_base_amount', 'reseller_sale_amount', 'reseller_packaging_cost',
            'reseller_external_id', 'reseller_customer_paid', 'reseller_advance_prepaid', 'reseller_advance_refunded_at', 'courier_source',
            'order_source', 'source_site', 'external_number', 'landing_page_id'] as $c) {
            $v = $r[$c] ?? null;
            if (($c === 'reseller_profit_state' && $v === 'none') || ($c === 'courier_source' && $v === 'aziz_bazar')) { continue; } // column defaults
            if ($v !== null && $v !== '' && ! (is_numeric($v) && (float) $v == 0.0)) { return false; }
        }
        return in_array($r['advance_payment_status'] ?? 'not_required', ['not_required', 'pending', null], true);
    }
}
