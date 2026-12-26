<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/**
 * Per-order money breakdown for the admin Orders list — "Items / Delivery / Cost / Courier / COD fee / Exp. profit",
 * matching the presentation Zabely's admin panel uses (ported Dec 2026 UI-parity pass).
 *
 * This is read-only reporting over data that already exists (order_items.cost_price, orders.courier_delivery_charge /
 * courier_return_charge / courier_charge_source, orders.shipping_cost, orders.advance_payment_*) plus one new
 * configurable estimate (site_settings key 'order_finance_config') for the courier fee when no real charge has been
 * recorded yet, and for the COD collection fee, which Aziz Bazar does not track a real per-order value for at all.
 * Nothing here is invented: the estimate defaults are plainly labelled as estimates in the UI, and are only ever
 * a placeholder for orders where the real courier charge isn't known yet (not yet shipped/settled).
 *
 * Deliberately NOT used by ManageResellers::placeOrder() or any reseller profit/wallet calculation — this is a
 * separate, additive admin-reporting view only. Reseller profit keeps using reseller_profit/reseller_base_amount/
 * reseller_sale_amount/reseller_packaging_cost exactly as before.
 */
final class OrderFinance
{
    public const CONFIG_KEY = 'order_finance_config';

    public const DEFAULTS = ['cod_fee_percent' => 1.0, 'estimate_inside_dhaka' => 120.0, 'estimate_outside_dhaka' => 150.0];

    public static function config(): array
    {
        $raw = DB::table('site_settings')->where('key', self::CONFIG_KEY)->value('value');
        $v = is_string($raw) ? (json_decode($raw, true) ?: []) : (is_array($raw) ? $raw : []);
        $out = self::DEFAULTS;
        foreach (self::DEFAULTS as $k => $d) {
            if (isset($v[$k]) && is_numeric($v[$k]) && (float) $v[$k] >= 0) {
                $out[$k] = (float) $v[$k];
            }
        }

        return $out;
    }

    /** Money breakdown for one already-loaded order row (array), plus its item cost sum. */
    public static function compute(array $o, float $goodsCost, array $cfg): array
    {
        $r = fn ($v) => round((float) $v, 2);
        $status = (string) ($o['status'] ?? 'pending');
        $ship = (float) ($o['shipping_cost'] ?? 0);
        $total = (float) ($o['total'] ?? 0);
        $items = max(0.0, $total - $ship);
        $outside = ($o['shipping_zone'] ?? '') !== 'inside_dhaka';

        $returned = $status === 'returned';
        $delivered = $status === 'delivered';
        $cancelled = in_array($status, ['cancelled', 'abandoned'], true);

        $knownCharge = $returned ? ($o['courier_return_charge'] ?? null) : ($o['courier_delivery_charge'] ?? null);
        $courierKnown = $knownCharge !== null;
        $courier = $courierKnown ? (float) $knownCharge : ($outside ? $cfg['estimate_outside_dhaka'] : $cfg['estimate_inside_dhaka']);

        $advancePaid = ($o['advance_payment_status'] ?? null) === 'paid' ? (float) ($o['advance_payment_amount'] ?? 0) : 0.0;
        $cash = max(0.0, $total - $advancePaid);
        $cod = ($cancelled || $returned) ? 0.0 : round(max(0.0, $cash - $courier) * $cfg['cod_fee_percent'] / 100, 2);

        if ($cancelled) {
            // Nothing shipped, nothing collected — no delivery/courier/COD cost either.
            $profit = null;
            $courier = 0.0;
            $cod = 0.0;
        } elseif ($returned) {
            // Goods come back (no sale, nothing collected from the customer), but the
            // round-trip courier charge is a real loss.
            $profit = $r(-($courier));
        } else {
            // Delivered or still in the pipeline: what it earns (or is expected to earn) once settled.
            $profit = $r($items + $ship - $goodsCost - $courier - $cod);
        }

        return [
            'items' => $r($items),
            'delivery' => $r($ship),
            'cost' => $r($goodsCost),
            'courier' => $r($courier),
            'courier_estimated' => ! $courierKnown && ! $cancelled,
            'cod_fee' => $r($cod),
            'profit' => $profit,
            'expected' => ! $delivered && ! $returned && ! $cancelled,
        ];
    }

    /**
     * Attach a 'money' breakdown to each order row (Orders list). Uses the same per-order rules as the
     * reports (FinanceReport::compute): real courier/COD charges when recorded, restocked return units
     * not counted as cost, and on reseller orders the reseller's profit is taken off Aziz Bazar's profit.
     */
    public static function attach(array $rows): array
    {
        if (! $rows) {
            return $rows;
        }
        $ids = array_column($rows, 'id');
        $fin = collect(FinanceReport::rows(fn ($q) => $q->whereIn('o.id', $ids)))->keyBy('id');
        foreach ($rows as &$row) {
            $f = $fin[$row['id']] ?? null;
            if (! $f) {
                continue;
            }
            $cancelled = in_array($row['status'] ?? '', ['cancelled', 'abandoned'], true);
            $row['money'] = [
                'items' => $f['kind'] === 'returned' ? round(max(0.0, (float) $f['total'] - (float) ($row['shipping_cost'] ?? 0)), 2) : $f['sales'],
                'delivery' => $f['kind'] === 'returned' ? round((float) ($row['shipping_cost'] ?? 0), 2) : $f['customer_shipping'],
                'cost' => round($f['goods_cost'] + $f['extra_cost'], 2),
                'courier' => $cancelled ? 0.0 : (float) ($f['courier_charge'] ?? 0),
                'courier_estimated' => ! $f['courier_charge_known'] && ! $cancelled,
                'cod_fee' => $cancelled ? 0.0 : $f['cod_charge'],
                'reseller' => $f['reseller_share'],
                'profit' => $cancelled ? null : $f['profit'],
                'expected' => $f['kind'] === 'pipeline' || (! $cancelled && $f['kind'] === 'other'),
            ];
            if ($f['kind'] === 'other' && ! $cancelled) {
                // Pending orders: what it should earn once delivered (same rule as the pipeline).
                $p = FinanceReport::compute(array_merge($row, ['status' => 'confirmed', 'goods' => $f['goods_cost'], 'extra' => $f['extra_cost'],
                    'missing_cost' => 0, 'delivered_at' => null, 'cod_collected' => null, 'cod_charge' => null]), self::config());
                $row['money']['courier'] = (float) $p['courier_charge'];
                $row['money']['cod_fee'] = $p['cod_charge'];
                $row['money']['reseller'] = $p['reseller_share'];
                $row['money']['profit'] = $p['profit'];
            }
        }

        return $rows;
    }
}
