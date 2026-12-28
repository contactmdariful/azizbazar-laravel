<?php

namespace App\Services;

use App\Services\Meta\Capi;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Port of order-status-notification: SMS to customer/admins, e-mail via SMTP, Meta Purchase (CAPI). */
final class OrderNotifier
{
    private const EMAIL_TEXT = [
        'pending' => ['অর্ডার গ্রহণ করা হয়েছে', 'আপনার অর্ডার #{n} আমরা পেয়েছি। শীঘ্রই কনফার্ম করা হবে।'],
        'confirmed' => ['অর্ডার কনফার্ম হয়েছে', 'আপনার অর্ডার #{n} কনফার্ম হয়েছে এবং প্যাকেজিং চলছে।'],
        'processing' => ['অর্ডার প্রস্তুত হচ্ছে', 'আপনার অর্ডার #{n} প্যাকেজিং করা হচ্ছে।'],
        'shipped' => ['অর্ডার পাঠানো হয়েছে', 'আপনার অর্ডার #{n} কুরিয়ারে পাঠানো হয়েছে।'],
        'delivered' => ['অর্ডার ডেলিভারি হয়েছে', 'আপনার অর্ডার #{n} সফলভাবে ডেলিভারি হয়েছে। আমাদের সাথে কেনাকাটার জন্য ধন্যবাদ!'],
        'cancelled' => ['অর্ডার বাতিল হয়েছে', 'আপনার অর্ডার #{n} বাতিল করা হয়েছে। প্রশ্ন থাকলে আমাদের সাথে যোগাযোগ করুন।'],
    ];

    private static function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s.u');
    }

    private static function json(string $table, string $key): mixed
    {
        $v = DB::table($table)->where('key', $key)->value('value');
        return is_string($v) ? json_decode($v, true) : $v;
    }

    private static function orderEmail(array $p): void
    {
        $t = self::EMAIL_TEXT[$p['new_status']] ?? null;
        if (! $t) { return; }
        $s = Mailer::settings();
        if (! $s || ! $s->enabled || ! $s->send_order_updates) { return; }
        $q = DB::table('orders');
        $o = ! empty($p['order_id']) ? $q->where('id', $p['order_id'])->first() : $q->where('order_number', $p['order_number'] ?? '')->first();
        if (! $o) { return; }
        $to = DB::table('customers')->where('phone', $o->customer_phone)->whereNotNull('email')->value('email');
        if (! $to) { return; }
        $brand = $s->from_name ?: 'Aziz Bazar';
        $tc = ! empty($p['tracking_code']) ? "\n\nট্র্যাকিং কোড: {$p['tracking_code']}" : '';
        Mailer::send($to, "$brand - {$t[0]} (#{$o->order_number})", Mailer::render($brand, $t[0], "প্রিয় {$o->customer_name},\n\n" . str_replace('{n}', $o->order_number, $t[1]) . $tc), 'order_update', $s);
    }

    private static function logMeta(string $orderId, string $trigger, string $result, array $extra = []): void
    {
        try {
            DB::table('meta_event_logs')->insert(array_merge(['id' => (string) Str::uuid(), 'order_id' => $orderId, 'event_name' => 'Purchase', 'event_id' => "purchase-$orderId", 'trigger' => $trigger, 'result' => $result],
                array_map(fn ($v) => is_array($v) ? json_encode($v) : $v, $extra)));
        } catch (\Throwable $e) { report($e); }
    }

    public static function sendPurchase(string $orderId, string $trigger = 'status_change'): void
    {
        try {
            $cfg = Capi::config();
            if (! ($cfg['server_capi_enabled'] ?? false) || empty($cfg['pixel_id']) || empty($cfg['capi_access_token'])) {
                self::logMeta($orderId, $trigger, 'skipped', ['response' => ['reason' => 'Server CAPI disabled or Pixel ID / Access Token missing']]);
                return;
            }
            $o = DB::table('orders')->where('id', $orderId)->first();
            if (! $o || $o->is_deleted || ! in_array($o->status, ['confirmed', 'shipped', 'delivered'], true)) {
                self::logMeta($orderId, $trigger, 'skipped', ['response' => ['reason' => 'Order status is ' . ($o->status ?? 'unknown') . ' (needs confirmed/shipped/delivered)']]);
                return;
            }
            $tr = DB::table('order_tracking')->where('order_id', $orderId)->first();
            $consent = Capi::consent($tr->consent_choice_id ?? null);
            $offline = ! ($tr->user_agent ?? null);
            if (! $consent) {
                self::logMeta($orderId, $trigger, 'skipped', ['response' => ['reason' => "No customer advertising permission recorded — tick 'Customer agreed' and resend for chat/phone orders"]]);
                return;
            }
            if ($tr && $tr->purchase_sent_at) {
                if ($trigger !== 'status_change') { self::logMeta($orderId, $trigger, 'already_sent', ['response' => ['reason' => 'Purchase already sent successfully — not sent twice', 'sent_at' => $tr->purchase_sent_at]]); }
                return;
            }
            if ($tr) {
                $claimed = DB::table('order_tracking')->where('order_id', $orderId)->whereNull('purchase_sent_at')->update(['purchase_sent_at' => self::now(), 'purchase_event_time' => $tr->purchase_event_time ?: self::now()]);
                if (! $claimed) { return; }
            } else {
                try { DB::table('order_tracking')->insert(['order_id' => $orderId, 'purchase_sent_at' => self::now()]); } catch (\Throwable) { return; }
                $tr = DB::table('order_tracking')->where('order_id', $orderId)->first();
            }
            $items = DB::table('order_items')->where('order_id', $orderId)->get(['product_id', 'quantity', 'product_price'])->filter(fn ($i) => $i->product_id)->values();
            $time = strtotime(($tr->purchase_event_time ?: self::now()) . ' UTC');
            $user = [];
            if ($consent['matching']) {
                $c = DB::table('customers')->where('id', $o->customer_id)->first(['email', 'city', 'area']);
                $parts = array_values(array_filter(preg_split('/\s+/', trim((string) $o->customer_name))));
                $user = ['ph' => $o->customer_phone, 'em' => $c->email ?? null, 'fn' => $parts[0] ?? null, 'ln' => count($parts) > 1 ? end($parts) : null, 'ct' => ($c->city ?? null) ?: ($c->area ?? null), 'country' => 'bd', 'external_id' => $tr->external_id ?: $o->customer_id];
            }
            $user += ['fbp' => $tr->fbp, 'fbc' => $tr->fbc, 'client_ip_address' => $tr->client_ip, 'client_user_agent' => $tr->user_agent];
            $total = (float) $o->total;
            $value = $total > 0 ? $total : (float) $items->sum(fn ($i) => ((float) $i->product_price ?: 0) * ((int) $i->quantity ?: 1));
            $event = ['event_name' => 'Purchase', 'event_time' => $time, 'event_id' => "purchase-{$o->id}", 'action_source' => $offline ? 'chat' : 'website'] + (! $offline && $tr->event_source_url ? ['event_source_url' => $tr->event_source_url] : []) + [
                'user_data' => Capi::userData($user),
                'custom_data' => ['value' => $value == (int) $value ? (int) $value : $value, 'currency' => 'BDT', 'order_id' => $o->order_number, 'content_type' => 'product', 'content_ids' => $items->pluck('product_id')->all(),
                    'contents' => $items->map(fn ($i) => ['id' => $i->product_id, 'quantity' => (int) $i->quantity, 'item_price' => (float) $i->product_price])->all(), 'num_items' => (int) $items->sum('quantity')],
            ];
            if (! ($value > 0)) {
                DB::table('order_tracking')->where('order_id', $orderId)->update(['purchase_sent_at' => null, 'purchase_response' => json_encode(['skipped' => 'value_must_be_gt_0'])]);
                self::logMeta($orderId, $trigger, 'skipped', ['value' => 0, 'response' => ['reason' => 'Order value is ৳0 — Meta requires value > 0']]);
                return;
            }
            $cur = Capi::consent($tr->consent_choice_id);
            if (! $cur) { DB::table('order_tracking')->where('order_id', $orderId)->update(['purchase_sent_at' => null]); return; }
            if (! $cur['matching']) { $event['user_data'] = Capi::userData(['fbp' => $tr->fbp, 'fbc' => $tr->fbc, 'client_ip_address' => $tr->client_ip, 'client_user_agent' => $tr->user_agent]); }
            $res = Capi::send($cfg, $event);
            DB::table('order_tracking')->where('order_id', $orderId)->update(['purchase_response' => json_encode($res['body'])] + ($res['ok'] ? [] : ['purchase_sent_at' => null]));
            self::logMeta($orderId, $trigger, $res['ok'] ? 'success' : 'failed', ['http_status' => $res['status'], 'value' => $value, 'response' => $res['body']]);
        } catch (\Throwable $e) {
            report($e);
            self::logMeta($orderId, $trigger, 'error', ['response' => ['error' => $e->getMessage()]]);
        }
    }

    private static function adminNotifications(object $o, array $sms, string $store): void
    {
        try {
            $cfg = self::json('site_settings', 'admin_notification_config');
            if (! $cfg || empty($cfg['is_enabled']) || empty($cfg['phones'])) { return; }
            $msg = SmsText::adminOrder((array) $o, $store);
            foreach ($cfg['phones'] as $phone) {
                if (trim((string) $phone) === '') { continue; }
                $r = SmsService::dispatch($phone, $msg, $sms['api_key'], $sms['sender_id']);
                DB::table('sms_logs')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'order_number' => $o->order_number, 'phone' => $phone, 'phone_number' => $phone, 'message' => $msg,
                    'status' => $r['success'] ? 'sent' : 'failed', 'provider_response' => json_encode($r['response']), 'error_message' => $r['error'] ?? null, 'sent_at' => $r['success'] ? self::now() : null, 'type' => 'new_order']);
                // A second warning for a customer whose courier delivery success is under 50%.
                if ((float) ($o->risk_score ?? 0) > 50) {
                    $warn = SmsText::risk((string) $o->order_number, (string) $o->customer_phone, max(0, (int) round(100 - (float) $o->risk_score)));
                    $w = SmsService::dispatch($phone, $warn, $sms['api_key'], $sms['sender_id']);
                    DB::table('sms_logs')->insert(['id' => (string) Str::uuid(), 'order_id' => $o->id, 'order_number' => $o->order_number, 'phone' => $phone, 'phone_number' => $phone, 'message' => $warn,
                        'status' => $w['success'] ? 'sent' : 'failed', 'provider_response' => json_encode($w['response']), 'error_message' => $w['error'] ?? null, 'sent_at' => $w['success'] ? self::now() : null, 'type' => 'risk_alert']);
                }
            }
        } catch (\Throwable $e) { report($e); }
    }

    /**
     * @param bool $trusted staff session, or backend-internal call (webhooks, sync, cron)
     * @return array{status: int, body: array}
     */
    public static function handle(array $p, bool $trusted): array
    {
        $status = (string) ($p['new_status'] ?? '');
        $publicNew = false;
        if ($status === 'pending' && ! empty($p['order_id']) && preg_match('/^[0-9a-f-]{36}$/i', (string) $p['order_id'])) {
            $o = DB::table('orders')->where('id', $p['order_id'])->first(['created_at']);
            $cnt = DB::table('sms_logs')->where('order_id', $p['order_id'])->whereIn('type', ['new_order', 'new_order_customer', 'risk_alert'])->count();
            $publicNew = $o && time() - strtotime($o->created_at . ' UTC') < 900 && $cnt === 0;
            if ($o && ! $publicNew && $cnt > 0) { return ['status' => 200, 'body' => ['message' => 'Already notified']]; }
        }
        // WhatsApp copy of the order message (queued; independent of SMS and never throws).
        if ($publicNew || $trusted) {
            \App\Services\WhatsApp\WhatsAppOrders::notify($p + ['order_created' => $publicNew], $trusted || $publicNew);
        }
        if (! $publicNew && ! $trusted) {
            return $status === 'pending' ? ['status' => 200, 'body' => ['message' => 'Skipped']] : ['status' => 401, 'body' => ['error' => 'Admin access required']];
        }
        try {
            $orderId = $p['order_id'] ?? null; $orderNumber = $p['order_number'] ?? null; $tracking = $p['tracking_code'] ?? null;
            if ((! $orderId && ! $orderNumber) || $status === '') { return ['status' => 400, 'body' => ['error' => 'order_id or order_number, and new_status are required']]; }
            $resolve = fn () => $orderId ?: DB::table('orders')->where('order_number', $orderNumber)->value('id');

            if (! empty($p['purchase_only'])) {
                $oid = $resolve();
                if (! $oid) { return ['status' => 404, 'body' => ['error' => 'Order not found']]; }
                $row = DB::table('order_tracking')->where('order_id', $oid)->first();
                if ($row) { $pr = json_decode((string) $row->purchase_response, true); if (is_array($pr) && ! empty($pr['error'])) { DB::table('order_tracking')->where('order_id', $oid)->update(['purchase_sent_at' => null]); } }
                if (! empty($p['chat_consent']) && ! $publicNew) {
                    $cid = (string) Str::uuid();
                    DB::table('ad_consent_choices')->insert(['id' => $cid, 'visitor_id' => (string) Str::uuid(), 'advertising' => 1, 'matching' => ($p['chat_consent']['matching'] ?? true) !== false ? 1 : 0, 'region' => 'BD', 'notice_version' => Capi::CONSENT_VERSION]);
                    if (DB::table('order_tracking')->where('order_id', $oid)->exists()) {
                        DB::table('order_tracking')->where('order_id', $oid)->update(['consent_choice_id' => $cid]);
                    } else {
                        DB::table('order_tracking')->insert(['order_id' => $oid, 'consent_choice_id' => $cid, 'purchase_event_time' => DB::table('orders')->where('id', $oid)->value('created_at') ?: self::now()]);
                    }
                }
                self::sendPurchase($oid, ! empty($p['chat_consent']) ? 'staff_consent' : 'manual_retry');
                $tr = DB::table('order_tracking')->where('order_id', $oid)->first(['purchase_sent_at', 'purchase_response']);
                return ['status' => 200, 'body' => ['success' => (bool) ($tr->purchase_sent_at ?? null), 'tracking' => $tr ? ['purchase_sent_at' => $tr->purchase_sent_at, 'purchase_response' => json_decode((string) $tr->purchase_response, true)] : null]];
            }
            if (! isset(SmsText::TEMPLATES[$status])) { return ['status' => 200, 'body' => ['message' => 'No notification configured for this status']]; }
            if (in_array($status, ['confirmed', 'shipped', 'delivered'], true) && ($oid = $resolve())) {
                self::sendPurchase($oid);
                try { \App\Services\Marketing\AdPurchases::tiktok($oid); } catch (\Throwable $e) { report($e); }
            }
            try { self::orderEmail(['order_id' => $orderId, 'order_number' => $orderNumber, 'new_status' => $status, 'tracking_code' => $tracking]); } catch (\Throwable $e) { report($e); }

            $cfg = SmsService::config();
            if (! $cfg) { return ['status' => 400, 'body' => ['error' => 'SMS not configured']]; }
            $siteInfo = self::json('site_settings', 'site_info') ?: [];
            if ($status === 'pending' && ! empty($cfg['api_key']) && ! empty($cfg['sender_id'])) {
                $o = DB::table('orders')->where($orderId ? 'id' : 'order_number', $orderId ?: $orderNumber)->first(['id', 'order_number', 'customer_name', 'customer_phone', 'customer_address', 'total', 'risk_score']);
                if ($o) { self::adminNotifications($o, $cfg, $siteInfo['name_en'] ?? 'Aziz Bazar'); }
            }
            if (empty($cfg['is_enabled'])) { return ['status' => 200, 'body' => ['message' => 'SMS notifications disabled']]; }
            $order = DB::table('orders')->where($orderId ? 'id' : 'order_number', $orderId ?: $orderNumber)->first();
            if (! $order) { return ['status' => 404, 'body' => ['error' => 'Order not found']]; }
            $store = $siteInfo['name_en'] ?? 'Our Store';
            $courierCode = $order->courier_id ? DB::table('couriers')->where('id', $order->courier_id)->value('code') : null;
            $domain = $siteInfo['domain'] ?? 'azizbazar.com';
            $tc = $tracking ?: $order->tracking_code;
            $link = "https://$domain/track-order?order={$order->order_number}";
            if ($tc && $courierCode) {
                $link = match ($courierCode) {
                    'steadfast' => "https://steadfast.com.bd/t/$tc",
                    'pathao' => 'https://merchant.pathao.com/tracking?consignment_id=' . ($order->consignment_id ?: $tc),
                    'redx' => "https://redx.com.bd/track-parcel/?trackingId=$tc",
                    default => $link,
                };
            }
            $msg = SmsText::order($status, ['order_number' => $order->order_number, 'tracking_code' => $tc, 'tracking_link' => $link, 'store_name' => $store]);
            $r = SmsService::dispatch($order->customer_phone, $msg, (string) ($cfg['api_key'] ?? ''), (string) ($cfg['sender_id'] ?? ''));
            DB::table('sms_logs')->insert(['id' => (string) Str::uuid(), 'order_id' => $order->id, 'order_number' => $order->order_number, 'phone' => $order->customer_phone, 'phone_number' => $order->customer_phone, 'message' => $msg,
                'status' => $r['success'] ? 'sent' : 'failed', 'provider_response' => json_encode($r['response']), 'error_message' => $r['error'] ?? null, 'sent_at' => $r['success'] ? self::now() : null,
                'type' => $status === 'pending' ? 'new_order_customer' : 'order_status']);
            return ['status' => $r['success'] ? 200 : 500, 'body' => ['success' => $r['success'], 'message' => $r['success'] ? 'Notification sent' : 'Failed to send notification', 'error' => $r['error'] ?? null]];
        } catch (\Throwable $e) {
            report($e);
            return ['status' => 500, 'body' => ['error' => 'Internal server error', 'details' => $e->getMessage()]];
        }
    }
}
