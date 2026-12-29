<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\Dt;
use App\Domain\DomainException;
use App\Domain\OrderService;
use App\Domain\Writer;
use App\Gateway\Gateway;
use App\Services\OrderFinance;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Order, courier and fulfilment RPCs (ported 1:1 from the PL/pgSQL functions). */
final class OrderRpc
{
    private const PICKED = ['picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'partial_delivered', 'return_in_transit', 'returned_to_merchant'];
    private const RECEIVED = ['inspection_pending', 'inspected', 'restocked', 'damaged', 'missing_item', 'disputed'];

    private static function fail(string $m, string $code = 'P0001'): never
    {
        throw new DomainException($m, $code);
    }

    private static function lockOrder(string $id): array
    {
        $o = DB::table('orders')->where('id', $id)->lockForUpdate()->first();
        return $o ? (array) $o : self::fail('Order not found');
    }

    private static function staff(): void
    {
        if (! Ctx::access()->isStaff()) {
            self::fail('Not allowed', '42501');
        }
    }

    private static function perm(string $anyOf, ?string $or = null): void
    {
        $a = Ctx::access();
        if (! ($a->hasPermission($anyOf) || ($or && $a->hasPermission($or)))) {
            self::fail('You do not have permission for this action', '42501');
        }
    }

    // ---------------------------------------------------------------- holds, charges, notes
    public static function set_order_hold(array $a): mixed
    {
        Ctx::require('orders.edit');
        $o = self::lockOrder($a['_order_id']);
        $hold = (bool) $a['_hold'];
        $reason = $a['_reason'] ?? null;
        if ($hold && $o['status'] !== 'pending') { self::fail('Only pending orders can be put on hold'); }
        if ($hold && mb_strlen($reason ?? '') > 500) { self::fail('Reason too long'); }
        $r = trim((string) $reason) === '' ? null : trim($reason);
        Writer::update('orders', ['id' => $o['id']], [
            'is_on_hold' => $hold ? 1 : 0, 'hold_reason' => $hold ? $r : null, 'held_at' => $hold ? Dt::now() : null, 'held_by_name' => $hold ? Ctx::actorName() : null,
        ]);
        OrderService::logEvent($o['id'], $hold ? 'order_held' : 'order_hold_released', 'is_on_hold', $o['is_on_hold'] ? 'true' : 'false', $hold ? 'true' : 'false', $r, null, []);
        return null;
    }

    public static function record_order_courier_charges(array $a): mixed
    {
        Ctx::require('orders.edit');
        $d = $a['_delivery'] ?? null; $r = $a['_return'] ?? null;
        if (($d !== null && ($d < 0 || $d > 5000)) || ($r !== null && ($r < 0 || $r > 5000))) { self::fail('Charge must be between 0 and 5000'); }
        $o = self::lockOrder($a['_order_id']);
        Writer::update('orders', ['id' => $o['id']], ['courier_delivery_charge' => $d, 'courier_return_charge' => $r, 'courier_charge_source' => 'staff', 'updated_at' => Dt::now()]);
        $join = fn ($x, $y) => implode('/', array_filter([$x === null ? null : (string) $x, $y === null ? null : (string) $y], fn ($v) => $v !== null));
        OrderService::logEvent($o['id'], 'courier_charges', 'courier_charges', $join($o['courier_delivery_charge'], $o['courier_return_charge']), $join($d, $r), null, 'Courier charges recorded by staff', []);
        return null;
    }

    public static function add_order_courier_note(array $a): mixed
    {
        self::perm('orders.edit', 'orders.status_update');
        $note = $a['_note'] ?? '';
        if (trim($note) === '' || mb_strlen($note) > 1000) { self::fail('Note must contain 1 to 1000 characters'); }
        if (! in_array($a['_source'], ['staff', 'courier', 'customer', 'rider'], true)) { self::fail('Invalid note source'); }
        $reason = $a['_reason'] ?? null;
        if ($reason !== null && ! in_array($reason, ['customer_refused', 'later_delivery', 'customer_unavailable', 'phone_unreachable', 'incorrect_address', 'delivery_attempt_failed', 'parcel_damaged', 'other'], true)) { self::fail('Invalid reason'); }
        $id = (string) Str::uuid();
        $fu = (bool) ($a['_requires_follow_up'] ?? false);
        DB::table('order_courier_notes')->insert([
            'id' => $id, 'order_id' => $a['_order_id'], 'source' => $a['_source'], 'reason' => $reason, 'courier_status' => isset($a['_courier_status']) ? mb_substr($a['_courier_status'], 0, 120) : null,
            'note' => trim($note), 'requires_follow_up' => $fu ? 1 : 0, 'follow_up_at' => Dt::db($a['_follow_up_at'] ?? null), 'created_by' => Ctx::uid(), 'created_by_name' => Ctx::actorName(),
            'visible_to_reseller' => ! empty($a['_visible_to_reseller']) ? 1 : 0,
        ]);
        // A note shown to the reseller reaches them on WhatsApp/SMS too.
        if (! empty($a['_visible_to_reseller'])) {
            $o = DB::table('orders')->where('id', $a['_order_id'])->first(['reseller_id', 'order_number']);
            if ($o && $o->reseller_id) {
                \App\Services\ResellerNotify::send($o->reseller_id, "Aziz Bazar ({$o->order_number}): " . mb_substr(trim($note), 0, 500));
            }
        }
        OrderService::logEvent($a['_order_id'], 'courier_note', 'note', null, $reason, $reason, trim($note), ['note_id' => $id, 'follow_up' => $fu]);
        OrderService::refreshException($a['_order_id']);
        return $id;
    }

    public static function resolve_order_courier_note(array $a): mixed
    {
        self::perm('orders.edit', 'orders.status_update');
        $res = trim((string) ($a['_resolution'] ?? ''));
        if ($res === '') { self::fail('Describe how the issue was resolved'); }
        $n = DB::table('order_courier_notes')->where('id', $a['_note_id'])->lockForUpdate()->first();
        if (! $n) { self::fail('Note not found'); }
        if ($n->resolved_at !== null) { self::fail('This issue is already resolved'); }
        DB::table('order_courier_notes')->where('id', $n->id)->update(['resolved_at' => Dt::now(), 'resolved_by' => Ctx::uid(), 'resolved_by_name' => Ctx::actorName(), 'resolution' => mb_substr($res, 0, 1000)]);
        OrderService::logEvent($n->order_id, 'exception_resolved', 'note', $n->reason, 'resolved', null, mb_substr($res, 0, 1000), ['note_id' => $n->id]);
        OrderService::refreshException($n->order_id);
        return null;
    }

    // ---------------------------------------------------------------- courier events
    /** apply_courier_event(): returns true when a new event was stored. */
    public static function applyCourierEvent(string $orderId, string $provider, string $raw, string $norm, ?string $eventAt, string $source, string $dedupe, mixed $payload, ?string $message): bool
    {
        $o = self::lockOrder($orderId);
        if (DB::table('courier_tracking_events')->where('dedupe_key', $dedupe)->exists()) {
            if ($source !== 'manual') { DB::table('orders')->where('id', $orderId)->update(['courier_last_sync_at' => Dt::now()]); }
            return false;
        }
        $ev = Dt::db($eventAt);
        Writer::insert('courier_tracking_events', [
            'order_id' => $orderId, 'provider' => $provider, 'tracking_code' => $o['tracking_code'], 'consignment_id' => $o['consignment_id'], 'raw_status' => mb_substr($raw, 0, 120),
            'normalized_status' => $norm, 'message' => $message === null ? null : mb_substr($message, 0, 1000), 'event_at' => $ev ?? Dt::now(), 'source' => $source, 'dedupe_key' => $dedupe,
            'raw_payload' => $payload === null ? null : json_encode($payload, JSON_UNESCAPED_UNICODE), 'recorded_by' => Ctx::uid(),
        ]);
        Ctx::set('app.event_source', $source);
        Ctx::set('app.event_note', $message === null ? '' : mb_substr($message, 0, 1000));
        $at = $ev ?? Dt::now();
        $cs = (string) ($o['courier_status'] ?? '');
        $newer = $o['courier_status_at'] === null || strtotime($at) >= strtotime($o['courier_status_at']) || Dt::db($at) >= Dt::db($o['courier_status_at']);
        $blockDown = in_array($cs, ['delivered', 'partial_delivered'], true) && in_array($norm, ['booked', 'unknown', 'delivery_pending', 'hold', 'picked_up', 'in_transit', 'out_for_delivery'], true);
        $blockReturn = in_array($o['return_status'], self::RECEIVED, true) && ! in_array($norm, ['return_initiated', 'return_in_transit', 'returned_to_merchant'], true);
        if ($raw !== 'tracking_update' && $newer && ! $blockDown && ! $blockReturn) {
            $pk = in_array($norm, self::PICKED, true) && in_array($o['status'], ['shipped', 'delivered', 'returned', 'cancelled'], true);
            $first = $pk && $o['pickup_status'] !== 'picked_up';
            $ch = [
                'courier_status' => $norm, 'courier_status_raw' => mb_substr($raw, 0, 120), 'courier_status_at' => $at,
            ];
            if ($source !== 'manual') { $ch['courier_last_sync_at'] = Dt::now(); }
            if ($pk) { $ch['pickup_status'] = 'picked_up'; }
            if ($first) {
                $ch['picked_up_at'] = $norm === 'picked_up' ? $at : null;
                $ch['pickup_source'] = $norm === 'picked_up' ? 'courier' : 'courier_progress';
            }
            $rs = $o['return_status'];
            if ($norm === 'return_initiated' && $rs === 'none') { $ch['return_status'] = 'expected'; }
            elseif ($norm === 'return_in_transit' && in_array($rs, ['none', 'expected'], true)) { $ch['return_status'] = 'in_transit'; }
            elseif ($norm === 'returned_to_merchant' && in_array($rs, ['none', 'expected', 'in_transit'], true)) { $ch['return_status'] = 'returned_to_merchant'; }
            Writer::update('orders', ['id' => $orderId], $ch);
        } elseif ($source !== 'manual') {
            DB::table('orders')->where('id', $orderId)->update(['courier_last_sync_at' => Dt::now()]);
        }
        if (in_array($norm, ['return_initiated', 'return_in_transit', 'returned_to_merchant'], true)) {
            OrderService::ensureReturn($orderId, 'Courier reported: ' . mb_substr($raw, 0, 80), $source);
        }
        Ctx::set('app.event_source', null);
        Ctx::set('app.event_note', null);
        return true;
    }

    public static function apply_courier_event(array $a): mixed
    {
        return self::applyCourierEvent($a['_order_id'], $a['_provider'], $a['_raw_status'], $a['_normalized'], $a['_event_at'] ?? null, $a['_source'], $a['_dedupe_key'], $a['_payload'] ?? null, $a['_message'] ?? null);
    }

    public static function record_courier_event(array $a): mixed
    {
        if (! in_array($a['_source'], ['webhook', 'sync'], true)) { self::fail('Invalid source'); }
        return self::apply_courier_event($a);
    }

    public static function record_manual_courier_status(array $a): mixed
    {
        Ctx::require('orders.status_update');
        if (trim((string) ($a['_note'] ?? '')) === '') { self::fail('Add a note explaining the courier update'); }
        $prov = DB::table('orders as o')->leftJoin('couriers as c', 'c.id', '=', 'o.courier_id')->where('o.id', $a['_order_id'])->value('c.code') ?: 'manual';
        self::applyCourierEvent($a['_order_id'], $prov, $a['_status'], $a['_status'], null, 'manual', 'manual:' . Str::uuid(), null, mb_substr($a['_note'], 0, 500));
        return null;
    }

    // ---------------------------------------------------------------- fulfilment
    public static function order_fulfillment_action(array $a): mixed
    {
        $o = DB::table('orders')->where('id', $a['_order_id'])->where('is_deleted', 0)->lockForUpdate()->first();
        if (! $o) { self::fail('Order not found'); }
        $o = (array) $o;
        $id = $o['id'];
        $data = (array) ($a['_data'] ?? []);
        Ctx::set('app.event_note', isset($a['_note']) ? mb_substr($a['_note'], 0, 500) : '');
        $act = $a['_action'];
        $now = Dt::now();
        $upd = fn (array $c) => Writer::update('orders', ['id' => $id], $c);
        if ($act === 'ready_to_ship') {
            Ctx::require('orders.ship');
            if ($o['status'] !== 'confirmed') { self::fail('Only confirmed orders can be marked Ready to Ship'); }
            if ($o['fulfillment_status'] !== 'none') { self::fail('Order is already ' . str_replace('_', ' ', $o['fulfillment_status'])); }
            $upd(['fulfillment_status' => 'ready_to_ship', 'ready_to_ship_at' => $now]);
        } elseif ($act === 'undo_ready') {
            Ctx::require('orders.ship');
            if ($o['fulfillment_status'] !== 'ready_to_ship' || $o['pickup_status'] !== 'none') { self::fail('Only Ready to Ship orders without a pickup can be moved back'); }
            $upd(['fulfillment_status' => 'none', 'ready_to_ship_at' => null]);
        } elseif ($act === 'record_label') {
            Ctx::require('orders.ship');
            if (! in_array($o['status'], ['confirmed', 'shipped'], true)) { self::fail('Labels can only be recorded for confirmed or shipped orders'); }
            if (! preg_match('/^[A-Za-z0-9_-]{3,120}$/', (string) ($data['tracking_code'] ?? ''))) { self::fail('Enter a valid tracking ID'); }
            $upd(['fulfillment_status' => 'label_created', 'label_created_at' => $o['label_created_at'] ?? $now, 'tracking_code' => $data['tracking_code'],
                'courier_id' => ($data['courier_id'] ?? '') !== '' ? $data['courier_id'] : $o['courier_id']]);
        } elseif ($act === 'request_pickup') {
            Ctx::require('orders.ship');
            if (! in_array($o['status'], ['confirmed', 'shipped'], true) || $o['fulfillment_status'] === 'none') { self::fail('Mark the order Ready to Ship first'); }
            if ($o['pickup_status'] !== 'none') { self::fail('Pickup is already ' . $o['pickup_status']); }
            $upd(['pickup_status' => 'requested', 'pickup_requested_at' => $now]);
        } elseif ($act === 'confirm_pickup') {
            Ctx::require('orders.pickup_confirm');
            if ($o['pickup_status'] === 'picked_up' && OrderService::pickupEvidence($o)) { Ctx::set('app.event_note', null); return null; }
            if (! in_array($o['status'], ['confirmed', 'shipped'], true) || $o['fulfillment_status'] !== 'label_created' || (($o['tracking_code'] ?? '') === '' && ($o['consignment_id'] ?? '') === '')) { self::fail('Book the parcel before confirming physical handover'); }
            if ($o['return_status'] !== 'none') { self::fail('Returning parcels cannot be handed for delivery'); }
            $cid = ($data['courier_id'] ?? '') !== '' ? $data['courier_id'] : null;
            if ($o['courier_id'] === null && $cid === null && empty($o['courier_self_booked'])) { self::fail('Select the courier who collected the parcel'); }
            $upd(['status' => 'shipped', 'courier_id' => empty($o['courier_self_booked']) ? ($o['courier_id'] ?? $cid) : null, 'pickup_status' => 'picked_up', 'picked_up_at' => $now, 'pickup_source' => 'staff', 'pickup_requested_at' => $o['pickup_requested_at'] ?? $now]);
        } else {
            self::fail("Unknown action $act");
        }
        Ctx::set('app.event_note', null);
        return null;
    }

    // ---------------------------------------------------------------- lists & counts
    public static function order_in_bucket(array $o, ?string $bucket): bool
    {
        $b = $bucket ?? 'all';
        $ev = fn () => OrderService::pickupEvidence($o);
        $st = $o['status'];
        return match ($b) {
            'all' => $st !== 'abandoned',
            'pending_confirmation' => $st === 'pending' && ! $o['is_on_hold'],
            'on_hold' => $st === 'pending' && (bool) $o['is_on_hold'],
            'ready_to_ship' => in_array($st, ['confirmed', 'shipped'], true) && $o['fulfillment_status'] === 'ready_to_ship' && $o['pickup_status'] === 'none',
            'pickup_pending' => in_array($st, ['confirmed', 'shipped'], true) && $o['return_status'] === 'none' && ! $ev() && ($o['fulfillment_status'] === 'label_created' || $o['pickup_status'] === 'requested'),
            'in_transit' => $st === 'shipped' && $ev() && in_array($o['courier_status'] ?? 'in_transit', ['picked_up', 'in_transit', 'out_for_delivery', 'hold', 'booked', 'unknown'], true),
            'delivery_pending' => $st === 'shipped' && in_array($o['courier_status'], ['delivery_pending', 'delivery_failed', 'customer_refused'], true),
            'delivered' => $st === 'delivered',
            'return_in_transit' => in_array($o['return_status'], ['expected', 'in_transit'], true),
            'returned_to_merchant' => $o['return_status'] === 'returned_to_merchant',
            'inspection_pending' => in_array($o['return_status'], ['inspection_pending', 'inspected'], true),
            'damaged_returns' => in_array($o['return_status'], ['damaged', 'missing_item', 'disputed'], true),
            'follow_up' => (bool) $o['has_open_exception'],
            'stale_tracking' => $st === 'shipped' && $o['consignment_id'] !== null
                && strtotime(($o['courier_last_sync_at'] ?? $o['courier_status_at'] ?? $o['label_created_at'] ?? $o['updated_at']) . ' UTC') < time() - 48 * 3600,
            default => false,
        };
    }

    private static function filtered(array $a)
    {
        $q = DB::table('orders as o')->select('o.*', 'rs.business_name as reseller_business_name', 'rs.phone as reseller_phone')
            ->leftJoin('resellers as rs', 'rs.id', '=', 'o.reseller_id')
            ->where('o.is_deleted', 0)->where('o.status', '<>', 'abandoned')->orderByDesc('o.created_at');
        foreach ([['_status', 'status'], ['_courier_id', 'courier_id'], ['_zone', 'shipping_zone'], ['_advance', 'advance_payment_status']] as [$k, $c]) {
            if (($a[$k] ?? null) !== null && $a[$k] !== '') { $q->where("o.$c", $a[$k]); }
        }
        if (! empty($a['_reseller_id'])) { $q->where('o.reseller_id', $a['_reseller_id']); }
        if (! empty($a['_reseller_only'])) { $q->whereNotNull('o.reseller_id'); }
        if (! empty($a['_from'])) { $q->where('o.created_at', '>=', Dt::db($a['_from'])); }
        if (! empty($a['_to'])) { $q->where('o.created_at', '<=', Dt::db($a['_to'])); }
        $s = trim((string) ($a['_search'] ?? ''));
        if ($s !== '') {
            $like = '%' . addcslashes($s, '%_\\') . '%';
            $q->where(function ($w) use ($like) {
                foreach (['o.order_number', 'o.customer_name', 'o.customer_phone', 'o.tracking_code', 'o.consignment_id'] as $c) { $w->orWhere($c, 'like', $like); }
                $w->orWhere('rs.business_name', 'like', $like);
            });
        }
        return $q;
    }

    private static function bucketRows(array $a): array
    {
        $bucket = $a['_bucket'] ?? 'all';
        $rows = [];
        foreach (self::filtered($a)->cursor() as $r) {
            $r = (array) $r;
            if (self::order_in_bucket($r, $bucket)) { $rows[] = $r; }
        }
        return $rows;
    }

    public static function admin_orders_list(array $a): mixed
    {
        $gw = new Gateway(Ctx::access());
        return array_map(fn ($r) => $gw->castOut('orders', $r), self::bucketRows($a));
    }

    public static function admin_orders_page(array $a): mixed
    {
        $all = self::bucketRows($a);
        $limit = min(max((int) ($a['_limit'] ?? 50), 1), 200);
        $offset = max((int) ($a['_offset'] ?? 0), 0);
        $page = array_slice($all, $offset, $limit);
        $gw = new Gateway(Ctx::access());
        $ids = array_column($page, 'id');
        $items = DB::table('order_items')->whereIn('order_id', $ids)->orderBy('created_at')->get()->groupBy('order_id');
        $notes = DB::table('order_courier_notes')->whereIn('order_id', $ids)->orderByDesc('created_at')->get()->groupBy('order_id');
        $productIds = $items->flatten(1)->pluck('product_id')->filter()->unique()->values();
        $images = $productIds->isEmpty() ? collect() : DB::table('product_images')->whereIn('product_id', $productIds)->orderBy('sort_order')->get(['product_id', 'image_url'])->groupBy('product_id');
        // What the courier itself last wrote about each parcel (the rider or hub note).
        $messages = DB::table('courier_tracking_events')->whereIn('order_id', $ids)->where('source', '<>', 'manual')->whereNotNull('message')->orderByDesc('received_at')->get(['order_id', 'consignment_id', 'message'])->groupBy('order_id');
        $history = self::customerHistory(array_column($page, 'customer_phone'));
        $rows = [];
        foreach ($page as $r) {
            $its = $items[$r['id']] ?? collect();
            $out = $gw->castOut('orders', $r);
            $out['pickup_verified'] = OrderService::pickupEvidence($r);
            $latest = ($notes[$r['id']] ?? collect())->first();
            $out['latest_courier_note'] = $latest->note ?? null;
            $out['latest_courier_note_source'] = $latest->source ?? null;
            $out['courier_message'] = ($messages[$r['id']] ?? collect())->first(fn ($m) => $m->consignment_id === $r['consignment_id'])->message ?? null;
            $out['item_summary'] = $its->isEmpty() ? null : $its->map(fn ($i) => $i->product_name . ' ×' . $i->quantity)->implode(', ');
            $out['item_quantity'] = (int) $its->sum('quantity');
            $out['items'] = $its->map(fn ($i) => ['id' => $i->id, 'product_name' => $i->product_name, 'size' => $i->size, 'color' => $i->color, 'quantity' => (int) $i->quantity,
                'image_url' => $i->product_id ? (($images[$i->product_id] ?? collect())->first()->image_url ?? null) : null])->values()->all();
            $out['customer_history'] = $history[self::phoneKey($r['customer_phone'])] ?? null;
            $rows[] = $out;
        }
        $rows = OrderFinance::attach($rows);
        return ['total' => count($all), 'rows' => $rows];
    }

    /** The part of a Bangladeshi mobile number that is the same however it was typed (01…, +8801…). */
    private static function phoneKey(?string $phone): ?string
    {
        $d = preg_replace('/\D/', '', (string) $phone);
        return preg_match('/(1[3-9]\d{8})$/', $d, $m) ? $m[1] : null;
    }

    /** Real orders per customer phone: total, delivered, cancelled or returned. */
    private static function customerHistory(array $phones): array
    {
        $keys = array_values(array_unique(array_filter(array_map(fn ($p) => self::phoneKey($p), $phones))));
        if (! $keys) { return []; }
        $out = [];
        $q = DB::table('orders')->where('is_deleted', 0)->where('status', '<>', 'abandoned')
            ->where(function ($w) use ($keys) { foreach ($keys as $k) { $w->orWhere('customer_phone', 'like', '%' . $k); } });
        foreach ($q->get(['customer_phone', 'status']) as $o) {
            $k = self::phoneKey($o->customer_phone);
            if ($k === null) { continue; }
            $out[$k] ??= ['orders' => 0, 'delivered' => 0, 'failed' => 0];
            $out[$k]['orders']++;
            if ($o->status === 'delivered') { $out[$k]['delivered']++; }
            if (in_array($o->status, ['cancelled', 'returned'], true)) { $out[$k]['failed']++; }
        }
        return $out;
    }

    public static function order_lifecycle_counts(array $a): mixed
    {
        self::staff();
        $keys = ['all', 'pending_confirmation', 'on_hold', 'ready_to_ship', 'pickup_pending', 'in_transit', 'delivery_pending', 'delivered', 'return_in_transit', 'returned_to_merchant', 'inspection_pending', 'damaged_returns', 'follow_up', 'stale_tracking'];
        $counts = array_fill_keys($keys, 0);
        foreach (DB::table('orders')->where('is_deleted', 0)->where('status', '<>', 'abandoned')->cursor() as $r) {
            $r = (array) $r;
            foreach ($keys as $k) { if (self::order_in_bucket($r, $k)) { $counts[$k]++; } }
        }
        return $counts;
    }

    public static function courier_report_flags(array $o): array
    {
        $ev = OrderService::pickupEvidence($o);
        $rs = $o['return_status'] ?? 'none';
        return [
            'picked_up' => $ev,
            'awaiting_pickup' => in_array($o['status'], ['confirmed', 'shipped'], true) && $o['fulfillment_status'] === 'label_created' && ! $ev && $rs === 'none',
            'delivered' => $o['status'] === 'delivered' || $o['courier_status'] === 'delivered',
            'partial_delivered' => $o['courier_status'] === 'partial_delivered',
            'cancelled' => $o['status'] === 'cancelled' || $o['courier_status'] === 'cancelled',
            'returning' => $rs !== 'none' || $o['status'] === 'returned',
            'problem' => in_array($o['courier_status'], ['hold', 'delivery_failed', 'customer_refused', 'cancelled', 'return_initiated', 'return_in_transit', 'returned_to_merchant'], true) || $rs !== 'none' || in_array($o['status'], ['cancelled', 'returned'], true),
        ];
    }

    // ---------------------------------------------------------------- returns
    public static function update_order_return(array $a): mixed
    {
        Ctx::require('orders.return_receive');
        $o = self::lockOrder($a['_order_id']);
        if (! in_array($a['_status'], ['expected', 'in_transit', 'returned_to_merchant'], true)) { self::fail('Use the receive and inspection steps for later return stages'); }
        if (in_array($o['return_status'], self::RECEIVED, true)) { self::fail('This return was already received'); }
        if (! in_array($o['status'], ['shipped', 'delivered', 'returned', 'cancelled'], true)) { self::fail('Only shipped, delivered, cancelled or returned orders can have a return'); }
        $reason = trim((string) ($a['_reason'] ?? '')) === '' ? null : mb_substr(trim($a['_reason']), 0, 300);
        $trk = trim((string) ($a['_return_tracking'] ?? '')) === '' ? null : mb_substr(trim($a['_return_tracking']), 0, 120);
        OrderService::ensureReturn($o['id'], $reason, 'staff');
        $r = DB::table('order_returns')->where('order_id', $o['id'])->first();
        Writer::update('order_returns', ['id' => $r->id], ['return_tracking' => $trk ?? $r->return_tracking, 'reason' => $reason ?? $r->reason]);
        Ctx::set('app.event_reason', isset($a['_reason']) ? mb_substr($a['_reason'], 0, 300) : '');
        Writer::update('orders', ['id' => $o['id']], ['return_status' => $a['_status']]);
        Ctx::set('app.event_reason', null);
        return null;
    }

    public static function receive_order_return(array $a): mixed
    {
        Ctx::require('orders.return_receive');
        $o = self::lockOrder($a['_order_id']);
        if (in_array($o['return_status'], self::RECEIVED, true)) { return DB::table('order_returns')->where('order_id', $o['id'])->value('id'); }
        if (! in_array($o['status'], ['shipped', 'delivered', 'returned', 'cancelled'], true)) { self::fail('Only shipped, delivered, cancelled or returned orders can be received back'); }
        $pc = $a['_packaging_condition'] ?? '';
        if (! in_array($pc, ['intact', 'opened', 'damaged', 'missing'], true)) { self::fail('Choose the parcel packaging condition'); }
        $rid = OrderService::ensureReturn($o['id'], null, 'staff');
        $note = trim((string) ($a['_note'] ?? '')) === '' ? null : mb_substr(trim($a['_note']), 0, 1000);
        Writer::update('order_returns', ['id' => $rid], ['received_at' => Dt::now(), 'received_by' => Ctx::uid(), 'received_by_name' => Ctx::actorName(), 'packaging_condition' => $pc, 'receive_note' => $note]);
        foreach (DB::table('order_items')->where('order_id', $o['id'])->get() as $oi) {
            if (DB::table('order_return_items')->where('return_id', $rid)->where('order_item_id', $oi->id)->exists()) { continue; }
            DB::table('order_return_items')->insert(['id' => (string) Str::uuid(), 'return_id' => $rid, 'order_item_id' => $oi->id, 'product_id' => $oi->product_id,
                'product_name' => $oi->product_name, 'size' => $oi->size, 'color' => $oi->color, 'expected_qty' => $oi->quantity, 'variant_id' => self::matchVariant($oi)]);
        }
        Ctx::set('app.event_note', 'Return parcel physically received (' . $pc . ')' . ($note ? ': ' . mb_substr($note, 0, 300) : ''));
        Writer::update('orders', ['id' => $o['id']], ['return_status' => 'inspection_pending', 'status' => in_array($o['status'], ['shipped', 'delivered'], true) ? 'returned' : $o['status']]);
        Ctx::set('app.event_note', null);
        return $rid;
    }

    /** Best matching variant for an order item (size/colour names), as in the SQL subselect. */
    public static function matchVariant(object $oi): ?string
    {
        if (! $oi->product_id) { return null; }
        $best = null; $bestScore = -1;
        $rows = DB::table('product_variants as pv')->leftJoin('sizes as s', 's.id', '=', 'pv.size_id')->leftJoin('colors as c', 'c.id', '=', 'pv.color_id')
            ->where('pv.product_id', $oi->product_id)->get(['pv.id', 's.name as sn', 'c.name as cn']);
        foreach ($rows as $v) {
            if (! ($oi->size === null || $v->sn === null || $v->sn === $oi->size)) { continue; }
            if (! ($oi->color === null || $v->cn === null || $v->cn === $oi->color)) { continue; }
            $score = ($v->sn !== null && $v->sn === $oi->size ? 2 : 0) + ($v->cn !== null && $v->cn === $oi->color ? 1 : 0);
            if ($score > $bestScore) { $best = $v->id; $bestScore = $score; }
        }
        return $best;
    }

    // ---------------------------------------------------------------- pickup batches
    public static function create_pickup_batch(array $a): mixed
    {
        Ctx::require('orders.ship');
        $ids = array_values(array_unique((array) ($a['_order_ids'] ?? [])));
        if (! $ids) { self::fail('Select at least one order'); }
        if (count((array) $a['_order_ids']) > 300) { self::fail('A batch can contain at most 300 parcels'); }
        if (empty($a['_pickup_date'])) { self::fail('Choose a pickup date'); }
        $num = 'PB-' . date('Ymd', strtotime($a['_pickup_date'])) . '-' . strtoupper(substr(md5((string) Str::uuid()), 0, 4));
        $bid = (string) Str::uuid();
        $cl = fn ($v, $n) => trim((string) $v) === '' ? null : mb_substr(trim($v), 0, $n);
        $courier = $a['_courier_id'] ?? null;
        Writer::insert('pickup_batches', ['id' => $bid, 'batch_number' => $num, 'pickup_date' => date('Y-m-d', strtotime($a['_pickup_date'])), 'courier_id' => $courier,
            'rider_name' => $cl($a['_rider_name'] ?? null, 120), 'rider_phone' => $cl($a['_rider_phone'] ?? null, 20), 'notes' => $cl($a['_notes'] ?? null, 500), 'created_by' => Ctx::uid(), 'created_by_name' => Ctx::actorName()]);
        $cnt = 0;
        foreach (DB::table('orders')->whereIn('id', $ids)->lockForUpdate()->get() as $o) {
            $o = (array) $o;
            $booked = ($o['tracking_code'] ?? '') !== '' || ($o['consignment_id'] ?? '') !== '';
            if ($o['is_deleted'] || ! in_array($o['status'], ['confirmed', 'shipped'], true) || $o['fulfillment_status'] !== 'label_created' || ! $booked || $o['return_status'] !== 'none'
                || ($o['courier_id'] !== null && $courier !== null && $o['courier_id'] !== $courier)) {
                self::fail("Order {$o['order_number']} must be booked with a matching courier before batching");
            }
            if ($o['pickup_status'] === 'picked_up') { self::fail("Order {$o['order_number']} was already picked up"); }
            $open = DB::table('pickup_batch_items as i')->join('pickup_batches as b', 'b.id', '=', 'i.batch_id')->where('i.order_id', $o['id'])->whereNull('i.removed_at')
                ->where('i.handed_over', 0)->whereIn('b.status', ['draft', 'partial'])->where('b.id', '<>', $bid)->exists();
            if ($open) { self::fail("Order {$o['order_number']} is already in another open pickup batch"); }
            DB::table('pickup_batch_items')->insert(['id' => (string) Str::uuid(), 'batch_id' => $bid, 'order_id' => $o['id']]);
            Ctx::set('app.event_note', 'Added to pickup batch ' . $num);
            if ($o['pickup_status'] === 'none') { Writer::update('orders', ['id' => $o['id']], ['pickup_status' => 'requested', 'pickup_requested_at' => $o['pickup_requested_at'] ?? Dt::now()]); }
            OrderService::logEvent($o['id'], 'pickup_batch_added', 'pickup_batch', null, $num, null, null, ['batch_id' => $bid]);
            $cnt++;
        }
        if ($cnt !== count($ids)) { self::fail('Some selected orders were not found'); }
        Writer::update('pickup_batches', ['id' => $bid], ['parcel_count' => $cnt]);
        Ctx::set('app.event_note', null);
        return $bid;
    }

    public static function record_pickup_handover(array $a): mixed
    {
        Ctx::require('orders.pickup_confirm');
        $b = DB::table('pickup_batches')->where('id', $a['_batch_id'])->lockForUpdate()->first();
        if (! $b || $b->status === 'cancelled') { self::fail('Active batch not found'); }
        $ids = array_values(array_unique((array) ($a['_handed_order_ids'] ?? [])));
        if (! $ids) { self::fail('Select parcels collected by the rider'); }
        sort($ids);
        foreach ($ids as $oid) {
            $i = DB::table('pickup_batch_items')->where('batch_id', $b->id)->where('order_id', $oid)->whereNull('removed_at')->lockForUpdate()->first();
            if (! $i) { self::fail('A selected parcel is not active in this batch'); }
            if ($i->handed_over) { continue; }
            $o = DB::table('orders')->where('id', $oid)->lockForUpdate()->first();
            $o = $o ? (array) $o : null;
            if (! $o || $o['is_deleted'] || ! in_array($o['status'], ['confirmed', 'shipped'], true) || $o['pickup_status'] === 'picked_up' || $o['return_status'] !== 'none' || $o['fulfillment_status'] !== 'label_created'
                || (($o['tracking_code'] ?? '') === '' && ($o['consignment_id'] ?? '') === '')) { self::fail('Parcel is no longer eligible for handover'); }
            $cid = $o['courier_id'] ?? $b->courier_id;
            if (! empty($o['courier_self_booked'])) { $cid = null; }
            elseif ($cid === null || ($o['courier_id'] !== null && $b->courier_id !== null && $o['courier_id'] !== $b->courier_id)) { self::fail('Parcel courier does not match the batch'); }
            Ctx::set('app.event_note', 'Physical handover in ' . $b->batch_number);
            Writer::update('orders', ['id' => $oid], ['status' => 'shipped', 'courier_id' => $cid, 'pickup_status' => 'picked_up', 'picked_up_at' => Dt::now(), 'pickup_source' => 'staff', 'pickup_requested_at' => $o['pickup_requested_at'] ?? Dt::now()]);
            DB::table('pickup_batch_items')->where('id', $i->id)->update(['handed_over' => 1, 'handed_over_at' => Dt::now()]);
            $rn = trim((string) ($a['_rider_name'] ?? ''));
            OrderService::logEvent($oid, 'pickup_handover', 'pickup_batch', null, $b->batch_number, null, null, ['batch_id' => $b->id, 'rider' => $rn !== '' ? $rn : $b->rider_name]);
        }
        $items = DB::table('pickup_batch_items')->where('batch_id', $b->id)->whereNull('removed_at');
        $total = (clone $items)->count();
        $handed = (clone $items)->where('handed_over', 1)->count();
        $cl = fn ($v, $n) => trim((string) $v) === '' ? null : mb_substr(trim($v), 0, $n);
        Writer::update('pickup_batches', ['id' => $b->id], [
            'handed_count' => $handed, 'parcel_count' => $total, 'status' => $handed === 0 ? 'draft' : ($handed === $total ? 'handed_over' : 'partial'),
            'rider_name' => $cl($a['_rider_name'] ?? null, 120) ?? $b->rider_name, 'rider_phone' => $cl($a['_rider_phone'] ?? null, 20) ?? $b->rider_phone,
            'handed_over_at' => $handed > 0 ? ($b->handed_over_at ?? Dt::now()) : $b->handed_over_at,
            'handed_over_by' => $handed > 0 ? Ctx::uid() : $b->handed_over_by, 'handed_over_by_name' => $handed > 0 ? Ctx::actorName() : $b->handed_over_by_name,
        ]);
        Ctx::set('app.event_note', null);
        return null;
    }

    public static function release_pickup_remainder(array $a): mixed
    {
        Ctx::require('orders.ship');
        $reason = trim((string) ($a['_reason'] ?? ''));
        if ($reason === '' || mb_strlen($a['_reason']) > 300) { self::fail('Give a reason (up to 300 characters)'); }
        $b = DB::table('pickup_batches')->where('id', $a['_batch_id'])->lockForUpdate()->first();
        if (! $b || ! in_array($b->status, ['draft', 'partial'], true)) { self::fail('No open batch remainder'); }
        foreach (DB::table('pickup_batch_items')->where('batch_id', $b->id)->where('handed_over', 0)->whereNull('removed_at')->lockForUpdate()->get() as $i) {
            DB::table('pickup_batch_items')->where('id', $i->id)->update(['removed_at' => Dt::now()]);
            OrderService::logEvent($i->order_id, 'pickup_rescheduled', 'pickup_batch', $b->batch_number, null, $reason, null);
        }
        Writer::update('pickup_batches', ['id' => $b->id], ['parcel_count' => $b->handed_count, 'status' => $b->handed_count == 0 ? 'cancelled' : 'handed_over',
            'notes' => implode("\n", array_filter([$b->notes, 'Remainder released: ' . $reason], fn ($x) => $x !== null && $x !== ''))]);
        return null;
    }

    public static function cancel_pickup_batch(array $a): mixed
    {
        Ctx::require('orders.ship');
        $b = DB::table('pickup_batches')->where('id', $a['_batch_id'])->lockForUpdate()->first();
        if (! $b) { self::fail('Batch not found'); }
        if ($b->handed_count > 0) { self::fail('Parcels were already handed over; this batch cannot be cancelled'); }
        $reason = trim((string) ($a['_reason'] ?? ''));
        if ($reason === '') { self::fail('Give a reason for cancelling'); }
        Writer::update('pickup_batches', ['id' => $b->id], ['status' => 'cancelled', 'notes' => implode("\n", array_filter([$b->notes, 'Cancelled: ' . mb_substr($reason, 0, 300)], fn ($x) => $x !== null && $x !== ''))]);
        DB::table('pickup_batch_items')->where('batch_id', $b->id)->whereNull('removed_at')->update(['removed_at' => Dt::now()]);
        return null;
    }
}
