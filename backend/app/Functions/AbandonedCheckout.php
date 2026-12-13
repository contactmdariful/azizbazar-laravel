<?php

namespace App\Functions;

use App\Domain\Writer;
use App\Services\Courier\History;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Port of abandoned-checkout (save | cleanup | expire). */
final class AbandonedCheckout
{
    private static function phone(string $p): string
    {
        $n = preg_replace('/\D/', '', $p);
        return str_starts_with($n, '880') ? $n : (str_starts_with($n, '0') ? '880' . substr($n, 1) : '880' . $n);
    }

    private static function ts(int $offset = 0): string
    {
        return gmdate('Y-m-d H:i:s', time() + $offset) . '.000000';
    }

    private static function setting(string $key): mixed
    {
        $v = DB::table('site_settings')->where('key', $key)->value('value');
        return is_string($v) ? json_decode($v, true) : $v;
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        try {
            return match ($b['action'] ?? null) {
                'save' => self::save($b),
                'cleanup' => self::cleanup($b),
                'expire' => FunctionContext::ok(['success' => true, 'expired' => 0]), // live table has no status/expires_at columns
                default => FunctionContext::fail('Unknown action') + ['body' => ['success' => false, 'message' => 'Unknown action']],
            };
        } catch (\Throwable $e) {
            report($e);
            return ['status' => 500, 'body' => ['success' => false, 'message' => $e->getMessage()]];
        }
    }

    private static function bad(string $m): array
    {
        return ['status' => 400, 'body' => ['success' => false, 'message' => $m]];
    }

    private static function save(array $b): array
    {
        $phone = $b['phone'] ?? null; $name = $b['name'] ?? null; $address = $b['address'] ?? null; $device = $b['device_id'] ?? null; $cart = $b['cart_data'] ?? null; $zone = $b['shipping_zone'] ?? null;
        if (! $phone || ! $name || ! $address || ! $device) { return self::bad('Missing required fields'); }
        if (! is_array($cart) || ! array_is_list($cart) || ! $cart || count($cart) > 20) { return self::bad('Invalid cart data'); }
        $p = self::phone((string) $phone);
        $recent = DB::table('abandoned_checkouts')->where('phone', $p)->where('device_id', $device)->where('is_recovered', 0)->first(['id', 'updated_at']);
        if ($recent && time() - strtotime($recent->updated_at . ' UTC') < 60) { return FunctionContext::ok(['success' => true, 'message' => 'Rate limited, skipped', 'rateLimited' => true]); }

        $lim = self::setting('order_limit_config') ?: ['is_enabled' => true, 'time_window_hours' => 24, 'max_orders' => 1];
        if (($lim['is_enabled'] ?? true) !== false) {
            $max = $lim['max_orders'] ?? 1 ?: 1; $hours = $lim['time_window_hours'] ?? 24 ?: 24;
            $n = DB::table('orders')->where('customer_phone', $p)->where('is_deleted', 0)->whereNotIn('status', ['cancelled', 'abandoned'])->where('created_at', '>=', self::ts(-3600 * $hours))->limit($max)->count();
            if ($n >= $max) { return FunctionContext::ok(['success' => true, 'message' => 'Customer has reached order limit, skipping', 'skipped' => true]); }
        }
        $json = json_encode($cart, JSON_UNESCAPED_UNICODE);
        if ($recent) {
            DB::table('abandoned_checkouts')->where('id', $recent->id)->update(['name' => $name, 'address' => $address, 'cart_data' => $json, 'shipping_zone' => $zone ?: null, 'updated_at' => self::ts()]);
            $entryId = $recent->id;
        } else {
            $entryId = (string) Str::uuid();
            DB::table('abandoned_checkouts')->insert(['id' => $entryId, 'phone' => $p, 'name' => $name, 'address' => $address, 'device_id' => $device, 'cart_data' => $json, 'shipping_zone' => $zone ?: null]);
        }
        $rating = 50; $source = 'new_customer';
        $cached = DB::table('fraud_check_cache')->where('phone', $p)->where('expires_at', '>', self::ts())->first(['rating', 'source']);
        if ($cached) { $rating = (int) $cached->rating; $source = $cached->source; }
        else {
            try {
                $r = History::lookup($p);
                if ($r && ($r['success'] ?? false)) { $rating = $r['rating']; $source = $r['source'] ?? 'courier'; }
            } catch (\Throwable $e) { report($e); }
        }

        if ($rating >= 80 && ! DB::table('orders')->where('customer_phone', $p)->where('status', 'abandoned')->where('is_deleted', 0)->exists()) {
            $cid = DB::table('customers')->where('phone', $p)->value('id');
            if (! $cid) {
                $cid = (string) Str::uuid();
                DB::table('customers')->insert(['id' => $cid, 'name' => $name, 'phone' => $p, 'address' => $address]);
            }
            $subtotal = array_sum(array_map(fn ($i) => (float) ($i['price'] ?? 0) * ((float) ($i['quantity'] ?? 1) ?: 1), $cart));
            $ship = 0;
            if ($zone) {
                $rates = self::setting('shipping_rates');
                $ship = $zone === 'inside_dhaka' ? (($rates['inside_dhaka'] ?? 0) ?: 60) : (($rates['outside_dhaka'] ?? 0) ?: 120);
                if (! $rates) { $ship = $zone === 'inside_dhaka' ? 60 : 120; }
            }
            $oid = (string) Str::uuid();
            $num = 'ORD-' . gmdate('Ymd') . '-' . str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT);
            Writer::insert('orders', ['id' => $oid, 'order_number' => $num, 'customer_id' => $cid, 'customer_name' => $name, 'customer_phone' => $p, 'customer_address' => $address, 'shipping_zone' => $zone ?: 'inside_dhaka',
                'shipping_cost' => $ship, 'subtotal' => $subtotal, 'total' => $subtotal + $ship, 'status' => 'abandoned', 'notes' => json_encode(['cart_data' => $cart, 'source' => 'abandoned_checkout', 'rating' => $rating, 'rating_source' => $source], JSON_UNESCAPED_UNICODE),
                'device_id' => $device, 'risk_score' => max(0, 100 - $rating)]);
            DB::table('abandoned_checkouts')->where('id', $entryId)->update(['is_recovered' => 1, 'converted_order_id' => $oid]);
        }
        return FunctionContext::ok(['success' => true, 'rating' => $rating, 'ratingSource' => $source]);
    }

    private static function cleanup(array $b): array
    {
        if (empty($b['phone'])) { return self::bad('Phone required'); }
        $p = self::phone((string) $b['phone']);
        DB::table('abandoned_checkouts')->where('phone', $p)->where('is_recovered', 0)->delete();
        $o = DB::table('orders')->where('customer_phone', $p)->where('status', 'abandoned')->where('is_deleted', 0)->first(['id']);
        if ($o) {
            DB::table('abandoned_checkouts')->where('converted_order_id', $o->id)->update(['converted_order_id' => null]);
            foreach (['sms_logs', 'webhook_logs', 'payments', 'order_items'] as $t) { DB::table($t)->where('order_id', $o->id)->delete(); }
            try { Writer::delete('orders', ['id' => $o->id]); } catch (\Throwable $e) { report($e); }
        }
        return FunctionContext::ok(['success' => true]);
    }
}
