<?php

namespace App\Services\Marketing;

use App\Functions\TiktokEvents;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Reports an order to TikTok (Events API) as a purchase only AFTER staff confirm it — once per order
 * (event id purchase_<order id>), from the same status-change notification that sends Meta's Purchase.
 * Does nothing until TikTok's Events API is switched on with a token (Admin → Marketing → TikTok).
 */
final class AdPurchases
{
    public const ELIGIBLE = ['confirmed', 'shipped', 'delivered'];

    private const MAX_TRIES = 8;

    public static function tiktok(string $orderId): ?array
    {
        $cred = TiktokEvents::credentials();
        if ($cred === null) {
            return null;
        }
        $o = DB::table('orders')->where('id', $orderId)->first();
        if (! $o || $o->is_deleted || ! in_array($o->status, self::ELIGIBLE, true)) {
            return null;
        }
        $done = DB::table('ad_purchase_events')->where(['order_id' => $o->id, 'platform' => 'tiktok'])->first();
        if ($done && ($done->status === 'sent' || $done->retry_count >= self::MAX_TRIES)) {
            return null;
        }
        $items = DB::table('order_items')->where('order_id', $o->id)->orderBy('created_at')->orderBy('id')->get(['product_id', 'product_name', 'product_price', 'quantity']);
        $email = $o->customer_id ? strtolower(trim((string) DB::table('customers')->where('id', $o->customer_id)->value('email'))) : '';
        $user = array_filter([
            'phone' => ($phone = TiktokEvents::phoneE164((string) $o->customer_phone)) ? TiktokEvents::hash($phone) : null,
            'email' => $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) ? TiktokEvents::hash($email) : null,
            'ip' => $o->ip_address ?? null,
        ], fn ($x) => $x !== null && $x !== '');
        $confirmed = DB::table('order_events')->where('order_id', $o->id)->where('field', 'status')->where('to_value', 'confirmed')->orderBy('created_at')->value('created_at');
        $eventId = 'purchase_' . $o->id;
        $event = [
            'event' => 'CompletePayment',
            'event_time' => min(time(), (int) Carbon::parse($confirmed ?? $o->created_at, 'UTC')->format('U')),
            'event_id' => $eventId,
            'user' => $user,
            'properties' => [
                'content_type' => 'product', 'currency' => 'BDT', 'value' => (float) $o->total,
                'contents' => $items->map(fn ($i) => ['content_id' => (string) $i->product_id, 'content_name' => (string) $i->product_name, 'quantity' => (int) $i->quantity, 'price' => (float) $i->product_price])->all(),
            ],
            'page' => ['url' => 'https://' . (parse_url((string) config('app.url'), PHP_URL_HOST) ?: 'azizbazar.com') . '/'],
        ];
        [$ok, $message] = TiktokEvents::post($event, $cred);
        $now = now('UTC')->format('Y-m-d H:i:s');
        $row = ['event_id' => $eventId, 'status' => $ok ? 'sent' : 'failed', 'error_message' => $ok ? null : $message, 'last_try_at' => $now, 'sent_at' => $ok ? $now : null];
        if ($done) {
            DB::table('ad_purchase_events')->where(['order_id' => $o->id, 'platform' => 'tiktok'])->update($row + ['retry_count' => $done->retry_count + 1]);
        } else {
            DB::table('ad_purchase_events')->insert($row + ['order_id' => $o->id, 'platform' => 'tiktok', 'retry_count' => 0]);
        }
        return [$ok, $message];
    }
}
