<?php

namespace App\Services\Courier;

/** Port of _shared/courier-status.ts (status mapping rules unchanged). */
final class CourierStatus
{
    public const DETAILED_ALL = ['booked', 'picked_up', 'in_transit', 'out_for_delivery', 'delivery_pending', 'hold', 'delivered', 'partial_delivered', 'delivery_failed', 'customer_refused', 'return_initiated', 'return_in_transit', 'returned_to_merchant', 'cancelled', 'unknown'];

    private const COARSE = [
        'steadfast' => ['pending' => 'shipped', 'in_review' => 'shipped', 'delivered' => 'delivered', 'partial_delivered' => 'delivered', 'delivered_approval_pending' => 'shipped', 'partial_delivered_approval_pending' => 'shipped', 'cancelled' => 'cancelled', 'cancelled_approval_pending' => 'shipped', 'hold' => 'shipped', 'in_transit' => 'shipped', 'unknown' => 'shipped', 'unknown_approval_pending' => 'shipped'],
        'pathao' => ['pending' => 'shipped', 'picked' => 'shipped', 'in_transit' => 'shipped', 'out_for_delivery' => 'shipped', 'delivered' => 'delivered', 'partial_delivery' => 'delivered', 'returned' => 'returned', 'return_in_transit' => 'shipped', 'returned_to_merchant' => 'returned', 'cancelled' => 'cancelled', 'hold' => 'shipped'],
        'redx' => ['pending' => 'shipped', 'pickup' => 'shipped', 'in_transit' => 'shipped', 'delivered' => 'delivered', 'return' => 'returned', 'return_in_transit' => 'shipped', 'cancelled' => 'cancelled'],
    ];

    private const DETAILED = [
        'steadfast' => ['in_review' => 'booked', 'pending' => 'in_transit', 'hold' => 'hold', 'in_transit' => 'in_transit', 'delivered' => 'delivered', 'partial_delivered' => 'partial_delivered',
            'delivered_approval_pending' => 'delivery_pending', 'partial_delivered_approval_pending' => 'delivery_pending', 'cancelled' => 'return_initiated', 'cancelled_approval_pending' => 'delivery_failed',
            'unknown' => 'unknown', 'unknown_approval_pending' => 'unknown'],
        'pathao' => ['pending' => 'booked', 'pickup_requested' => 'booked', 'assigned_for_pickup' => 'booked', 'pickup_failed' => 'booked', 'pickup_cancelled' => 'cancelled', 'picked' => 'picked_up', 'in_transit' => 'in_transit',
            'at_the_sorting_hub' => 'in_transit', 'received_at_last_mile_hub' => 'in_transit', 'assigned_for_delivery' => 'out_for_delivery', 'out_for_delivery' => 'out_for_delivery', 'on_hold' => 'hold', 'hold' => 'hold',
            'delivered' => 'delivered', 'partial_delivery' => 'partial_delivered', 'delivery_failed' => 'delivery_failed', 'return' => 'return_initiated', 'return_in_transit' => 'return_in_transit',
            'returned' => 'returned_to_merchant', 'returned_to_merchant' => 'returned_to_merchant', 'paid_return' => 'returned_to_merchant', 'exchange' => 'return_initiated', 'cancelled' => 'cancelled'],
        'redx' => ['pending' => 'booked', 'pickup_pending' => 'booked', 'pickup' => 'picked_up', 'picked_up' => 'picked_up', 'in_transit' => 'in_transit', 'ready_for_delivery' => 'out_for_delivery',
            'delivery_in_progress' => 'out_for_delivery', 'hold' => 'hold', 'delivered' => 'delivered', 'agent_hold' => 'hold', 'return' => 'return_initiated', 'agent_returning' => 'return_in_transit',
            'return_in_transit' => 'return_in_transit', 'returned' => 'returned_to_merchant', 'cancelled' => 'cancelled'],
    ];

    public static function normalize(string $v): string
    {
        return preg_replace('/[\s-]+/', '_', strtolower(trim($v)));
    }

    public static function coarse(string $courier, string $received, string $current): ?string
    {
        $next = self::COARSE[$courier][self::normalize($received)] ?? null;
        if (! $next) { return null; }
        if (in_array($current, ['returned', 'cancelled'], true) && $next !== $current) { return $current; }
        if ($current === 'delivered' && ! in_array($next, ['delivered', 'returned'], true)) { return $current; }
        return $next;
    }

    public static function detailed(string $courier, string $received): string
    {
        $k = self::normalize($received);
        return self::DETAILED[$courier][$k] ?? (in_array($k, self::DETAILED_ALL, true) ? $k : 'unknown');
    }

    public static function parseEventTime(mixed $v): ?string
    {
        if (! is_string($v) || $v === '') { return null; }
        $t = strtotime($v);
        if ($t === false) { return null; }
        return $t > time() + 86400 ? null : gmdate('Y-m-d\TH:i:s.v\Z', $t);
    }

    public static function validIdentifier(mixed $v): bool
    {
        return is_string($v) && preg_match('/^[a-zA-Z0-9_-]{1,120}$/', $v) === 1;
    }

    public static function message(mixed $details): ?string
    {
        if (! is_array($details)) { return null; }
        $parcel = isset($details['parcel']) && is_array($details['parcel']) ? $details['parcel'] : $details;
        foreach ([$parcel['tracking_message'] ?? null, $parcel['note'] ?? null, $parcel['message'] ?? null, $parcel['remarks'] ?? null, $details['message'] ?? null] as $v) {
            if (is_string($v) && trim($v) !== '') { return mb_substr(trim($v), 0, 1000); }
        }
        return null;
    }

    public static function noteOnlyCallback(array $body, string $status): bool
    {
        return $status === '' && ($body['notification_type'] ?? null) === 'tracking_update' && self::message($body) !== null;
    }

    public static function customerNote(mixed $value): ?string
    {
        if (! is_string($value) || trim($value) === '') { return null; }
        $n = trim($value);
        if (preg_match('/"(?:cart_data|rating_source)"\s*:|["\']?source["\']?\s*:\s*["\']abandoned_checkout/', $n)) { return null; }
        if (str_starts_with($n, '{') || str_starts_with($n, '[')) {
            $p = json_decode($n, true);
            if (json_last_error() === JSON_ERROR_NONE && is_array($p)) { return null; }
        }
        return $n;
    }
}
