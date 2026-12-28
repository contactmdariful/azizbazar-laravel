<?php

namespace App\Functions;

use App\Domain\DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Admin-managed discount coupons, ported from the Zabely sister codebase's idea
 * (backend/database/migrations/2026_12_09_000400_create_coupons.php there).
 *
 * Deliberately scoped to STOREFRONT-DIRECT orders only:
 *  - `validate` is called by the storefront checkout (frontend/src/pages/Checkout.tsx) before
 *    the direct `orders` table insert, to compute a discount for the entered code.
 *  - `redeem` runs on the server while the order row is saved (App\Domain\Hooks): it recomputes the
 *    discount and total and counts the use. `apply` remains for older open pages and is a no-op then.
 *
 * Reseller orders (ManageResellers::placeOrder — used by POS and by the landing-page checkout)
 * never call into this class, so reseller profit/wallet accounting is completely unaffected:
 * a reseller order's `sale` price and profit math stay exactly as before. This was a deliberate
 * choice over trying to make coupons reseller-aware, because Aziz Bazar's reseller price is
 * already set by the reseller themselves (not the admin-set suggested price), so a storefront
 * discount concept doesn't map cleanly onto it — surfacing coupons to resellers is a separate,
 * later decision if ever wanted.
 */
final class Coupons
{
    private static function s(mixed $v, int $max = 300): string
    {
        return is_string($v) ? mb_substr(trim($v), 0, $max) : '';
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? $c->request->query('action') ?? $c->request->attributes->get('fn_action');

        // Public, unauthenticated: the storefront checkout needs these without a login.
        if ($action === 'validate') { return self::validate($b); }
        if ($action === 'apply') { return self::apply($b); }

        if (! $c->user || ! $c->isStaff()) { return FunctionContext::fail('Unauthorized', 401); }

        return match ($action) {
            'list' => self::list(),
            'create' => self::create($b),
            'update' => self::update($b),
            'delete' => self::delete($b),
            default => FunctionContext::fail('Invalid action'),
        };
    }

    private static function list(): array
    {
        $rows = DB::table('coupons')->orderByDesc('created_at')->get();
        return FunctionContext::ok(['coupons' => $rows->all()]);
    }

    private static function create(array $b): array
    {
        $code = strtoupper(self::s($b['code'] ?? null, 40));
        $type = self::s($b['discount_type'] ?? null, 10);
        $value = (float) ($b['value'] ?? 0);
        if ($code === '' || ! in_array($type, ['percent', 'fixed'], true) || $value <= 0) {
            return FunctionContext::fail('code, discount_type (percent|fixed) and a positive value are required');
        }
        if ($type === 'percent' && $value > 100) {
            return FunctionContext::fail('A percent coupon cannot exceed 100');
        }
        if (DB::table('coupons')->where('code', $code)->exists()) {
            return FunctionContext::fail('A coupon with this code already exists', 409);
        }
        $id = (string) Str::uuid();
        $now = now();
        DB::table('coupons')->insert([
            'id' => $id,
            'code' => $code,
            'discount_type' => $type,
            'value' => $value,
            'min_subtotal' => isset($b['min_subtotal']) ? (float) $b['min_subtotal'] : null,
            'max_discount' => isset($b['max_discount']) ? (float) $b['max_discount'] : null,
            'starts_at' => self::s($b['starts_at'] ?? null, 40) ?: null,
            'ends_at' => self::s($b['ends_at'] ?? null, 40) ?: null,
            'usage_limit' => isset($b['usage_limit']) ? (int) $b['usage_limit'] : null,
            'used_count' => 0,
            'is_active' => (bool) ($b['is_active'] ?? true),
            'note' => self::s($b['note'] ?? null, 2000) ?: null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        return FunctionContext::ok(['id' => $id]);
    }

    private static function update(array $b): array
    {
        $id = self::s($b['id'] ?? null, 40);
        $row = $id !== '' ? DB::table('coupons')->where('id', $id)->first() : null;
        if (! $row) { return FunctionContext::fail('Coupon not found', 404); }

        $updates = ['updated_at' => now()];
        foreach (['discount_type', 'starts_at', 'ends_at', 'note'] as $f) {
            if (array_key_exists($f, $b)) { $updates[$f] = self::s($b[$f], 2000) ?: null; }
        }
        if (array_key_exists('code', $b)) {
            $code = strtoupper(self::s($b['code'], 40));
            if ($code === '') { return FunctionContext::fail('code cannot be empty'); }
            if (DB::table('coupons')->where('code', $code)->where('id', '!=', $id)->exists()) {
                return FunctionContext::fail('A coupon with this code already exists', 409);
            }
            $updates['code'] = $code;
        }
        foreach (['value', 'min_subtotal', 'max_discount'] as $f) {
            if (array_key_exists($f, $b)) { $updates[$f] = $b[$f] === null ? null : (float) $b[$f]; }
        }
        if (array_key_exists('usage_limit', $b)) { $updates['usage_limit'] = $b['usage_limit'] === null ? null : (int) $b['usage_limit']; }
        if (array_key_exists('is_active', $b)) { $updates['is_active'] = (bool) $b['is_active']; }

        if (isset($updates['discount_type']) && ! in_array($updates['discount_type'], ['percent', 'fixed'], true)) {
            return FunctionContext::fail('discount_type must be percent or fixed');
        }
        DB::table('coupons')->where('id', $id)->update($updates);
        return FunctionContext::ok();
    }

    private static function delete(array $b): array
    {
        $id = self::s($b['id'] ?? null, 40);
        if ($id === '') { return FunctionContext::fail('id is required'); }
        DB::table('coupons')->where('id', $id)->delete();
        return FunctionContext::ok();
    }

    /**
     * Compute (but do not yet count) the discount for a code against a given subtotal. Called
     * by the storefront before placing the order, so the customer sees the discounted total.
     */
    private static function validate(array $b): array
    {
        $code = strtoupper(self::s($b['code'] ?? null, 40));
        $subtotal = (float) ($b['subtotal'] ?? 0);
        if ($code === '') { return FunctionContext::fail('code is required'); }

        $row = DB::table('coupons')->where('code', $code)->first();
        $problem = self::problem($row, $subtotal);
        if ($problem !== null) {
            return FunctionContext::fail($problem, $row && $row->is_active ? 400 : 404);
        }
        $discount = self::discount($row, $subtotal);

        return FunctionContext::ok([
            'coupon_id' => $row->id,
            'code' => $row->code,
            'discount_type' => $row->discount_type,
            'value' => (float) $row->value,
            'discount' => $discount,
        ]);
    }

    /** Why this coupon cannot be used on this subtotal, in the shopper's words; null when it can. */
    private static function problem(?object $row, float $subtotal): ?string
    {
        if (! $row || ! $row->is_active) { return 'কুপন কোডটি সঠিক নয়'; }
        $now = now();
        if ($row->starts_at && $now->lt($row->starts_at)) { return 'এই কুপনটি এখনো চালু হয়নি'; }
        if ($row->ends_at && $now->gt($row->ends_at)) { return 'এই কুপনের মেয়াদ শেষ'; }
        if ($row->usage_limit !== null && (int) $row->used_count >= (int) $row->usage_limit) { return 'এই কুপনের ব্যবহারের সীমা শেষ'; }
        if ($row->min_subtotal !== null && $subtotal < (float) $row->min_subtotal) {
            return sprintf('এই কুপনের জন্য অন্তত ৳%s টাকার পণ্য অর্ডার করতে হবে', number_format((float) $row->min_subtotal, 0));
        }

        return null;
    }

    private static function discount(object $row, float $subtotal): float
    {
        $discount = $row->discount_type === 'percent' ? $subtotal * ((float) $row->value / 100) : (float) $row->value;
        if ($row->max_discount !== null) { $discount = min($discount, (float) $row->max_discount); }

        return max(0.0, round(min($discount, $subtotal)));
    }

    /**
     * A shop order placed with a coupon: the server, not the browser, decides the discount and total,
     * and counts the use.
     *
     * @param  array<string,mixed>  $order  the order row about to be saved
     */
    public static function redeem(array &$order): void
    {
        $row = DB::table('coupons')->where('id', (string) $order['coupon_id'])->lockForUpdate()->first();
        $subtotal = (float) ($order['subtotal'] ?? 0);
        $problem = self::problem($row, $subtotal);
        if ($problem !== null) {
            throw new DomainException($problem);
        }
        $discount = self::discount($row, $subtotal);
        $order['discount_amount'] = $discount;
        $order['discount_note'] = 'Coupon '.$row->code;
        $order['total'] = $subtotal + (float) ($order['shipping_cost'] ?? 0) - $discount;
        $order['coupon_counted'] = 1;
        DB::table('coupons')->where('id', $row->id)->increment('used_count');
    }

    /**
     * Atomically count one use of a coupon, right after the storefront's direct `orders` insert
     * succeeds. Idempotent per order_id (re-checks the order actually references this coupon and
     * that it hasn't already been counted) so a retried/duplicate call never double-counts.
     */
    private static function apply(array $b): array
    {
        $couponId = self::s($b['coupon_id'] ?? null, 40);
        $orderId = self::s($b['order_id'] ?? null, 40);
        if ($couponId === '' || $orderId === '') { return FunctionContext::fail('coupon_id and order_id are required'); }

        $order = DB::table('orders')->where('id', $orderId)->first();
        if (! $order || ($order->coupon_id ?? null) !== $couponId) {
            return FunctionContext::fail('This order was not placed with this coupon', 422);
        }
        if ((bool) ($order->coupon_counted ?? false)) {
            return FunctionContext::ok(); // already counted — no-op, keeps this safe to retry
        }

        DB::transaction(function () use ($couponId, $orderId) {
            DB::table('coupons')->where('id', $couponId)->increment('used_count');
            DB::table('orders')->where('id', $orderId)->update(['coupon_counted' => true]);
        });
        return FunctionContext::ok();
    }
}
