<?php

namespace App\Domain;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class OrderService
{
    /** order_status_transition_allowed() */
    public static function transitionAllowed(string $from, string $to, bool $system = false): bool
    {
        if ($from === $to) {
            return true;
        }
        return match ($from) {
            'abandoned' => in_array($to, ['pending', 'confirmed', 'cancelled'], true),
            'pending' => in_array($to, ['confirmed', 'shipped', 'cancelled'], true),
            'confirmed' => in_array($to, ['pending', 'shipped', 'cancelled'], true) || ($system && $to === 'delivered'),
            'shipped' => in_array($to, ['confirmed', 'delivered', 'returned', 'cancelled'], true),
            'delivered' => $to === 'returned',
            'cancelled' => in_array($to, ['pending', 'confirmed'], true),
            default => false,
        };
    }

    /** log_order_event() */
    public static function logEvent(string $orderId, string $type, ?string $field, ?string $from, ?string $to, ?string $reason, ?string $note, ?array $meta = null): void
    {
        $uid = Ctx::uid();
        DB::table('order_events')->insert([
            'id' => (string) Str::uuid(), 'order_id' => $orderId, 'event_type' => $type, 'field' => $field, 'from_value' => $from, 'to_value' => $to,
            'reason' => $reason ?? Ctx::get('app.event_reason'), 'note' => $note ?? Ctx::get('app.event_note'),
            'source' => Ctx::get('app.event_source') ?? ($uid === null ? 'system' : 'staff'),
            'actor_id' => $uid, 'actor_name' => $uid === null ? null : Ctx::actorName(),
            'metadata' => $meta === null ? null : json_encode($meta, JSON_UNESCAPED_UNICODE),
        ]);
    }

    /** orders_log_changes trigger */
    public static function logChanges(string $op, ?array $o, array $n): void
    {
        $id = $n['id'];
        $s = fn ($v) => $v === null ? null : (string) $v;
        if ($op === 'insert') {
            self::logEvent($id, 'order_created', 'status', null, $n['status'], null, null);
            return;
        }
        $d = fn ($c) => Writer::distinct($n[$c] ?? null, $o[$c] ?? null);
        if ($d('status')) { self::logEvent($id, 'status_changed', 'status', $o['status'], $n['status'], null, null); }
        if ($d('fulfillment_status')) { self::logEvent($id, 'fulfillment_changed', 'fulfillment_status', $o['fulfillment_status'], $n['fulfillment_status'], null, null); }
        if ($d('pickup_status')) { self::logEvent($id, 'pickup_changed', 'pickup_status', $o['pickup_status'], $n['pickup_status'], null, null); }
        if ($d('courier_status')) { self::logEvent($id, 'courier_status_changed', 'courier_status', $o['courier_status'], $n['courier_status'], null, null, ['raw' => $n['courier_status_raw'] ?? null]); }
        if ($d('return_status')) { self::logEvent($id, 'return_changed', 'return_status', $o['return_status'], $n['return_status'], null, null); }
        if ($d('tracking_code') || $d('consignment_id')) {
            self::logEvent($id, 'tracking_changed', 'tracking_code', $s($o['tracking_code'] ?? $o['consignment_id']), $s($n['tracking_code'] ?? $n['consignment_id']), null, null);
        }
        if ($d('courier_id')) { self::logEvent($id, 'courier_changed', 'courier_id', $s($o['courier_id']), $s($n['courier_id']), null, null); }
        if ($d('is_deleted')) {
            self::logEvent($id, $n['is_deleted'] ? 'moved_to_trash' : 'restored', 'is_deleted', $n['is_deleted'] ? 'false' : 'true', $n['is_deleted'] ? 'true' : 'false', null, null);
        }
    }

    public static function refreshException(string $orderId): void
    {
        $has = DB::table('order_courier_notes')->where('order_id', $orderId)->where('requires_follow_up', 1)->whereNull('resolved_at')->exists();
        DB::table('orders')->where('id', $orderId)->update(['has_open_exception' => $has ? 1 : 0]);
    }

    /** ensure_order_return() */
    public static function ensureReturn(string $orderId, ?string $reason, string $source): string
    {
        $r = DB::table('order_returns')->where('order_id', $orderId)->first();
        if ($r) {
            if ($r->reason === null && $reason !== null) {
                DB::table('order_returns')->where('id', $r->id)->update(['reason' => $reason]);
            }
            return $r->id;
        }
        $id = (string) Str::uuid();
        DB::table('order_returns')->insert(['id' => $id, 'order_id' => $orderId, 'reason' => $reason, 'initiated_source' => $source]);
        return $id;
    }

    public static function pickupEvidence(array $o): bool
    {
        if (($o['pickup_status'] ?? null) !== 'picked_up') {
            return false;
        }
        if (($o['pickup_source'] ?? null) === 'staff') {
            return true;
        }
        return DB::table('courier_tracking_events')->where('order_id', $o['id'])->where('raw_status', '<>', 'tracking_update')
            ->where(fn ($q) => $q->whereIn('normalized_status', ['picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'partial_delivered', 'return_in_transit', 'returned_to_merchant'])
                ->orWhere(fn ($w) => $w->whereRaw('lower(provider) = ?', ['steadfast'])->whereRaw('lower(raw_status) = ?', ['pending'])))->exists();
    }
}
