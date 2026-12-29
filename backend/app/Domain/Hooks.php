<?php

namespace App\Domain;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** The former Postgres triggers, in the same order Postgres fired them (BEFORE triggers alphabetically by name). */
final class Hooks
{
    private const STAFF_SOURCE = 'staff';

    public static function before(string $table, string $op, ?array $old, array &$new): void
    {
        match ($table) {
            'orders' => $op === 'insert' ? self::ordersBeforeInsert($new) : ($op === 'update' ? self::ordersBeforeUpdate($old, $new) : self::ordersBeforeDelete($old)),
            'purchase_notification_settings', 'purchase_notification_entries' => $op !== 'delete' ? self::validatePurchaseNotification($table, $new) : null,
            'reseller_tutorials' => $op !== 'delete' ? self::validateTutorial($new) : null,
            'order_items' => $op === 'insert' ? self::orderItemCosts($new) : ($op === 'update' ? self::orderItemStockFollows($old, $new) : null),
            'courier_tracking_events', 'inventory_movements' => $op !== 'insert' ? throw new DomainException('History records cannot be changed or deleted') : null,
            'order_events' => $op === 'update' || ($op === 'delete' && ($old['order_id'] ?? null) !== Ctx::get('app.purging_order'))
                ? throw new DomainException('History records cannot be changed or deleted') : null,
            default => null,
        };
    }

    /**
     * Purchase cost is staff-only, so the shop cannot read it. The cost snapshot on a new order line
     * (cost_price, extra_cost) therefore comes from the product here, unless staff entered it themselves.
     */
    private static function orderItemCosts(array &$n): void
    {
        if (empty($n['product_id'])) {
            return;
        }
        $staff = Ctx::access()->isStaff();
        if ($staff && ($n['cost_price'] ?? null) !== null && array_key_exists('extra_cost', $n) && $n['extra_cost'] !== null) {
            return;
        }
        $p = DB::table('products')->where('id', $n['product_id'])->first(['cost_price', 'extra_cost']);
        if (! $p) {
            return;
        }
        if (! $staff || ($n['cost_price'] ?? null) === null) { $n['cost_price'] = $p->cost_price; }
        if (! $staff || ($n['extra_cost'] ?? null) === null) { $n['extra_cost'] = $p->extra_cost; }
    }

    /** Staff changed a line's quantity and moved its stock themselves: the units the line holds follow the quantity. */
    private static function orderItemStockFollows(?array $o, array &$n): void
    {
        if ($o && ($o['stock_taken_qty'] ?? null) !== null && (int) ($n['quantity'] ?? 0) !== (int) $o['quantity']) {
            $n['stock_taken_qty'] = (int) $n['quantity'];
        }
    }

    public static function after(string $table, string $op, ?array $old, array $new): void
    {
        match ($table) {
            'orders' => $op === 'delete' ? null : (function () use ($op, $old, $new) {
                OrderService::logChanges($op, $old, $new);
                if ($op === 'update') { \App\Services\OrderStock::onOrderChange($old, $new); }
            })(),
            'order_items' => $op === 'insert' ? \App\Services\OrderStock::takeForItem($new) : null,
            'product_variants' => $op === 'update' ? self::logVariantStock($old, $new) : null,
            'courier_tracking_events' => $op === 'insert' ? self::importCourierNote($new) : null,
            // Branding saved → refresh the real /favicon.ico file in the web root.
            'site_settings' => ($new['key'] ?? null) === 'site_info' ? \Illuminate\Support\Facades\DB::afterCommit(fn () => \App\Services\Favicon::publish()) : null,
            default => null,
        };
    }

    // ------------------------------------------------------------------ orders
    private static function validateLifecycle(array $n): void
    {
        $f = $n['fulfillment_status'] ?? 'none';
        $p = $n['pickup_status'] ?? 'none';
        $r = $n['return_status'] ?? 'none';
        $c = $n['courier_status'] ?? null;
        if (! in_array($f, ['none', 'ready_to_ship', 'label_created'], true)) { throw new DomainException("Invalid fulfillment status $f"); }
        if (! in_array($p, ['none', 'requested', 'picked_up'], true)) { throw new DomainException("Invalid pickup status $p"); }
        if (! in_array($r, ['none', 'expected', 'in_transit', 'returned_to_merchant', 'inspection_pending', 'inspected', 'restocked', 'damaged', 'missing_item', 'disputed'], true)) { throw new DomainException("Invalid return status $r"); }
        if ($c !== null && ! in_array($c, ['booked', 'picked_up', 'in_transit', 'out_for_delivery', 'delivery_pending', 'hold', 'delivered', 'partial_delivered', 'delivery_failed', 'customer_refused', 'return_initiated', 'return_in_transit', 'returned_to_merchant', 'cancelled', 'unknown'], true)) {
            throw new DomainException("Invalid courier status $c");
        }
    }

    private static function ordersBeforeInsert(array &$n): void
    {
        // Where the order came from (Zabely parity): staff orders keep the channel staff picked; shop orders are
        // worked out from the ad link's tags the shop sent (cleaned here, never trusted as given).
        if (Ctx::access()->isStaff()) {
            if (isset($n['src_channel']) && ! in_array($n['src_channel'], \App\Services\OrderSource::ALL, true)) { $n['src_channel'] = 'manual'; }
        } else {
            $n = array_merge($n, \App\Services\OrderSource::fromOrderColumns($n));
        }
        if (! empty($n['reseller_id']) && ($n['src_channel'] ?? 'direct') === 'direct') { $n['src_channel'] = 'reseller'; }
        if (! empty($n['coupon_id']) && empty($n['reseller_id']) && ! Ctx::access()->isStaff()) {
            \App\Functions\Coupons::redeem($n);
        }
        // trg_reseller_order_wallet_ins
        if (! empty($n['reseller_id'])) {
            $status = $n['status'] ?? 'pending';
            // Own courier: the reseller collects the customer's money, so there is no profit to pay out.
            if (! in_array($status, ['cancelled', 'returned'], true) && ($n['courier_source'] ?? null) !== 'reseller') {
                self::adjustReseller($n['reseller_id'], ['pending_balance' => (float) ($n['reseller_profit'] ?? 0)], log: self::orderLog('order_pending', $n));
                $n['reseller_profit_state'] = 'pending';
            }
        }
        self::validateLifecycle($n);
    }

    private static function ordersBeforeUpdate(array $o, array &$n): void
    {
        self::lifecycleGuard($o, $n);
        self::selfBookedLifecycle($o, $n);
        // orders_clear_hold
        if (($n['status'] ?? null) !== 'pending' && ! empty($n['is_on_hold'])) {
            $n['is_on_hold'] = 0; $n['hold_reason'] = null; $n['held_at'] = null; $n['held_by_name'] = null;
        }
        self::resellerAdvanceProfit($o, $n);
        self::resellerWalletUpdate($o, $n);
        self::resellerDeliveryPrepaidRefund($o, $n);
        self::resellerProductPrepaidRefund($o, $n);
        self::resellerAdvancePrepaidRefund($o, $n);
        self::validateLifecycle($n);
    }

    /**
     * A parcel the reseller booked with their own courier: once staff confirm it, it waits for handover (no booking
     * by us), and a cancel or return never expects goods back here — the courier returns them to the reseller.
     */
    private static function selfBookedLifecycle(array $o, array &$n): void
    {
        if (empty($n['courier_self_booked'])) {
            return;
        }
        if ($n['status'] === 'confirmed' && $o['status'] === 'pending' && ($n['fulfillment_status'] ?? 'none') === 'none') {
            $n['fulfillment_status'] = 'label_created';
            $n['label_created_at'] = $n['label_created_at'] ?? Ctx::now();
            $n['pickup_status'] = 'requested';
            $n['pickup_requested_at'] = $n['pickup_requested_at'] ?? Ctx::now();
        }
        if (in_array($n['status'], ['cancelled', 'returned'], true) && ($n['return_status'] ?? 'none') === 'expected') {
            $n['return_status'] = 'none';
        }
    }

    private static function lifecycleGuard(array $o, array &$n): void
    {
        $uid = Ctx::uid();
        $a = Ctx::access();
        if (Writer::distinct($n['status'], $o['status'])) {
            if (! OrderService::transitionAllowed($o['status'], $n['status'], $uid === null)) {
                throw new DomainException("Order {$o['order_number']} cannot move from \"{$o['status']}\" to \"{$n['status']}\"");
            }
            if ($uid !== null && ! ($a->hasPermission('orders.status_update')
                || ($n['status'] === 'confirmed' && $a->hasPermission('orders.confirm'))
                || ($n['status'] === 'shipped' && $n['pickup_status'] === 'picked_up' && $n['pickup_source'] === 'staff' && $a->hasPermission('orders.pickup_confirm')))) {
                throw new DomainException('You do not have permission to change order status', '42501');
            }
            if ($o['status'] === 'shipped' && $n['status'] === 'confirmed' && $o['pickup_status'] === 'picked_up') {
                throw new DomainException("Order {$o['order_number']} was already picked up by the courier; it cannot go back to confirmed");
            }
            if ($n['status'] === 'cancelled' && $n['pickup_status'] === 'picked_up' && $n['return_status'] === 'none') { $n['return_status'] = 'expected'; }
            if ($n['status'] === 'returned' && $n['return_status'] === 'none') { $n['return_status'] = 'expected'; }
            if ($n['status'] === 'delivered' && $n['pickup_status'] !== 'picked_up') { $n['pickup_status'] = 'picked_up'; $n['pickup_source'] = 'delivery'; }
            // Finance: delivered orders count on the day they were delivered; a delivery undone (returned) keeps its date for the record.
            if ($n['status'] === 'delivered' && empty($n['delivered_at'])) { $n['delivered_at'] = Ctx::now(); }
        }
        if ($n['consignment_id'] !== null && $o['consignment_id'] === null) {
            if ($n['fulfillment_status'] !== 'label_created') { $n['fulfillment_status'] = 'label_created'; }
            $n['label_created_at'] = $n['label_created_at'] ?? Ctx::now();
            if ($n['pickup_status'] === 'none') { $n['pickup_status'] = 'requested'; $n['pickup_requested_at'] = $n['pickup_requested_at'] ?? Ctx::now(); }
        }
        if ($n['pickup_status'] === 'picked_up' && $o['pickup_status'] !== 'picked_up' && ! in_array($n['status'], ['shipped', 'delivered', 'returned', 'cancelled'], true)) {
            throw new DomainException("Order {$o['order_number']} must be shipped before it can be marked as picked up");
        }
        foreach (['status', 'fulfillment_status', 'pickup_status', 'courier_status', 'return_status', 'tracking_code', 'consignment_id', 'courier_id'] as $c) {
            if (Writer::distinct($n[$c], $o[$c])) { $n['last_activity_at'] = Ctx::now(); break; }
        }
    }

    private static function orderLog(string $type, array $n): array
    {
        return ['type' => $type, 'order_id' => $n['id'] ?? null, 'order_number' => $n['order_number'] ?? null];
    }

    private static function resellerWalletUpdate(array $o, array &$n): void
    {
        if (empty($n['reseller_id'])) {
            return;
        }
        $p = (float) ($n['reseller_profit'] ?? 0);
        $st = $n['status'];
        $old = $o['reseller_profit_state'] ?? null;
        if (($n['courier_source'] ?? null) === 'reseller' && $old !== 'credited') {
            // Orders placed before this rule may still hold a pending amount: release it without paying it.
            if ($old === 'pending') {
                if (in_array($st, ['delivered', 'cancelled', 'returned'], true)) {
                    self::adjustReseller($n['reseller_id'], ['pending_balance' => -(float) ($o['reseller_profit'] ?? 0)], floorPending: true, log: self::orderLog('order_void', $n) + ['note' => 'Own courier: you collected this money yourself']);
                    $n['reseller_profit_state'] = 'none';
                } elseif ($p !== (float) ($o['reseller_profit'] ?? 0)) {
                    self::adjustReseller($n['reseller_id'], ['pending_balance' => $p - (float) ($o['reseller_profit'] ?? 0)], floorPending: true, log: self::orderLog('order_change', $n));
                }
            }
            return;
        }
        if ($st === 'delivered' && $old === 'pending') {
            self::adjustReseller($n['reseller_id'], ['pending_balance' => -$p, 'wallet_balance' => $p], floorPending: true, log: self::orderLog('order_credit', $n));
            $n['reseller_profit_state'] = 'credited';
        } elseif (in_array($st, ['cancelled', 'returned'], true) && $old === 'pending') {
            self::adjustReseller($n['reseller_id'], ['pending_balance' => -$p], floorPending: true, log: self::orderLog('order_void', $n));
            $n['reseller_profit_state'] = 'void';
        } elseif (in_array($st, ['cancelled', 'returned'], true) && $old === 'credited') {
            self::adjustReseller($n['reseller_id'], ['wallet_balance' => -$p], log: self::orderLog('order_clawback', $n));
            $n['reseller_profit_state'] = 'void';
        } elseif (! in_array($st, ['cancelled', 'returned', 'delivered'], true) && $old === 'void') {
            self::adjustReseller($n['reseller_id'], ['pending_balance' => $p], log: self::orderLog('order_pending', $n));
            $n['reseller_profit_state'] = 'pending';
        } elseif (in_array($old, ['pending', 'credited'], true)) {
            // No lifecycle transition this update, but reseller_profit itself may have changed
            // (e.g. admin added an item to the order via AddOrderItemModal) — top up or claw back
            // whichever bucket currently holds this reseller's profit for this order.
            $delta = $p - (float) ($o['reseller_profit'] ?? 0);
            if ($delta !== 0.0) {
                $bucket = $old === 'pending' ? 'pending_balance' : 'wallet_balance';
                self::adjustReseller($n['reseller_id'], [$bucket => $delta], floorPending: $old === 'pending', log: self::orderLog('order_change', $n));
            }
        }
    }

    /**
     * Refunds a reseller's prepaid delivery-charge reservation back to prepaid_balance when an
     * order is cancelled/returned before the courier has picked it up. Once shipped (picked up by
     * the courier), the reservation stays spent — the delivery has already happened/been attempted.
     * Guarded by reseller_delivery_refunded_at so it only ever fires once per order.
     */
    private static function resellerDeliveryPrepaidRefund(array $o, array &$n): void
    {
        if (empty($n['reseller_id'])) {
            return;
        }
        $amount = (float) ($o['reseller_delivery_prepaid'] ?? 0);
        if ($amount <= 0 || ! empty($o['reseller_delivery_refunded_at'])) {
            return;
        }
        $st = $n['status'];
        $wasDispatched = in_array($o['pickup_status'] ?? 'none', ['requested', 'picked_up'], true);
        if (in_array($st, ['cancelled', 'returned'], true) && ! $wasDispatched) {
            self::adjustReseller($n['reseller_id'], ['prepaid_balance' => $amount], log: self::orderLog('prepaid_refund', $n));
            $n['reseller_delivery_refunded_at'] = Ctx::now();
        }
    }

    /**
     * Phase 8 (white-label courier) mirror of resellerDeliveryPrepaidRefund(): when a reseller
     * ships through their own courier (rule খ), the FULL product cost is reserved upfront instead
     * of the delivery charge. Refunds it back to prepaid_balance if cancelled/returned before the
     * reseller's own courier has picked it up; once dispatched, the reservation stays spent.
     */
    private static function resellerProductPrepaidRefund(array $o, array &$n): void
    {
        if (empty($n['reseller_id'])) {
            return;
        }
        $amount = (float) ($o['reseller_product_prepaid'] ?? 0);
        if ($amount <= 0 || ! empty($o['reseller_product_prepaid_refunded_at'])) {
            return;
        }
        $st = $n['status'];
        // Self-booked parcels stay refundable until we actually hand them over.
        $wasDispatched = empty($o['courier_self_booked']) ? in_array($o['pickup_status'] ?? 'none', ['requested', 'picked_up'], true)
            : (($o['pickup_status'] ?? 'none') === 'picked_up' || in_array($o['status'], ['shipped', 'delivered', 'returned'], true));
        if (in_array($st, ['cancelled', 'returned'], true) && ! $wasDispatched) {
            self::adjustReseller($n['reseller_id'], ['prepaid_balance' => $amount], log: self::orderLog('prepaid_refund', $n));
            $n['reseller_product_prepaid_refunded_at'] = Ctx::now();
        }
    }

    /**
     * Website orders with a customer advance: when staff change the items (sale, cost or packaging), the profit
     * Aziz Bazar credits on delivery stays "profit − advance the reseller already holds + what was held from prepaid",
     * so a screen that recalculates the plain profit can never pay the advance out a second time.
     */
    private static function resellerAdvanceProfit(array $o, array &$n): void
    {
        $paid = (float) ($n['reseller_customer_paid'] ?? $o['reseller_customer_paid'] ?? 0);
        if (empty($n['reseller_id']) || $paid <= 0 || ($n['courier_source'] ?? $o['courier_source'] ?? null) === 'reseller') {
            return;
        }
        $changed = false;
        foreach (['reseller_sale_amount', 'reseller_base_amount', 'reseller_packaging_cost', 'reseller_profit'] as $c) {
            if (array_key_exists($c, $n) && Writer::distinct($n[$c], $o[$c] ?? null)) { $changed = true; }
        }
        if (! $changed) {
            return;
        }
        $gross = (float) ($n['reseller_sale_amount'] ?? 0) - (float) ($n['reseller_base_amount'] ?? 0) - (float) ($n['reseller_packaging_cost'] ?? 0);
        $n['reseller_profit'] = round(max(0.0, $gross - $paid + (float) ($n['reseller_advance_prepaid'] ?? 0)), 6);
    }

    /**
     * Website orders where the customer already paid the reseller more than the reseller's profit: the gap was held
     * from prepaid (reseller_advance_prepaid). If the order is cancelled or returned the courier collected nothing for
     * Aziz Bazar and the goods come back, so the hold goes back to prepaid (the reseller refunds their customer).
     * On delivery it stays spent: it is Aziz Bazar's share that the courier did not collect. Fires once.
     */
    private static function resellerAdvancePrepaidRefund(array $o, array &$n): void
    {
        if (empty($n['reseller_id'])) {
            return;
        }
        $amount = (float) ($o['reseller_advance_prepaid'] ?? 0);
        if ($amount <= 0 || ! empty($o['reseller_advance_refunded_at'])) {
            return;
        }
        if (in_array($n['status'], ['cancelled', 'returned'], true)) {
            self::adjustReseller($n['reseller_id'], ['prepaid_balance' => $amount], log: self::orderLog('prepaid_refund', $n) + ['note' => 'Customer-advance hold given back']);
            $n['reseller_advance_refunded_at'] = Ctx::now();
        }
    }

    /**
     * Wallet math in one place. pending_balance never goes below 0 on release (GREATEST(...,0)).
     * Every change is written to reseller_wallet_transactions (the ledger the admin and reseller see):
     * $log = ['type' => …, 'order_id' => …, 'order_number' => …, 'withdrawal_id' => …, 'note' => …].
     */
    public static function adjustReseller(string $resellerId, array $delta, bool $floorPending = false, ?array $log = null): void
    {
        $r = DB::table('resellers')->where('id', $resellerId)->lockForUpdate()->first();
        if (! $r) {
            return;
        }
        $upd = [];
        foreach ($delta as $col => $d) {
            $v = (float) $r->{$col} + $d;
            if ($floorPending && $col === 'pending_balance') {
                $v = max($v, 0);
            }
            $upd[$col] = round($v, 6);
        }
        DB::table('resellers')->where('id', $resellerId)->update($upd);
        $buckets = ['wallet_balance' => 'wallet', 'pending_balance' => 'pending', 'prepaid_balance' => 'prepaid', 'total_withdrawn' => 'withdrawn'];
        foreach ($upd as $col => $v) {
            $moved = round($v - (float) $r->{$col}, 6);
            if (abs($moved) < 0.000001 || ! isset($buckets[$col])) {
                continue;
            }
            self::ledger($resellerId, $buckets[$col], (string) ($log['type'] ?? 'other'), $moved, $v, $log);
        }

        // Credit: money that lands in the profit wallet or prepaid repays any credit used first.
        $used = round((float) ($r->credit_used ?? 0), 6);
        if ($used > 0 && empty($log['no_repay'])) {
            $after = $upd;
            foreach (['wallet_balance', 'prepaid_balance'] as $col) {
                if (! isset($upd[$col]) || $used <= 0) {
                    continue;
                }
                $gain = $upd[$col] - (float) $r->{$col};
                $pay = round(min($used, $gain, $after[$col]), 6);
                if ($pay <= 0) {
                    continue;
                }
                $used = round($used - $pay, 6);
                $after[$col] = round($after[$col] - $pay, 6);
                DB::table('resellers')->where('id', $resellerId)->update([$col => $after[$col], 'credit_used' => $used] + ($used <= 0 ? ['credit_due_at' => null] : []));
                $note = 'Credit repaid' . (isset($log['order_number']) ? ' from order ' . $log['order_number'] : '');
                self::ledger($resellerId, $buckets[$col], 'credit_repay', -$pay, $after[$col], ['note' => $note] + $log);
                self::ledger($resellerId, 'credit', 'credit_repay', -$pay, $used, ['note' => $note] + $log);
                $upd[$col] = $after[$col];
            }
        }

        // Low prepaid alert: once, when prepaid drops below the reseller's own threshold.
        $th = $r->low_balance_alert ?? null;
        if ($th !== null && isset($upd['prepaid_balance']) && (float) $r->prepaid_balance >= (float) $th && $upd['prepaid_balance'] < (float) $th) {
            $left = $upd['prepaid_balance'];
            DB::afterCommit(fn () => \App\Services\ResellerNotify::send($resellerId, 'Aziz Bazar: আপনার প্রিপেইড ব্যালেন্স কমে ' . \App\Services\ResellerNotify::taka($left) . ' হয়েছে। অর্ডার চালু রাখতে টপ আপ করুন।'));
        }
    }

    /** One row of the reseller money ledger (reseller_wallet_transactions). */
    public static function ledger(string $resellerId, string $bucket, string $type, float $amount, float $after, ?array $log = null): void
    {
        $uid = Ctx::uid();
        DB::table('reseller_wallet_transactions')->insert([
            'id' => (string) Str::uuid(), 'reseller_id' => $resellerId, 'bucket' => $bucket, 'type' => mb_substr($type, 0, 40),
            'amount' => round($amount, 6), 'balance_after' => round($after, 6), 'order_id' => $log['order_id'] ?? null,
            'order_number' => isset($log['order_number']) ? mb_substr((string) $log['order_number'], 0, 60) : null,
            'withdrawal_id' => $log['withdrawal_id'] ?? null, 'note' => isset($log['note']) ? mb_substr((string) $log['note'], 0, 500) : null,
            'actor_id' => $uid, 'actor_name' => $uid ? Ctx::actorName() : null, 'created_at' => Ctx::now(),
        ]);
    }

    private static function ordersBeforeDelete(array $o): void
    {
        $uid = Ctx::uid();
        if ($uid !== null && ! Ctx::access()->hasPermission('orders.delete')) {
            throw new DomainException('You do not have permission to delete orders', '42501');
        }
        if ($o['status'] !== 'abandoned') {
            if (empty($o['is_deleted'])) {
                throw new DomainException("Move order {$o['order_number']} to Trash before deleting it permanently", '42501');
            }
            $id = $o['id'];
            if (! in_array($o['status'], ['pending', 'cancelled'], true)
                || DB::table('payments')->where('order_id', $id)->exists()
                || DB::table('inventory_movements')->where('source_order_id', $id)->exists()
                || DB::table('order_returns')->where('order_id', $id)->exists()
                || DB::table('courier_tracking_events')->where('order_id', $id)->exists()
                || DB::table('pickup_batch_items')->where('order_id', $id)->exists()) {
                throw new DomainException("Order {$o['order_number']} has payment, courier, return or stock history, so it stays in Trash", '42501');
            }
        }
        DB::table('order_courier_notes')->where('order_id', $o['id'])->delete();
        DB::table('sms_logs')->where('order_id', $o['id'])->update(['order_id' => null]);
        DB::table('webhook_logs')->where('order_id', $o['id'])->update(['order_id' => null]);
        DB::table('abandoned_checkouts')->where('converted_order_id', $o['id'])->update(['converted_order_id' => null]);
        Ctx::set('app.purging_order', $o['id']);
    }

    // ------------------------------------------------------------------ others
    private static function logVariantStock(array $o, array $n): void
    {
        if (Writer::distinct($n['stock'], $o['stock']) && Ctx::get('app.inventory_managed') !== '1') {
            $uid = Ctx::uid();
            DB::table('inventory_movements')->insert([
                'id' => (string) Str::uuid(), 'product_id' => $n['product_id'], 'variant_id' => $n['id'],
                'quantity' => $n['stock'] - $o['stock'], 'stock_bucket' => 'saleable', 'action' => 'stock_change',
                'stock_before' => $o['stock'], 'stock_after' => $n['stock'], 'idempotency_key' => 'auto:' . Str::uuid(),
                'actor_id' => $uid, 'actor_name' => $uid ? Ctx::actorName() : null,
            ]);
        }
    }

    private static function importCourierNote(array $e): void
    {
        $msg = trim((string) ($e['message'] ?? ''));
        if (in_array($e['source'], ['webhook', 'sync'], true) && $msg !== '') {
            $payload = is_string($e['raw_payload'] ?? null) ? json_decode($e['raw_payload'], true) : ($e['raw_payload'] ?? null);
            $hasTs = is_array($payload) && (isset($payload['timestamp']) || isset($payload['updated_at']));
            if (! DB::table('order_courier_notes')->where('provider_event_id', $e['id'])->exists()) {
                DB::table('order_courier_notes')->insert([
                    'id' => (string) Str::uuid(), 'order_id' => $e['order_id'], 'source' => 'courier', 'note' => mb_substr($msg, 0, 1000),
                    'courier_status' => $e['raw_status'], 'requires_follow_up' => in_array($e['normalized_status'], ['hold', 'delivery_failed', 'customer_refused'], true) ? 1 : 0,
                    'provider_event_id' => $e['id'], 'provider' => $e['provider'], 'occurred_at' => $hasTs ? $e['event_at'] : null,
                    'created_by_name' => $e['provider'] . ' update',
                ]);
            }
            OrderService::logEvent($e['order_id'], 'courier_note', 'note', null, null, null, mb_substr($e['message'], 0, 1000), ['provider_event_id' => $e['id'], 'source' => $e['source']]);
            OrderService::refreshException($e['order_id']);
        }
    }

    private static function validatePurchaseNotification(string $table, array &$n): void
    {
        if ($table === 'purchase_notification_settings') {
            if (! in_array($n['mode'] ?? null, ['real', 'demo', 'mixed'], true)) { throw new DomainException('Invalid mode'); }
            if (! in_array($n['position'] ?? null, ['bottom-left', 'bottom-right'], true)) { throw new DomainException('Invalid position'); }
            $rng = fn ($k, $a, $b, $msg) => ($n[$k] >= $a && $n[$k] <= $b) ?: throw new DomainException($msg);
            $rng('display_seconds', 3, 20, 'Display time must be 3–20 seconds');
            $rng('initial_delay_seconds', 0, 300, 'Initial delay must be 0–300 seconds');
            $rng('interval_seconds', 10, 600, 'Interval must be 10–600 seconds');
            $rng('max_per_session', 1, 30, 'Max per session must be 1–30');
            $rng('real_lookback_days', 1, 60, 'Look-back must be 1–60 days');
            $rs = is_string($n['real_statuses'] ?? null) ? json_decode($n['real_statuses'], true) : ($n['real_statuses'] ?? []);
            if (! is_array($rs) || count($rs) === 0 || array_diff($rs, ['confirmed', 'shipped', 'delivered'])) {
                throw new DomainException('Real-order statuses must be confirmed, shipped or delivered');
            }
            $pt = is_string($n['page_targets'] ?? null) ? json_decode($n['page_targets'], true) : ($n['page_targets'] ?? []);
            $pt = is_array($pt) ? $pt : [];
            if (count($pt) > 20) { throw new DomainException('Page targets must be paths like /shop'); }
            foreach ($pt as $p) {
                if (! preg_match('#^/[A-Za-z0-9/_-]{0,80}$#', (string) $p)) { throw new DomainException('Page targets must be paths like /shop'); }
            }
            $n['updated_at'] = Ctx::now();
            $n['updated_by'] = Ctx::uid();
        } else {
            $clean = fn ($v) => trim(preg_replace('/[<>]/', '', (string) ($v ?? '')));
            $dn = $clean($n['display_name'] ?? '');
            $n['display_name'] = $dn === '' ? 'Highlight' : $dn;
            $loc = $clean($n['location'] ?? '');
            $n['location'] = $loc === '' ? null : $loc;
            if (mb_strlen($n['display_name']) > 40) { throw new DomainException('Label must be at most 40 characters'); }
            if (mb_strlen($n['location'] ?? '') > 40) { throw new DomainException('Location must be at most 40 characters'); }
            $n['updated_at'] = Ctx::now();
        }
    }

    private static function validateTutorial(array &$n): void
    {
        $n['title'] = trim((string) $n['title']);
        if (mb_strlen($n['title']) < 1 || mb_strlen($n['title']) > 160) { throw new DomainException('Title must contain 1 to 160 characters'); }
        if (! preg_match('/^[A-Za-z0-9_-]{11}$/', (string) $n['youtube_video_id'])) { throw new DomainException('Invalid YouTube video'); }
        if ((int) $n['sort_order'] < 0) { throw new DomainException('Lesson order cannot be negative'); }
    }
}
