<?php

namespace App\Services;

/** Exact ports of supabase/functions/_shared/sms.ts (GSM-7 single-message texts). */
final class SmsText
{
    public const TEMPLATES = [
        'pending' => 'Order #{order_number} received. We will confirm shortly. - {store_name}',
        'confirmed' => 'Order #{order_number} confirmed. Being packed. - {store_name}',
        'shipped' => 'Order #{order_number} shipped. Track: {tracking_link} - {store_name}',
        'delivered' => 'Order #{order_number} delivered. Thank you! - {store_name}',
        'out_for_delivery' => 'Order #{order_number} out for delivery. Keep your phone nearby. - {store_name}',
        'advance_payment_received' => 'Advance Tk {amount} received for order #{order_number}. Confirmed. - {store_name}',
    ];

    public static function single(string $text): string
    {
        $m = trim(str_replace(['৳', '“', '”', '‘', '’', '–', '—'], ['Tk ', '"', '"', "'", "'", '-', '-'], $text));
        if ($m === '' || ! preg_match('/^[\r\n !"#$%&\'()*+,\-.\/0-9:;<=>?@A-Z_a-z]*$/', $m)) {
            throw new \RuntimeException('SMS must use English letters, numbers and standard punctuation only.');
        }
        if (strlen($m) > 160) {
            throw new \RuntimeException('SMS exceeds the 160-character single-message limit. Shorten it before sending.');
        }
        return $m;
    }

    public static function label(mixed $v, string $fallback = 'Aziz Bazar', int $limit = 20): string
    {
        $s = (string) ($v ?? '');
        if (class_exists(\Normalizer::class)) { $s = \Normalizer::normalize($s, \Normalizer::FORM_KD) ?: $s; }
        $s = trim(mb_substr(trim(preg_replace('/[^A-Za-z0-9 .\-]/', '', $s)), 0, $limit));
        return $s !== '' ? $s : $fallback;
    }

    public static function order(string $status, array $d): string
    {
        $t = self::TEMPLATES[$status] ?? throw new \RuntimeException('Unknown SMS status');
        $base = str_replace(['{order_number}', '{store_name}', '{amount}'], [$d['order_number'], self::label($d['store_name'] ?? null), (string) ($d['amount'] ?? 0)], $t);
        if ($status !== 'shipped') { return self::single($base); }
        foreach ([$d['tracking_link'] ?? null, $d['tracking_code'] ?? null] as $tr) {
            if (! $tr) { continue; }
            try { return self::single(str_replace('{tracking_link}', $tr, $base)); } catch (\Throwable) { }
        }
        return self::single("Order #{$d['order_number']} shipped. Check your order for tracking. - " . self::label($d['store_name'] ?? null));
    }

    public static function otp(string $code, int $minutes): string
    {
        if (! preg_match('/^\d{6}$/', $code) || ! in_array($minutes, [5, 10], true)) { throw new \RuntimeException('Invalid OTP message'); }
        return self::single("Aziz Bazar OTP: $code. Valid $minutes mins. Do not share.");
    }

    public static function adminOrder(array $d, string $store): string
    {
        return self::single("New order #{$d['order_number']}: " . self::label($d['customer_name'], 'Customer', 15) . ", Tk {$d['total']}, Ph {$d['customer_phone']}. " . self::label($store));
    }

    public static function confirmReminder(string $orderNumber, string $storePhone, ?string $store = null): string
    {
        $p = preg_replace('/[^\d+]/', '', $storePhone);
        if (! preg_match('/^\+?\d{10,14}$/', $p)) { throw new \RuntimeException('Add a valid store phone number in Footer settings first.'); }
        return self::single("Order #$orderNumber needs your confirmation. We could not reach you. Please call $p. - " . self::label($store));
    }

    public static function risk(string $order, string $phone, float|int $rating): string
    {
        return self::single("Risk order #$order. Ph $phone. Success $rating%. Check admin panel.");
    }

    public static function stock(int $critical, int $low, string $store): string
    {
        return self::single("Stock alert: $critical critical, $low low variants. Check Inventory. - " . self::label($store));
    }

    public static function cooldown(string $store): string
    {
        return self::single('Your order limit has reset. You can order again. - ' . self::label($store));
    }

    public static function paymentFailed(string $order, mixed $amount, string $store, string $retryUrl): string
    {
        $base = "Payment Tk $amount failed for order #$order.";
        $brand = self::label($store);
        try { return self::single("$base Retry: $retryUrl - $brand"); } catch (\Throwable) { return self::single("$base Please retry from your order page. - $brand"); }
    }
}
