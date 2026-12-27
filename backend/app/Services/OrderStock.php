<?php

namespace App\Services;

use App\Domain\Ctx;
use App\Domain\Dt;
use App\Domain\Rpc\OrderRpc;
use App\Domain\Writer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Order stock (Zabely parity), done by the server so every shop order really takes its stock:
 *  - a new order line takes its units off the matching variant (never below 0) and remembers what it took;
 *  - cancelling the order, or putting it in Trash, before the courier picks it up gives those units back;
 *  - reopening (or restoring from Trash) takes them again.
 * Lines saved before this existed have stock_taken_qty = null, so old orders never move stock.
 * Every change is written to inventory_movements (action order_take / order_release).
 */
final class OrderStock
{
    /** After an order line is saved. */
    public static function takeForItem(array $item): void
    {
        if (empty($item['product_id']) || (int) ($item['quantity'] ?? 0) < 1 || array_key_exists('stock_taken_qty', $item) && $item['stock_taken_qty'] !== null) {
            return;
        }
        $vid = OrderRpc::matchVariant((object) ['product_id' => $item['product_id'], 'size' => $item['size'] ?? null, 'color' => $item['color'] ?? null]);
        if (! $vid) {
            return;
        }
        $taken = self::move($vid, -(int) $item['quantity'], (string) $item['order_id'], 'order_take', "item:{$item['id']}:take:" . Str::uuid());
        DB::table('order_items')->where('id', $item['id'])->update(['stock_taken_qty' => $taken, 'stock_variant_id' => $vid]);
    }

    /** After an order is updated: status or Trash changes. */
    public static function onOrderChange(array $o, array $n): void
    {
        $leaves = ($n['status'] === 'cancelled' && $o['status'] !== 'cancelled') || (! empty($n['is_deleted']) && empty($o['is_deleted']));
        $comes = ($o['status'] === 'cancelled' && $n['status'] !== 'cancelled' && empty($n['is_deleted']))
            || (empty($n['is_deleted']) && ! empty($o['is_deleted']) && $n['status'] !== 'cancelled');
        if ($leaves && empty($n['stock_released_at']) && ($n['pickup_status'] ?? null) !== 'picked_up' && ! in_array($o['status'], ['delivered', 'returned'], true)) {
            self::release($n['id']);
        } elseif ($comes && ! empty($n['stock_released_at'])) {
            self::retake($n['id']);
        }
    }

    private static function release(string $orderId): void
    {
        $items = DB::table('order_items')->where('order_id', $orderId)->where('stock_taken_qty', '>', 0)->whereNotNull('stock_variant_id')->get();
        if ($items->isEmpty()) {
            return;
        }
        $stamp = Dt::now();
        foreach ($items as $it) {
            self::move($it->stock_variant_id, (int) $it->stock_taken_qty, $orderId, 'order_release', "item:{$it->id}:release:$stamp");
        }
        DB::table('orders')->where('id', $orderId)->update(['stock_released_at' => $stamp]);
    }

    private static function retake(string $orderId): void
    {
        $stamp = Dt::now();
        foreach (DB::table('order_items')->where('order_id', $orderId)->where('stock_taken_qty', '>', 0)->whereNotNull('stock_variant_id')->get() as $it) {
            $taken = self::move($it->stock_variant_id, -(int) $it->stock_taken_qty, $orderId, 'order_take', "item:{$it->id}:retake:$stamp");
            DB::table('order_items')->where('id', $it->id)->update(['stock_taken_qty' => $taken]);
        }
        DB::table('orders')->where('id', $orderId)->update(['stock_released_at' => null]);
    }

    /** Moves stock on one variant; returns how many units actually moved (taking stops at 0). */
    private static function move(string $variantId, int $delta, string $orderId, string $action, string $key): int
    {
        $v = DB::table('product_variants')->where('id', $variantId)->lockForUpdate()->first(['id', 'product_id', 'stock']);
        if (! $v) {
            return 0;
        }
        $before = (int) $v->stock;
        $after = max(0, $before + $delta);
        $moved = abs($after - $before);
        if ($delta < 0) {
            $moved = $before - $after; // what was really on the shelf
        }
        $prev = Ctx::get('app.inventory_managed');
        Ctx::set('app.inventory_managed', '1');
        try {
            if ($after !== $before) {
                Writer::update('product_variants', ['id' => $v->id], ['stock' => $after]);
            }
            DB::table('inventory_movements')->insert([
                'id' => (string) Str::uuid(), 'product_id' => $v->product_id, 'variant_id' => $v->id, 'quantity' => $after - $before,
                'stock_bucket' => 'saleable', 'action' => $action, 'stock_before' => $before, 'stock_after' => $after,
                'source_order_id' => $orderId, 'idempotency_key' => mb_substr($key, 0, 255), 'actor_id' => Ctx::uid(),
                'actor_name' => Ctx::uid() ? Ctx::actorName() : null,
                'note' => $action === 'order_take' ? 'Order placed / reopened' : 'Order cancelled before pickup',
            ]);
        } finally {
            Ctx::set('app.inventory_managed', $prev);
        }

        return $moved;
    }
}
