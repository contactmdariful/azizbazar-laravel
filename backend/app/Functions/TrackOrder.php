<?php

namespace App\Functions;

use Illuminate\Support\Facades\DB;

final class TrackOrder
{
    public static function handle(array $b, FunctionContext $c): array
    {
        $phone = $b['phone'] ?? null; $num = $b['order_number'] ?? null;
        if (! $phone && ! $num) { return FunctionContext::fail('Phone number or Order ID is required'); }
        $q = DB::table('orders')->where('is_deleted', 0)->orderByDesc('created_at');
        if ($num && is_string($num)) {
            $q->where('order_number', trim($num));
        } elseif ($phone && is_string($phone)) {
            $p = preg_replace('/\D/', '', $phone);
            $p = str_starts_with($p, '880') ? $p : (str_starts_with($p, '0') ? '880' . substr($p, 1) : '880' . $p);
            if (! preg_match('/^880[13-9]\d{9}$/', $p)) { return FunctionContext::fail('Invalid phone number'); }
            $q->where('customer_phone', $p);
        } else {
            return FunctionContext::ok(['orders' => []]);
        }
        $orders = $q->get();
        if ($orders->isEmpty()) { return FunctionContext::ok(['orders' => []]); }
        $items = DB::table('order_items')->whereIn('order_id', $orders->pluck('id'))->get();
        $pids = $items->pluck('product_id')->filter()->unique()->values();
        $img = [];
        foreach (DB::table('product_images')->whereIn('product_id', $pids)->orderBy('sort_order')->get(['product_id', 'image_url']) as $i) { $img[$i->product_id] ??= $i->image_url; }
        $out = $orders->map(function ($o) use ($items, $img) {
            $o = (array) $o; unset($o['hold_reason'], $o['held_by_name']);
            $o['items'] = $items->where('order_id', $o['id'])->map(fn ($i) => (array) $i + ['image_url' => $img[$i->product_id] ?? null])->values()->all();
            return $o;
        })->values()->all();
        return FunctionContext::ok(['orders' => $out]);
    }
}
