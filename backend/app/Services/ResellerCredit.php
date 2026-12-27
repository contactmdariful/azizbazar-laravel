<?php

namespace App\Services;

use App\Domain\Hooks;
use Illuminate\Support\Facades\DB;

/**
 * Reseller credit line. Admin sets resellers.credit_limit; an order whose prepaid reservation is short
 * uses credit for the gap (ManageResellers::placeOrder). Credit is repaid automatically from the next
 * money that lands in the profit wallet or prepaid (Hooks::adjustReseller). Overdue credit pauses new orders.
 */
final class ResellerCredit
{
    public static function repayDays(): int
    {
        return max(1, (int) (DB::table('reseller_settings')->value('credit_repay_days') ?? 15));
    }

    /** Caller holds the reseller row lock (inside the order transaction). */
    public static function use(string $resellerId, float $amount, ?string $orderId, ?string $orderNumber): void
    {
        if ($amount <= 0) {
            return;
        }
        $r = DB::table('resellers')->where('id', $resellerId)->lockForUpdate()->first(['credit_used', 'credit_due_at']);
        $used = round((float) $r->credit_used + $amount, 6);
        DB::table('resellers')->where('id', $resellerId)->update(['credit_used' => $used,
            'credit_due_at' => $r->credit_due_at ?: now()->addDays(self::repayDays())->format('Y-m-d H:i:s.u')]);
        Hooks::ledger($resellerId, 'credit', 'credit_use', $amount, $used, ['order_id' => $orderId, 'order_number' => $orderNumber, 'note' => 'Prepaid was short — credit used for order ' . $orderNumber]);
    }
}
