<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Inventory page flow numbers (Zabely parity), on Aziz Bazar's order lifecycle.
 * Aziz Bazar takes units off the sellable stock when the order is placed, so:
 *   held       = units in Pending / Confirmed orders the courier has not picked up (still on the shelf)
 *   in_transit = units in Shipped orders (with the courier)
 *   returning  = units in returned parcels (or cancelled after pickup) not yet inspected back in
 */
final class StockRpc
{
    private const RETURN_DONE = ['inspected', 'restocked', 'damaged', 'missing_item', 'disputed'];

    private static function requireStaff(): void
    {
        if (! Ctx::access()->isStaff()) { throw new DomainException('Not authorized'); }
    }

    private static function scope($q, string $kind): void
    {
        $q->where('o.is_deleted', false);
        if ($kind === 'held') {
            $q->whereIn('o.status', ['pending', 'confirmed'])->where(fn ($w) => $w->whereNull('o.pickup_status')->orWhere('o.pickup_status', '<>', 'picked_up'));
        } elseif ($kind === 'in_transit') {
            $q->where('o.status', 'shipped');
        } else {
            $q->where(fn ($w) => $w->where('o.status', 'returned')->orWhere(fn ($x) => $x->where('o.status', 'cancelled')->where('o.pickup_status', 'picked_up')))
                ->where(fn ($w) => $w->whereNull('o.return_status')->orWhereNotIn('o.return_status', self::RETURN_DONE));
        }
    }

    /** @return array<string, array<string,int>> variant id => [kind => units] (+ held split pending/confirmed) */
    private static function flow(): array
    {
        $out = [];
        $cache = [];
        foreach (['held', 'in_transit', 'returning'] as $kind) {
            $q = DB::table('order_items as oi')->join('orders as o', 'o.id', '=', 'oi.order_id');
            self::scope($q, $kind);
            foreach ($q->get(['o.status', 'oi.product_id', 'oi.size', 'oi.color', 'oi.quantity']) as $it) {
                $key = $it->product_id . '|' . $it->size . '|' . $it->color;
                $vid = $cache[$key] ??= OrderRpc::matchVariant($it);
                if (! $vid) { continue; }
                $units = max(0, (int) $it->quantity);
                $out[$vid][$kind] = ($out[$vid][$kind] ?? 0) + $units;
                if ($kind === 'held') {
                    $split = $it->status === 'pending' ? 'held_pending' : 'held_confirmed';
                    $out[$vid][$split] = ($out[$vid][$split] ?? 0) + $units;
                }
            }
        }
        return $out;
    }

    public static function admin_stock_flow(array $a): mixed
    {
        self::requireStaff();
        $rows = [];
        foreach (self::flow() as $vid => $f) {
            $rows[] = ['variant_id' => $vid, 'held' => $f['held'] ?? 0, 'held_pending' => $f['held_pending'] ?? 0, 'held_confirmed' => $f['held_confirmed'] ?? 0,
                'in_transit' => $f['in_transit'] ?? 0, 'awaiting_return' => $f['returning'] ?? 0];
        }
        return $rows;
    }

    public static function admin_stock_held(array $a): mixed
    {
        self::requireStaff();
        $rows = [];
        foreach (self::flow() as $vid => $f) {
            if (($f['held'] ?? 0) > 0) { $rows[] = ['variant_id' => $vid, 'held' => $f['held']]; }
        }
        return $rows;
    }

    /** The orders behind one of those numbers for one variant. */
    public static function admin_stock_orders(array $a): mixed
    {
        self::requireStaff();
        $id = (string) ($a['_variant_id'] ?? '');
        $kind = in_array($a['_kind'] ?? null, ['held', 'in_transit', 'returning'], true) ? $a['_kind'] : 'held';
        if (! Str::isUuid($id)) { return []; }
        $pid = DB::table('product_variants')->where('id', $id)->value('product_id');
        if (! $pid) { return []; }
        $q = DB::table('order_items as oi')->join('orders as o', 'o.id', '=', 'oi.order_id')->where('oi.product_id', $pid);
        self::scope($q, $kind);
        $out = [];
        foreach ($q->orderByDesc('o.created_at')->limit(300)->get(['o.id as order_id', 'o.order_number', 'o.status', 'o.customer_name', 'oi.product_id', 'oi.size', 'oi.color', 'oi.quantity']) as $r) {
            if (OrderRpc::matchVariant($r) === $id) {
                $out[] = ['order_id' => $r->order_id, 'order_number' => $r->order_number, 'status' => $r->status, 'customer_name' => $r->customer_name, 'quantity' => max(0, (int) $r->quantity)];
            }
        }
        return $out;
    }
}
