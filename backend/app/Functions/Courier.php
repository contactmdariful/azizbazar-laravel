<?php

namespace App\Functions;

use App\Domain\Writer;
use App\Services\Courier\CourierStatus;
use App\Services\Courier\CourierTracking as T;
use App\Services\OrderNotifier;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** Port of the "courier" edge function. Action = last path segment (/functions/courier/{action}). */
final class Courier
{
    private static function phone(string $p): string
    {
        $c = preg_replace('/[^0-9]/', '', $p);
        if (strlen($c) === 13 && str_starts_with($c, '880')) { return '0' . substr($c, 3); }
        if (strlen($c) === 13 && str_starts_with($c, '88')) { return '0' . substr($c, 2); }
        return $c;
    }

    private static function fetch(array $r, ?string $key, ?string $secret): array
    {
        $b = $r + [];
        $name = $r['_c'];
        $inv = $r['invoice_number'] ?? $r['order_id'];
        $amt = $r['amount_to_collect'] ?? 0;
        if ($name === 'pathao') {
            if (! $key || ! $secret) { throw new \RuntimeException('Pathao API credentials not configured'); }
            $tok = T::pathaoToken($key, $secret);
            $res = Http::withToken($tok)->acceptJson()->timeout(30)->post(T::PATHAO . '/aladdin/api/v1/orders', [
                'store_id' => $r['store_id'] ?? '', 'merchant_order_id' => $inv, 'recipient_name' => $r['recipient_name'], 'recipient_phone' => self::phone($r['recipient_phone']),
                'recipient_address' => $r['recipient_address'], 'recipient_city' => $r['recipient_city'] ?? 1, 'recipient_zone' => $r['recipient_zone'] ?? 1, 'recipient_area' => $r['recipient_area'] ?? 1,
                'delivery_type' => 48, 'item_type' => 2, 'special_instruction' => $r['special_instruction'] ?? '', 'item_quantity' => 1, 'item_weight' => $r['item_weight'] ?? 0.5,
                'amount_to_collect' => $amt, 'item_description' => $r['item_description'] ?? 'Aziz Bazar Items']);
            if (! $res->successful()) { throw new \RuntimeException('Pathao order creation failed: ' . $res->body()); }
            $id = (string) ($res->json('data.consignment_id') ?? '');
            return ['consignment_id' => $id, 'tracking_code' => $id];
        }
        if ($name === 'steadfast') {
            if (! $key || ! $secret) { throw new \RuntimeException('Steadfast API credentials not configured'); }
            $res = Http::withHeaders(['Api-Key' => $key, 'Secret-Key' => $secret])->acceptJson()->timeout(30)->post(T::STEADFAST . '/create_order', [
                'invoice' => $inv, 'recipient_name' => $r['recipient_name'], 'recipient_phone' => self::phone($r['recipient_phone']), 'recipient_address' => $r['recipient_address'],
                'cod_amount' => $amt, 'note' => $r['special_instruction'] ?? '']);
            if (! $res->successful()) {
                $t = trim($res->body());
                throw new \RuntimeException(str_starts_with($t, '<') ? "Steadfast server error (HTTP {$res->status()}). সার্ভার সাময়িকভাবে অনুপলব্ধ — কিছুক্ষণ পরে আবার চেষ্টা করুন।" : "Steadfast order creation failed: $t");
            }
            return ['consignment_id' => (string) ($res->json('consignment.consignment_id') ?? ''), 'tracking_code' => (string) ($res->json('consignment.tracking_code') ?? '')];
        }
        if ($name === 'redx') {
            if (! $key) { throw new \RuntimeException('RedX API credentials not configured'); }
            $res = Http::withHeaders(['API-ACCESS-TOKEN' => "Bearer $key"])->acceptJson()->timeout(30)->post(T::REDX . '/parcel', [
                'customer_name' => $r['recipient_name'], 'customer_phone' => self::phone($r['recipient_phone']), 'delivery_area' => $r['recipient_area'] ?? 'Dhaka', 'delivery_area_id' => $r['recipient_zone'] ?? 1,
                'customer_address' => $r['recipient_address'], 'merchant_invoice_id' => $inv, 'cash_collection_amount' => (string) $amt, 'parcel_weight' => (string) ($r['item_weight'] ?? 500),
                'instruction' => $r['special_instruction'] ?? '', 'value' => (string) $amt, 'pickup_store_id' => $r['store_id'] ?? '',
                'parcel_details_json' => json_encode([['name' => $r['item_description'] ?? 'Aziz Bazar Items', 'category' => 'Fashion', 'value' => $amt]])]);
            if (! $res->successful()) { throw new \RuntimeException('RedX order creation failed: ' . $res->body()); }
            $id = (string) ($res->json('tracking_id') ?? '');
            return ['consignment_id' => $id, 'tracking_code' => $id];
        }
        throw new \InvalidArgumentException("Unsupported courier: $name");
    }

    public static function handle(array $body, FunctionContext $c): array
    {
        if (! $c->system) {
            if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
            $ok = DB::table('user_roles')->where('user_id', $c->user->getKey())->whereIn('role', ['admin', 'super_admin', 'manager'])->exists();
            if (! $ok) { return FunctionContext::fail('Admin access required', 403); }
        }
        $action = (string) $c->request->attributes->get('fn_action', '');
        $method = $c->request->method();
        try {
            if ($action === 'create-consignment' && $method === 'POST') { return self::create($body); }
            if (in_array($action, ['track', 'sync-status'], true) && $method === 'POST') { return self::trackOrSync($body, $action === 'sync-status'); }
            if ($action === 'get-areas' && $method === 'GET') {
                $code = (string) $c->request->query('courier', '');
                if ($code === '') { return FunctionContext::fail('Courier code required'); }
                if (! DB::table('couriers')->where('code', strtolower($code))->where('is_active', 1)->exists()) { return FunctionContext::fail("Courier $code not found or inactive", 404); }
                return FunctionContext::ok(['success' => true, 'areas' => [], 'message' => 'Area fetching for specific courier not yet implemented']);
            }
            return FunctionContext::fail('Invalid action');
        } catch (\Throwable $e) {
            if (! $e instanceof \RuntimeException && ! $e instanceof \InvalidArgumentException) { report($e); }
            return FunctionContext::fail($e->getMessage() ?: 'Internal server error', 500);
        }
    }

    /** Cash the courier must collect from the customer for this order. */
    public static function collectAmount(array $o): float
    {
        $paid = (($o['advance_payment_status'] ?? null) === 'paid' ? (float) ($o['advance_payment_amount'] ?? 0) : 0.0) + (float) ($o['reseller_customer_paid'] ?? 0);
        return round(max(0.0, (float) ($o['total'] ?? 0) - $paid), 2);
    }

    private static function create(array $b): array
    {
        $code = strtolower((string) ($b['courier_code'] ?? ''));
        $oid = (string) ($b['order_id'] ?? '');
        $o = DB::table('orders')->where('id', $oid)->where('is_deleted', 0)->first(['notes', 'order_number', 'reseller_id', 'courier_source', 'courier_self_booked', 'external_courier', 'consignment_id', 'total', 'advance_payment_status', 'advance_payment_amount', 'reseller_customer_paid']);
        if (! $o) { return FunctionContext::fail('Order not found', 404); }
        // The courier collects what the customer still owes: the order total minus an advance paid to Aziz Bazar
        // (shop checkout) or to the reseller (website orders). Worked out here so every screen books the same amount.
        $b['amount_to_collect'] = self::collectAmount((array) $o);
        if (! in_array($code, ['pathao', 'steadfast', 'redx'], true)) { return FunctionContext::fail("Unsupported courier: {$b['courier_code']}"); }
        $b['special_instruction'] = CourierStatus::customerNote($o->notes);
        $b['invoice_number'] = $o->order_number ?: $oid;
        foreach (['recipient_name', 'recipient_phone', 'recipient_address'] as $f) { if (empty($b[$f])) { return FunctionContext::fail("$f is required"); } }

        // Phase 8 (white-label courier): an order reserved under the reseller's own-courier path
        // (courier_source = 'reseller') ships with THEIR connected courier credentials, not Aziz
        // Bazar's global ones — the parcel and any return go to the reseller's own account.
        $updates = [];
        if ($o->courier_self_booked) { return FunctionContext::fail("The reseller already booked this parcel with {$o->external_courier} (id {$o->consignment_id}). Pack it and hand it over; do not book a courier.", 422); }
        if ($o->courier_source === 'reseller' && $o->reseller_id) {
            $rc = DB::table('reseller_couriers')->where('reseller_id', $o->reseller_id)->where('code', $code)->where('is_active', 1)->first();
            if (! $rc) { return FunctionContext::fail("This reseller has not connected a $code account", 404); }
            $b['store_id'] = $rc->store_id ?: ''; // never trust a store_id from the request on this path
            $res = self::fetch($b + ['_c' => $code], $rc->api_key, $rc->api_secret);
            $updates = ['reseller_courier_id' => $rc->id];
        } else {
            $courier = DB::table('couriers')->where('code', $code)->where('is_active', 1)->first();
            if (! $courier) { return FunctionContext::fail("Courier {$b['courier_code']} not found or inactive", 404); }
            $res = self::fetch($b + ['_c' => $code], $courier->api_key, $courier->api_secret);
            $updates = ['courier_id' => $courier->id];
        }
        Writer::update('orders', ['id' => $oid], $updates + ['consignment_id' => $res['consignment_id'], 'tracking_code' => $res['tracking_code'], 'status' => 'shipped']);
        return FunctionContext::ok(['success' => true, 'consignment_id' => $res['consignment_id'], 'tracking_code' => $res['tracking_code'], 'courier' => $b['courier_code']]);
    }

    private static function trackOrSync(array $in, bool $sync): array
    {
        $saved = null; $code = (string) ($in['courier_code'] ?? ''); $cid = $in['consignment_id'] ?? null; $tc = $in['tracking_code'] ?? null;
        if ($sync) {
            if (! is_string($in['order_id'] ?? null) || ! preg_match('/^[0-9a-f-]{36}$/i', $in['order_id']) || count($in) !== 1) { return FunctionContext::fail('A valid order or courier shipment identifier is required'); }
            $o = DB::table('orders')->where('id', $in['order_id'])->where('is_deleted', 0)->first(['id', 'order_number', 'status', 'courier_id', 'consignment_id', 'tracking_code']);
            if (! $o || ! $o->courier_id || (! $o->consignment_id && ! $o->tracking_code)) { return FunctionContext::fail('Order has no courier shipment to check'); }
            $saved = (array) $o; $cid = $o->consignment_id ?: null; $tc = $o->tracking_code ?: null;
            $code = (string) DB::table('couriers')->where('id', $o->courier_id)->value('code');
        } else {
            if (! in_array($code, ['steadfast', 'pathao', 'redx'], true) || (! $cid && ! $tc) || ! CourierStatus::validIdentifier($cid ?? 'x') || ! CourierStatus::validIdentifier($tc ?? 'x')) {
                return FunctionContext::fail('A valid order or courier shipment identifier is required');
            }
        }
        $courier = DB::table('couriers')->where('code', strtolower($code))->first();
        if (! $courier) { return FunctionContext::fail("Courier $code not found", 404); }
        $mapped = null; $updated = false;
        if ($saved) {
            ['result' => $result, 'mappedStatus' => $mapped, 'updated' => $updated] = T::syncOrder($saved, strtolower($code), $courier->api_key, $courier->api_secret,
                fn ($id, $st, $trk) => OrderNotifier::handle(['order_id' => $id, 'new_status' => $st, 'tracking_code' => $trk], true));
        } else {
            $result = T::track($code, $courier->api_key, $courier->api_secret, $cid, $tc);
        }
        return FunctionContext::ok(['success' => true, 'updated' => $updated, 'mapped_status' => $mapped, 'status' => $result['status'], 'details' => $result['details'], 'courier' => $code]);
    }
}
