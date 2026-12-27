<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Domain\OrderService;
use App\Domain\Writer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Change an order's items from the quick edit popup (Zabely parity): quantity, price, remove.
 * Only before the courier is booked (Pending / Confirmed, no consignment). Stock follows the change
 * (Aziz Bazar takes stock off when the order is placed), and the order's subtotal and total are recalculated.
 * Reseller orders are refused: their selling price and the reseller's profit are set by the reseller's order.
 */
final class OrderItemRpc
{
    private static function fail(string $m): never
    {
        throw new DomainException($m);
    }

    /** @return array{0: object, 1: object} order, item (both locked) */
    private static function load(array $a, string $itemKey): array
    {
        Ctx::require('orders.edit');
        $orderId = (string) ($a['_order_id'] ?? '');
        $o = Str::isUuid($orderId) ? DB::table('orders')->where('id', $orderId)->lockForUpdate()->first() : null;
        if (! $o || $o->is_deleted) { self::fail('Order unavailable'); }
        if (! in_array($o->status, ['pending', 'confirmed'], true) || $o->consignment_id) { self::fail('Items can only be changed before the courier is booked'); }
        if ($o->reseller_id) { self::fail('Reseller orders keep the items the reseller ordered'); }
        $id = (string) ($a[$itemKey] ?? '');
        $it = Str::isUuid($id) ? DB::table('order_items')->where('id', $id)->where('order_id', $o->id)->lockForUpdate()->first() : null;
        if (! $it) { self::fail('Item not found'); }
        return [$o, $it];
    }

    private static function moveStock(object $it, int $delta, object $o): void
    {
        if ($delta === 0 || ! $it->product_id) { return; }
        $vid = OrderRpc::matchVariant($it);
        if (! $vid) { return; }
        $v = DB::table('product_variants')->where('id', $vid)->lockForUpdate()->first();
        if ($delta < 0 && (int) $v->stock < -$delta) { self::fail("Only {$v->stock} in stock"); }
        Writer::update('product_variants', ['id' => $v->id], ['stock' => max(0, (int) $v->stock + $delta)]);
    }

    private static function totals(object $o): array
    {
        $sub = (float) DB::table('order_items')->where('order_id', $o->id)->sum('total');
        $total = max(0.0, $sub + (float) $o->shipping_cost - (float) ($o->discount_amount ?? 0));
        $row = Writer::update('orders', ['id' => $o->id], ['subtotal' => round($sub, 2), 'total' => round($total, 2)]);
        $n = fn ($v) => (float) $v == (int) (float) $v ? (int) (float) $v : round((float) $v, 2);
        return ['subtotal' => $n($row['subtotal']), 'total' => $n($row['total'])];
    }

    public static function admin_update_order_item_quantity(array $a): mixed
    {
        [$o, $it] = self::load($a, '_item_key');
        $q = $a['_quantity'] ?? null;
        $q = is_int($q) || (is_string($q) && ctype_digit($q)) ? (int) $q : 0;
        if ($q < 1 || $q > 1000) { self::fail('Invalid quantity'); }
        if ($q === (int) $it->quantity) { return self::totals($o); }
        self::moveStock($it, (int) $it->quantity - $q, $o);
        DB::table('order_items')->where('id', $it->id)->update(['quantity' => $q, 'total' => round((float) $it->product_price * $q, 2)]
            + ($it->stock_taken_qty !== null ? ['stock_taken_qty' => $q] : []));
        OrderService::logEvent($o->id, 'item_quantity_changed', 'quantity', (string) $it->quantity, (string) $q, null, $it->product_name);
        return self::totals($o);
    }

    public static function admin_update_order_item_price(array $a): mixed
    {
        [$o, $it] = self::load($a, '_item_id');
        $p = $a['_price'] ?? null;
        if (! is_numeric($p) || (float) $p < 0 || (float) $p > 10_000_000) { self::fail('Invalid price'); }
        $p = round((float) $p, 2);
        DB::table('order_items')->where('id', $it->id)->update(['product_price' => $p, 'total' => round($p * (int) $it->quantity, 2)]);
        OrderService::logEvent($o->id, 'item_price_changed', 'product_price', (string) $it->product_price, (string) $p, null, $it->product_name);
        return self::totals($o);
    }

    public static function admin_remove_order_item(array $a): mixed
    {
        [$o, $it] = self::load($a, '_item_id');
        if (DB::table('order_items')->where('order_id', $o->id)->count() <= 1) { self::fail('An order needs at least one item'); }
        self::moveStock($it, (int) $it->quantity, $o);
        DB::table('order_items')->where('id', $it->id)->delete();
        OrderService::logEvent($o->id, 'item_removed', null, $it->product_name . ' x' . $it->quantity, null, null, null);
        return self::totals($o);
    }
}
