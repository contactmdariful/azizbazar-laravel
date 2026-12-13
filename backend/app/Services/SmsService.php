<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/** BulkSMSBD sender (config in site_settings.sms_config) + sms_logs, as send-sms did. */
final class SmsService
{
    public static function format(string $phone): string
    {
        $c = preg_replace('/\D/', '', $phone);
        if (str_starts_with($c, '0')) { $c = '88' . $c; }
        if (! str_starts_with($c, '88')) { $c = '88' . $c; }
        return $c;
    }

    public static function config(): ?array
    {
        $v = DB::table('site_settings')->where('key', 'sms_config')->value('value');
        $c = is_string($v) ? json_decode($v, true) : $v;
        return is_array($c) && $c ? $c : null;
    }

    /** Raw provider call, no logging. @return array{success: bool, response: mixed, error?: string} */
    public static function dispatch(string $phone, string $message, string $apiKey, string $senderId): array
    {
        try {
            $res = Http::asForm()->timeout(20)->post('https://bulksmsbd.net/api/smsapi', ['api_key' => $apiKey, 'senderid' => $senderId, 'number' => self::format($phone), 'message' => SmsText::single($message)]);
            $r = $res->json();
            $code = is_array($r) ? ($r['response_code'] ?? null) : null;
            if (in_array($code, [200, 202], true)) { return ['success' => true, 'response' => $r]; }
            return ['success' => false, 'response' => $r, 'error' => (is_array($r) ? ($r['error_message'] ?? null) : null) ?: 'Failed with code: ' . json_encode($code)];
        } catch (\Throwable $e) {
            return ['success' => false, 'response' => null, 'error' => $e->getMessage()];
        }
    }

    /** Full flow with config check and log row. @return array{ok: bool, status: int, body: array} */
    public static function send(string $phone, string $rawMessage, ?string $orderId = null, ?string $orderNumber = null): array
    {
        try {
            $message = SmsText::single($rawMessage);
        } catch (\Throwable $e) {
            return ['ok' => false, 'status' => 400, 'body' => ['error' => $e->getMessage()]];
        }
        $log = fn (array $x) => DB::table('sms_logs')->insert(array_merge(['id' => (string) Str::uuid(), 'order_id' => $orderId, 'order_number' => $orderNumber, 'phone' => $phone, 'phone_number' => $phone, 'message' => $message], $x));
        $cfg = self::config();
        if (! $cfg) {
            $log(['status' => 'failed', 'error_message' => 'SMS not configured']);
            return ['ok' => false, 'status' => 400, 'body' => ['error' => 'SMS service not configured']];
        }
        if (empty($cfg['is_enabled'])) { return ['ok' => false, 'status' => 400, 'body' => ['error' => 'SMS notifications are disabled']]; }
        $r = self::dispatch($phone, $message, (string) ($cfg['api_key'] ?? ''), (string) ($cfg['sender_id'] ?? ''));
        $log(['status' => $r['success'] ? 'sent' : 'failed', 'provider_response' => json_encode($r['response']), 'error_message' => $r['error'] ?? null, 'sent_at' => $r['success'] ? now()->utc()->format('Y-m-d H:i:s.u') : null]);
        return $r['success'] ? ['ok' => true, 'status' => 200, 'body' => ['success' => true, 'response' => $r['response']]]
            : ['ok' => false, 'status' => 500, 'body' => ['error' => $r['error'], 'details' => $r['response']]];
    }
}
