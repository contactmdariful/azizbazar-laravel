<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Ports of low-stock-notification and cooldown-notify. */
final class Alerts
{
    private static function json(string $key): ?array
    {
        $v = DB::table('site_settings')->where('key', $key)->value('value');
        $c = is_string($v) ? json_decode($v, true) : $v;
        return is_array($c) ? $c : null;
    }

    public static function lowStock(): array
    {
        $cfg = self::json('inventory_alerts');
        if (! ($cfg['is_enabled'] ?? false)) { return ['status' => 200, 'body' => ['message' => 'Inventory alerts are disabled']]; }
        if (empty($cfg['admin_phone'])) { return ['status' => 400, 'body' => ['error' => 'Admin phone number not configured']]; }
        $sms = SmsService::config();
        if (! ($sms['is_enabled'] ?? false) || empty($sms['api_key'])) { return ['status' => 400, 'body' => ['error' => 'SMS service not configured or disabled']]; }
        $store = self::json('site_info')['name_en'] ?? 'Store';
        $rows = DB::table('product_variants as v')->join('products as p', 'p.id', '=', 'v.product_id')->where('p.is_active', 1)->where('v.stock', '<=', (int) ($cfg['low_stock_threshold'] ?? 0))->orderBy('v.stock')->get(['v.stock']);
        if ($rows->isEmpty()) { return ['status' => 200, 'body' => ['message' => 'No low stock items found']]; }
        $crit = (int) ($cfg['critical_stock_threshold'] ?? 0);
        $critical = $rows->where('stock', '<=', $crit)->count();
        $low = $rows->count() - $critical;
        $c = ! empty($cfg['notify_on_critical']) ? $critical : 0;
        $l = ! empty($cfg['notify_on_low']) ? $low : 0;
        if (! $c && ! $l) { return ['status' => 200, 'body' => ['message' => 'No alerts to send based on configuration']]; }
        $msg = SmsText::stock($c, $l, $store);
        $r = SmsService::dispatch($cfg['admin_phone'], $msg, $sms['api_key'], (string) ($sms['sender_id'] ?? ''));
        DB::table('sms_logs')->insert(['id' => (string) Str::uuid(), 'phone_number' => $cfg['admin_phone'], 'message' => $msg, 'status' => $r['success'] ? 'sent' : 'failed', 'provider_response' => json_encode($r['response']),
            'error_message' => $r['error'] ?? null, 'sent_at' => $r['success'] ? now()->utc()->format('Y-m-d H:i:s.u') : null]);
        return ['status' => 200, 'body' => ['success' => $r['success'], 'message' => 'Sent ' . ($r['success'] ? 1 : 0) . '/1 notifications', 'criticalCount' => $critical, 'lowStockCount' => $low]];
    }

    public static function cooldown(): array
    {
        $pending = DB::table('order_limit_notifications')->where('is_sent', 0)->where('notify_at', '<=', now()->utc()->format('Y-m-d H:i:s.u'))->limit(50)->get();
        if ($pending->isEmpty()) { return ['status' => 200, 'body' => ['success' => true, 'sent' => 0, 'message' => 'No pending notifications']]; }
        $store = self::json('site_info')['name_en'] ?? 'Aziz Bazar';
        $sent = $failed = 0;
        foreach ($pending as $n) {
            try {
                $r = SmsService::send($n->phone, SmsText::cooldown($store), null, null);
                if (! empty($r['ok'])) {
                    DB::table('order_limit_notifications')->where('id', $n->id)->update(['is_sent' => 1, 'sent_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
                    $sent++;
                } else { $failed++; }
            } catch (\Throwable $e) { report($e); $failed++; }
        }
        return ['status' => 200, 'body' => ['success' => true, 'sent' => $sent, 'failed' => $failed, 'total' => $pending->count()]];
    }
}
