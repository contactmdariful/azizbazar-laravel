<?php

namespace App\Services;

use App\Services\WhatsApp\WhatsApp;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Tells a reseller something important (withdrawal paid or rejected, balance adjusted, ticket answered, account
 * approved): on WhatsApp when it is connected, else by SMS when SMS is set up. Sent after the response, never throws.
 */
final class ResellerNotify
{
    public static function send(string $resellerId, string $text): string
    {
        try {
            $phone = DB::table('resellers')->where('id', $resellerId)->value('phone');
            if (! $phone) {
                return 'no_phone';
            }
            $text = mb_substr(trim($text), 0, 900);
            if (self::whatsappReady()) {
                WhatsApp::queue('reseller', 'reseller:' . Str::uuid(), $phone, $text);
                return 'whatsapp';
            }
            $cfg = SmsService::config();
            if ($cfg && ! empty($cfg['is_enabled'])) {
                app()->terminating(fn () => SmsService::send($phone, $text));
                return 'sms';
            }
            return 'none';
        } catch (\Throwable $e) {
            report($e);
            return 'error';
        }
    }

    private static function whatsappReady(): bool
    {
        if (! WhatsApp::config()['enabled']) {
            return false;
        }
        return Cache::remember('whatsapp:connected', 60, fn () => WhatsApp::status()['state'] === 'connected');
    }

    public static function taka(float|int|string $v): string
    {
        $n = (float) $v;
        return '৳' . number_format($n, $n == floor($n) ? 0 : 2);
    }
}
