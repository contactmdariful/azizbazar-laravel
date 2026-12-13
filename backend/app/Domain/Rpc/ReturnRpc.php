<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\Dt;
use App\Domain\DomainException;
use App\Domain\OrderService;
use App\Domain\Writer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class ReturnRpc
{
    private static function fail(string $m): never
    {
        throw new DomainException($m);
    }

    public static function receive_selected_order_return(array $a): mixed
    {
        Ctx::require('orders.return_receive');
        $o = DB::table('orders')->where('id', $a['_order_id'])->where('is_deleted', 0)->lockForUpdate()->first();
        if (! $o || ! in_array($o->status, ['shipped', 'delivered', 'returned', 'cancelled'], true) || $o->return_status === 'none') { self::fail('Record a return stage before receiving the parcel'); }
        $pc = $a['_packaging_condition'] ?? '';
        $note = $a['_note'] ?? null;
        if (! in_array($pc, ['intact', 'opened', 'damaged', 'missing'], true) || mb_strlen((string) $note) > 1000) { self::fail('Invalid packaging or note'); }
        $items = $a['_items'] ?? null;
        if (! is_array($items) || ! array_is_list($items) || ! $items) { self::fail('Select the returning items and expected quantities'); }
        $done = DB::table('order_returns')->where('order_id', $o->id)->whereNotNull('received_at')->value('id');
        if ($done) { return $done; }
        $rid = OrderService::ensureReturn($o->id, null, 'staff');
        foreach ($items as $e) {
            $oi = DB::table('order_items')->where('id', $e['order_item_id'] ?? null)->where('order_id', $o->id)->first();
            $qty = isset($e['quantity']) ? (int) $e['quantity'] : null;
            if (! $oi || $qty === null || $qty < 1 || $qty > $oi->quantity) { self::fail('Invalid returning item quantity'); }
            if (DB::table('order_return_items')->where('return_id', $rid)->where('order_item_id', $oi->id)->exists()) { self::fail('Duplicate returning item'); }
            $vs = DB::table('product_variants as pv')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')
                ->where('pv.product_id', $oi->product_id)
                ->get(['pv.id', 's.name as sn', 'c.name as cn'])
                ->filter(fn ($v) => ($oi->size === null || $v->sn === $oi->size) && ($oi->color === null || $v->cn === $oi->color));
            DB::table('order_return_items')->insert(['id' => (string) Str::uuid(), 'return_id' => $rid, 'order_item_id' => $oi->id, 'product_id' => $oi->product_id, 'product_name' => $oi->product_name,
                'size' => $oi->size, 'color' => $oi->color, 'expected_qty' => $qty, 'variant_id' => $vs->count() === 1 ? $vs->first()->id : null]);
        }
        $nn = trim((string) $note) === '' ? null : trim($note);
        Writer::update('order_returns', ['id' => $rid], ['received_at' => Dt::now(), 'received_by' => Ctx::uid(), 'received_by_name' => Ctx::actorName(), 'packaging_condition' => $pc, 'receive_note' => $nn]);
        Ctx::set('app.event_note', 'Return physically received: ' . $pc . ($nn ? ' — ' . $nn : ''));
        $all = (int) DB::table('order_return_items')->where('return_id', $rid)->sum('expected_qty') === (int) DB::table('order_items')->where('order_id', $o->id)->sum('quantity');
        Writer::update('orders', ['id' => $o->id], ['return_status' => 'inspection_pending', 'status' => in_array($o->status, ['shipped', 'delivered'], true) && $all ? 'returned' : $o->status]);
        Ctx::set('app.event_note', null);
        return $rid;
    }

    public static function inspect_return_item(array $a): mixed
    {
        Ctx::require('orders.return_inspect');
        $it = DB::table('order_return_items')->where('id', $a['_item_id'])->lockForUpdate()->first();
        if (! $it) { self::fail('Return item not found'); }
        $r = DB::table('order_returns')->where('id', $it->return_id)->first();
        if ($r->received_at === null) { self::fail('Record the physical return receipt first'); }
        if ($it->disposition_applied_at !== null || $r->disposition_applied_at !== null) { self::fail('Stock was already settled for this item; inspection is locked'); }
        $d = (array) ($a['_data'] ?? []);
        [$rq, $dq, $qq, $mq, $sq] = array_map(fn ($k) => (int) ($d[$k] ?? 0), ['restock_qty', 'damaged_qty', 'quarantine_qty', 'missing_qty', 'disputed_qty']);
        if (min($rq, $dq, $qq, $mq, $sq) < 0) { self::fail('Quantities cannot be negative'); }
        if ($rq + $dq + $qq + $mq + $sq !== (int) $it->expected_qty) { self::fail("Restock + damaged + quarantine + missing + disputed must equal the expected quantity ({$it->expected_qty})"); }
        if (! in_array($d['product_condition'] ?? '', ['new', 'good', 'used', 'damaged', 'not_received'], true)) { self::fail('Choose the product condition'); }
        if (! in_array($d['packaging_condition'] ?? '', ['intact', 'opened', 'damaged', 'missing'], true)) { self::fail('Choose the packaging condition'); }
        if ($dq > 0 && trim((string) ($d['damage_details'] ?? '')) === '') { self::fail('Describe the damage'); }
        $var = ($d['variant_id'] ?? '') !== '' ? $d['variant_id'] : $it->variant_id;
        if ($rq > 0 && ! $var) { self::fail('Choose which product variant to restock'); }
        if ($var) {
            $v = DB::table('product_variants as pv')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')
                ->where('pv.id', $var)->where('pv.product_id', $it->product_id)->first(['s.name as sn', 'c.name as cn']);
            if (! $v || ($it->size !== null && $v->sn !== $it->size) || ($it->color !== null && $v->cn !== $it->color)) { self::fail('Variant does not belong to this product'); }
        }
        $outc = $sq > 0 ? 'disputed' : ($mq > 0 ? 'missing' : ($dq > 0 ? 'damaged' : ($qq > 0 ? 'quarantine' : 'restock')));
        $cl = fn ($v, $n) => trim((string) ($v ?? '')) === '' ? null : mb_substr(trim($v), 0, $n);
        $photos = array_values(array_map(fn ($p) => mb_substr($p, 0, 300), array_filter((array) ($d['photos'] ?? []), fn ($p) => is_string($p) && preg_match('/^[A-Za-z0-9\/_.-]+$/', $p))));
        Writer::update('order_return_items', ['id' => $it->id], [
            'received_qty' => $it->expected_qty - $mq, 'restock_qty' => $rq, 'damaged_qty' => $dq, 'quarantine_qty' => $qq, 'missing_qty' => $mq, 'disputed_qty' => $sq, 'outcome' => $outc,
            'variant_id' => $var, 'packaging_condition' => $d['packaging_condition'], 'product_condition' => $d['product_condition'],
            'accessories_complete' => array_key_exists('accessories_complete', $d) && $d['accessories_complete'] !== null ? (int) filter_var($d['accessories_complete'], FILTER_VALIDATE_BOOLEAN) : null,
            'damage_details' => $cl($d['damage_details'] ?? null, 1000), 'missing_parts' => $cl($d['missing_parts'] ?? null, 500), 'notes' => $cl($d['notes'] ?? null, 1000),
            'photos' => json_encode($photos), 'inspected_by' => Ctx::uid(), 'inspected_by_name' => Ctx::actorName(), 'inspected_at' => Dt::now(),
        ]);
        OrderService::logEvent($r->order_id, 'return_item_inspected', 'inspection', null, $outc, null, "{$it->product_name}: restock $rq, damaged $dq, quarantine $qq, missing $mq, disputed $sq", ['return_item_id' => $it->id]);
        if (! DB::table('order_return_items')->where('return_id', $r->id)->whereNull('inspected_at')->exists()) {
            $o = DB::table('orders')->where('id', $r->order_id)->first();
            if ($o && $o->return_status === 'inspection_pending') { Writer::update('orders', ['id' => $o->id], ['return_status' => 'inspected']); }
        }
        return null;
    }

    public static function apply_return_disposition(array $a): mixed
    {
        Ctx::require('inventory.adjust');
        $r = DB::table('order_returns')->where('id', $a['_return_id'])->lockForUpdate()->first();
        if (! $r) { self::fail('Return not found'); }
        if ($r->disposition_applied_at !== null) { return ['already_applied' => true, 'restocked' => 0]; }
        if ($r->received_at === null) { self::fail('The return parcel has not been received yet'); }
        $q = DB::table('order_return_items')->where('return_id', $r->id);
        if (! (clone $q)->exists()) { self::fail('No items to settle'); }
        if ((clone $q)->whereNull('inspected_at')->exists()) { self::fail('Inspect every returned item before settling stock'); }
        $actor = Ctx::actorName();
        $restocked = 0;
        Ctx::set('app.inventory_managed', '1');
        $mv = function (object $it, int $qty, string $bucket, string $action, string $suffix, ?string $note) use ($r, $actor): ?string {
            $key = "return:{$it->id}:$suffix";
            if (DB::table('inventory_movements')->where('idempotency_key', $key)->exists()) { return null; }
            $id = (string) Str::uuid();
            Writer::insert('inventory_movements', ['id' => $id, 'product_id' => $it->product_id, 'variant_id' => $it->variant_id, 'quantity' => $qty, 'stock_bucket' => $bucket, 'action' => $action,
                'source_order_id' => $r->order_id, 'return_id' => $r->id, 'return_item_id' => $it->id, 'idempotency_key' => $key, 'actor_id' => Ctx::uid(), 'actor_name' => $actor, 'note' => $note]);
            return $id;
        };
        foreach ((clone $q)->whereNull('disposition_applied_at')->lockForUpdate()->get() as $it) {
            if ($it->restock_qty > 0 && $mv($it, $it->restock_qty, 'saleable', 'return_restock', 'restock', 'Inspected and restocked')) {
                $v = DB::table('product_variants')->where('id', $it->variant_id)->lockForUpdate()->first();
                if (! $v) { self::fail("Variant for {$it->product_name} no longer exists"); }
                Writer::update('product_variants', ['id' => $v->id], ['stock' => $v->stock + $it->restock_qty]);
                $restocked += $it->restock_qty;
            }
            if ($it->damaged_qty > 0) { $mv($it, $it->damaged_qty, 'damaged', 'return_damaged', 'damaged', $it->damage_details); }
            if ($it->quarantine_qty > 0) { $mv($it, $it->quarantine_qty, 'quarantine', 'return_quarantine', 'quarantine', $it->notes); }
            if ($it->missing_qty > 0) { $mv($it, $it->missing_qty, 'missing', 'return_missing', 'missing', $it->missing_parts); }
            if ($it->disputed_qty > 0) { $mv($it, $it->disputed_qty, 'disputed', 'return_disputed', 'disputed', $it->notes); }
            DB::table('order_return_items')->where('id', $it->id)->update(['disposition_applied_at' => Dt::now()]);
        }
        Ctx::set('app.inventory_managed', null);
        $rows = DB::table('order_return_items')->where('return_id', $r->id)->get();
        $final = $rows->contains(fn ($x) => $x->disputed_qty > 0) ? 'disputed' : ($rows->contains(fn ($x) => $x->missing_qty > 0) ? 'missing_item'
            : ($rows->contains(fn ($x) => $x->damaged_qty > 0 || $x->quarantine_qty > 0) ? 'damaged' : 'restocked'));
        Writer::update('order_returns', ['id' => $r->id], ['disposition_applied_at' => Dt::now(), 'disposition_by' => Ctx::uid()]);
        Ctx::set('app.event_note', "Stock settled: $restocked unit(s) returned to saleable stock");
        Writer::update('orders', ['id' => $r->order_id], ['return_status' => $final]);
        Ctx::set('app.event_note', null);
        return ['already_applied' => false, 'restocked' => $restocked, 'final_status' => $final];
    }
}
