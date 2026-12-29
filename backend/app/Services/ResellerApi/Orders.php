<?php

namespace App\Services\ResellerApi;

use App\Domain\Rpc\ResellerSelfRpc;
use Illuminate\Support\Facades\DB;

/** Reseller orders as served to resellers' websites (API responses and webhook payloads). */
final class Orders
{
    /** Stable stage names for integrations (same buckets as the admin and reseller orders pages). */
    public const STAGES = ['pending_confirmation', 'on_hold', 'ready_to_ship', 'pickup_pending', 'in_transit', 'delivery_pending', 'delivered', 'return_in_transit', 'returned', 'cancelled'];

    private static function iso($t): ?string
    {
        if (! $t) { return null; }
        try { return \Carbon\CarbonImmutable::parse($t, 'UTC')->utc()->format('Y-m-d\TH:i:s\Z'); } catch (\Throwable) { return null; }
    }

    private static function n($v): float
    {
        return round((float) $v, 2);
    }

    public static function stage(array $o): string
    {
        $b = ResellerSelfRpc::nextStep($o)['bucket'];
        if ($b !== 'all') { return $b; }
        // Not in a lifecycle bucket yet (e.g. older rows without courier fields): map the raw status.
        return match ((string) $o['status']) {
            'pending' => 'pending_confirmation',
            'shipped' => 'in_transit',
            'delivered', 'cancelled', 'returned' => (string) $o['status'],
            default => 'confirmed',
        };
    }

    /** Short "what happens next" text, as shown in the reseller panel. */
    public static function nextStep(array $o): string
    {
        return ResellerSelfRpc::nextStep($o)['text'];
    }

    /**
     * @param list<array<string,mixed>> $orders raw order rows (arrays)
     * @return list<array<string,mixed>>
     */
    public static function present(array $orders): array
    {
        if (! $orders) { return []; }
        $ids = array_column($orders, 'id');
        $items = DB::table('order_items')->whereIn('order_id', $ids)->get(['order_id', 'product_id', 'product_name', 'product_price', 'quantity', 'size', 'color', 'stock_variant_id'])->groupBy('order_id');
        $notes = DB::table('order_courier_notes')->whereIn('order_id', $ids)
            ->where(fn ($w) => $w->whereIn('source', ['reseller', 'reseller_rider'])->orWhere('visible_to_reseller', 1))
            ->orderBy('created_at')->get(['id', 'order_id', 'source', 'note', 'created_at'])->groupBy('order_id');
        $couriers = DB::table('couriers')->pluck('name', 'id');
        $out = [];
        foreach ($orders as $o) {
            $paid = (float) ($o['reseller_customer_paid'] ?? 0);
            $profitPaid = (float) ($o['reseller_profit'] ?? 0);
            $profit = $paid > 0 && ($o['courier_source'] ?? '') !== 'reseller' ? $profitPaid + $paid - (float) ($o['reseller_advance_prepaid'] ?? 0) : $profitPaid;
            $out[] = [
                'id' => $o['id'],
                'order_number' => $o['order_number'],
                'external_id' => $o['reseller_external_id'] ?? null,
                'source' => ['type' => $o['order_source'] ?? null, 'site' => $o['source_site'] ?? null, 'number' => $o['external_number'] ?? null],
                'status' => $o['status'],
                'stage' => self::stage($o),
                'next_step' => self::nextStep($o),
                'customer' => ['name' => $o['customer_name'], 'phone' => self::localPhone($o['customer_phone']), 'address' => $o['customer_address']],
                'shipping_zone' => $o['shipping_zone'],
                'items' => ($items[$o['id']] ?? collect())->map(fn ($i) => ['product_id' => $i->product_id, 'variant_id' => $i->stock_variant_id, 'name' => $i->product_name,
                    'size' => $i->size, 'color' => $i->color, 'quantity' => (int) $i->quantity, 'your_cost_each' => self::n($i->product_price)])->values()->all(),
                'money' => [
                    'customer_pays' => self::n($o['total']),
                    'items' => self::n($o['reseller_sale_amount'] ?? $o['subtotal']),
                    'delivery' => self::n($o['shipping_cost']),
                    'your_cost' => self::n($o['reseller_base_amount'] ?? 0),
                    'packaging' => self::n($o['reseller_packaging_cost'] ?? 0),
                    'customer_paid' => self::n($paid),
                    'courier_collects' => self::n(\App\Functions\Courier::collectAmount($o)),
                    'your_profit' => self::n($profit),
                    'paid_to_you_on_delivery' => self::n($profitPaid),
                    'profit_state' => $o['reseller_profit_state'] ?? 'pending',
                    'prepaid_reserved' => self::n((float) ($o['reseller_delivery_prepaid'] ?? 0) + (float) ($o['reseller_product_prepaid'] ?? 0) + (float) ($o['reseller_advance_prepaid'] ?? 0)),
                ],
                'courier' => [
                    'booked_by' => ! empty($o['courier_self_booked']) ? 'you' : 'aziz_bazar',
                    'name' => ! empty($o['courier_self_booked']) ? $o['external_courier'] : (($o['courier_source'] ?? '') === 'reseller' ? 'Your courier account' : ($couriers[$o['courier_id'] ?? ''] ?? null)),
                    'consignment_id' => $o['consignment_id'] ?? null,
                    'tracking_code' => $o['tracking_code'] ?? null,
                    'status' => $o['courier_status'] ?? null,
                    'updated_at' => self::iso($o['courier_status_at'] ?? null),
                ],
                'return_status' => ($o['return_status'] ?? 'none') ?: 'none',
                'cancel_reason' => $o['cancel_reason'] ?? null,
                'notes' => ($notes[$o['id']] ?? collect())->map(fn ($n) => ['id' => $n->id, 'from' => in_array($n->source, ['reseller', 'reseller_rider'], true) ? 'you' : 'aziz_bazar',
                    'for_rider' => $n->source === 'reseller_rider', 'text' => $n->note, 'created_at' => self::iso($n->created_at)])->values()->all(),
                'created_at' => self::iso($o['created_at']),
                'delivered_at' => self::iso($o['delivered_at'] ?? null),
                'updated_at' => self::iso($o['updated_at'] ?? $o['created_at']),
            ];
        }
        return $out;
    }

    /** SQL for the reseller's real profit on an order: what is credited on delivery plus a customer advance they already hold. */
    public const PROFIT_SQL = "(coalesce(reseller_profit, 0) + case when coalesce(courier_source, 'aziz_bazar') <> 'reseller' then coalesce(reseller_customer_paid, 0) - coalesce(reseller_advance_prepaid, 0) else 0 end)";

    /** The reseller's real profit on one order row (same rule as PROFIT_SQL). */
    public static function realProfit(array|object $o): float
    {
        $o = (array) $o;
        $p = (float) ($o['reseller_profit'] ?? 0);
        return ($o['courier_source'] ?? 'aziz_bazar') === 'reseller' ? $p : $p + (float) ($o['reseller_customer_paid'] ?? 0) - (float) ($o['reseller_advance_prepaid'] ?? 0);
    }

    public static function localPhone(?string $p): string
    {
        $d = preg_replace('/\D/', '', (string) $p);
        return strlen($d) >= 10 ? '0' . substr($d, -10) : (string) $p;
    }

    /** Fingerprint of everything a webhook subscriber cares about (stage, status, courier, money state). */
    public static function signature(array $o): string
    {
        return hash('sha256', implode('|', [$o['status'], self::stage($o), $o['return_status'] ?? '', $o['courier_status'] ?? '', $o['consignment_id'] ?? '',
            $o['tracking_code'] ?? '', $o['reseller_profit_state'] ?? '', $o['is_on_hold'] ?? '', $o['total'] ?? '']));
    }
}
