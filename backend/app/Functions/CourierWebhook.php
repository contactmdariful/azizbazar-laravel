<?php

namespace App\Functions;

use App\Domain\Ctx;
use App\Domain\Dt;
use App\Domain\Rpc\OrderRpc;
use App\Domain\Writer;
use App\Services\Courier\CourierStatus;
use App\Services\OrderNotifier;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Port of the courier-webhook edge function (public endpoint, authenticated by per-courier token / HMAC). */
final class CourierWebhook
{
    private static function s(mixed $v): string
    {
        return is_scalar($v) ? (string) $v : '';
    }

    private static function first(mixed ...$v): string
    {
        foreach ($v as $x) { if (is_scalar($x) && (string) $x !== '' && $x !== false && $x !== 0 && $x !== '0') { return (string) $x; } }
        return '';
    }

    private static function parse(string $courier, array $b): array
    {
        $now = gmdate('Y-m-d\TH:i:s.v\Z');
        if ($courier === 'pathao') {
            return ['courier' => 'pathao', 'merchant_order_id' => self::s($b['merchant_order_id'] ?? ''), 'consignment_id' => self::first($b['consignment_id'] ?? null, $b['order_id'] ?? null),
                'tracking_code' => self::first($b['tracking_code'] ?? null, $b['invoice'] ?? null), 'status' => self::first($b['delivery_status'] ?? null, $b['status'] ?? null), 'status_code' => self::s($b['status_code'] ?? ''),
                'message' => self::first($b['message'] ?? null, $b['remarks'] ?? null), 'timestamp' => self::first($b['updated_at'] ?? null, $b['timestamp'] ?? null) ?: $now];
        }
        if ($courier === 'steadfast') {
            return ['courier' => 'steadfast', 'merchant_order_id' => self::s($b['invoice'] ?? ''), 'consignment_id' => self::first($b['consignment_id'] ?? null, $b['cn_id'] ?? null),
                'tracking_code' => self::first($b['tracking_code'] ?? null, $b['tracking_id'] ?? null), 'status' => self::first($b['delivery_status'] ?? null, $b['status'] ?? null), 'status_code' => self::s($b['status_code'] ?? ''),
                'message' => CourierStatus::message($b) ?? '', 'timestamp' => self::first($b['updated_at'] ?? null, $b['timestamp'] ?? null)];
        }
        $p = isset($b['parcel']) && is_array($b['parcel']) ? $b['parcel'] : $b;
        return ['courier' => 'redx', 'merchant_order_id' => '', 'consignment_id' => self::first($p['tracking_id'] ?? null, $p['parcel_id'] ?? null, $b['tracking_id'] ?? null), 'tracking_code' => self::first($p['tracking_id'] ?? null, $b['tracking_id'] ?? null),
            'status' => self::first($p['status'] ?? null, $b['status'] ?? null, $p['parcel_status'] ?? null), 'status_code' => self::first($p['status_code'] ?? null, $b['status_code'] ?? null),
            'message' => self::first($p['message'] ?? null, $b['message'] ?? null, $p['remarks'] ?? null), 'timestamp' => self::first($p['updated_at'] ?? null, $b['timestamp'] ?? null) ?: $now];
    }

    private static function detect(Request $r, array $b, ?string $segment): ?string
    {
        if ($r->header('x-pathao-signature')) { return 'pathao'; }
        if ($r->header('x-steadfast-signature')) { return 'steadfast'; }
        if ($r->header('x-redx-signature')) { return 'redx'; }
        if (in_array($segment, ['pathao', 'steadfast', 'redx'], true)) { return $segment; }
        if (! empty($b['courier'])) { return strtolower(self::s($b['courier'])); }
        if (! empty($b['source'])) { return strtolower(self::s($b['source'])); }
        if (! empty($b['consignment_id']) && ! empty($b['merchant_order_id'])) { return 'pathao'; }
        if (! empty($b['cn_id']) || ! empty($b['consignment_id']) || ! empty($b['notification_type'])) { return 'steadfast'; }
        if (preg_match('/steadfast|packly/i', (string) $r->userAgent())) { return 'steadfast'; }
        if (! empty($b['parcel']) || ! empty($b['tracking_id'])) { return 'redx'; }
        return null;
    }

    private static function hmacMatches(array $secrets, string $body, string $header): bool
    {
        $given = strtolower(trim(preg_replace('/^sha256=/i', '', $header)));
        if ($given === '') { return false; }
        foreach ($secrets as $s) { if (hash_equals(hash_hmac('sha256', $body, $s), $given)) { return true; } }
        return false;
    }

    private static function verify(Request $r, string $body, string $courier, ?object $cfg): bool
    {
        $accepted = array_values(array_filter(array_map(fn ($v) => is_string($v) ? trim($v) : '', [$cfg->webhook_secret ?? null, $cfg->api_secret ?? null, $cfg->api_key ?? null])));
        if (! $accepted) { return false; }
        if ($courier === 'steadfast') {
            $auth = $r->header('authorization') ?: $r->header('x-api-key') ?: '';
            $tok = trim(preg_replace('/^Bearer\s+/i', '', (string) $auth));
            $q = trim((string) $r->query('token', ''));
            foreach ([$tok, $q] as $t) { if ($t !== '') { foreach ($accepted as $a) { if (hash_equals($a, $t)) { return true; } } } }
            $sig = $r->header('x-signature') ?: $r->header('x-steadfast-signature') ?: '';
            return $sig !== '' && self::hmacMatches($accepted, $body, $sig);
        }
        $sig = $r->header("x-$courier-signature") ?: $r->header('x-webhook-signature') ?: $r->header('x-signature');
        return $sig ? self::hmacMatches($accepted, $body, $sig) : false;
    }

    private static function log(string $courier, array $payload, string $result, array $x = [], ?Request $r = null, ?array $resp = null): void
    {
        try {
            $h = [];
            if ($r) { foreach ($r->headers->all() as $k => $v) { if (! preg_match('/authorization|signature|token|secret|cookie|apikey|api-key/i', $k)) { $h[$k] = $v[0] ?? ''; } } }
            DB::table('webhook_logs')->insert(['id' => (string) Str::uuid(), 'source' => $courier, 'status' => $result, 'is_processed' => in_array($result, ['success', 'no_change'], true) ? 1 : 0, 'courier_code' => $courier,
                'payload' => json_encode($payload, JSON_UNESCAPED_UNICODE), 'order_id' => $x['order_id'] ?? null, 'order_number' => $x['order_number'] ?? null, 'status_received' => $x['status_received'] ?? null,
                'status_mapped' => $x['status_mapped'] ?? null, 'processing_result' => $result, 'error_message' => $x['error'] ?? null, 'request_headers' => $h ? json_encode($h) : null,
                'response_sent' => $resp ? json_encode($resp) : null, 'ip_address' => $r ? ($r->header('x-forwarded-for') ?: $r->header('cf-connecting-ip') ?: $r->ip() ?: 'unknown') : null, 'processed_at' => Dt::now()]);
        } catch (\Throwable $e) { report($e); }
    }

    public static function handle(array $unused, FunctionContext $c): array
    {
        $r = $c->request;
        if (! $r->isMethod('POST')) { return FunctionContext::fail('Method not allowed', 405); }
        $raw = $r->getContent();
        $b = json_decode($raw, true);
        if (! is_array($b) || array_is_list($b) && $b !== []) {
            $resp = ['error' => 'Invalid JSON payload'];
            self::log('unknown', ['raw' => mb_substr($raw, 0, 1000)], 'error', ['error' => 'Invalid JSON payload'], $r, $resp);
            return ['status' => 400, 'body' => $resp];
        }
        if (($b['test'] ?? null) === true) {
            if (! $c->isStaff()) { return FunctionContext::fail('Staff access required', 403); }
            $code = self::s($b['courier'] ?? '');
            $cfg = DB::table('couriers')->where('code', $code)->where('is_active', 1)->first(['id', 'webhook_secret']);
            $ready = (bool) ($cfg->webhook_secret ?? false);
            return ['status' => $ready ? 200 : 400, 'body' => ['success' => $ready, 'message' => ! $cfg ? 'Courier is not active.' : ($ready ? 'Endpoint reachable and webhook token saved.' : 'Webhook Auth Token is not saved - courier updates will be rejected.')]];
        }
        $courier = self::detect($r, $b, (string) $r->attributes->get('fn_action', ''));
        if (! $courier) {
            $resp = ['error' => 'Unable to determine courier source'];
            self::log('unknown', $b, 'error', ['error' => 'Unable to determine courier source'], $r, $resp);
            return ['status' => 400, 'body' => $resp];
        }
        $cfg = DB::table('couriers')->where('code', $courier)->where('is_active', 1)->first(['id', 'api_secret', 'api_key', 'webhook_secret']);
        if (! self::verify($r, $raw, $courier, $cfg)) {
            $resp = ['error' => 'Invalid signature'];
            $err = $courier === 'steadfast' ? (($r->header('authorization') || $r->query('token')) ? 'Auth token does not match the Webhook Auth Token saved in admin courier settings' : 'No auth token sent - set Auth Token in Steadfast webhook settings') : 'Invalid webhook signature';
            self::log($courier, $b, 'error', ['error' => $err], $r, $resp);
            return ['status' => 401, 'body' => $resp];
        }
        if (! in_array($courier, ['pathao', 'steadfast', 'redx'], true)) {
            $resp = ['error' => 'Unknown courier'];
            self::log($courier, $b, 'error', ['error' => 'Unknown courier type'], $r, $resp);
            return ['status' => 400, 'body' => $resp];
        }
        try {
            $p = self::parse($courier, $b);
            $noteOnly = CourierStatus::noteOnlyCallback($b, $p['status']);
            if ($p['status'] === '' && ($b['notification_type'] ?? null) === 'payment_request') {
                return FunctionContext::ok(['success' => true, 'message' => 'Payment request acknowledged; no settlement recorded']);
            }
            $ids = array_values(array_filter([$p['consignment_id'], $p['tracking_code'], $p['merchant_order_id']]));
            foreach ($ids as $i) { if (! CourierStatus::validIdentifier($i)) { $ids = []; break; } }
            if (($p['status'] === '' && ! $noteOnly) || ! $ids) { return FunctionContext::fail('A valid status and shipment identifier are required'); }

            $order = null;
            foreach ([['consignment_id', $p['consignment_id']], ['tracking_code', $p['tracking_code']], ['id', $p['merchant_order_id']], ['order_number', $p['merchant_order_id']]] as [$f, $v]) {
                if (! $v || ($f === 'id' && ! preg_match('/^[0-9a-f-]{36}$/i', $v))) { continue; }
                $row = DB::table('orders')->where('courier_id', $cfg->id ?? null)->where('is_deleted', 0)->where($f, $v)->first(['id', 'status', 'order_number']);
                if ($row) {
                    if ($order && $order->id !== $row->id) { return self::fail500('Shipment identifiers match different orders', $courier, $b, $p, $r); }
                    $order = $row;
                }
            }
            if (! $order) {
                $resp = ['success' => true, 'message' => 'Order not found, webhook acknowledged', 'consignment_id' => $p['consignment_id']];
                self::log($courier, $b, 'order_not_found', ['status_received' => $p['status'], 'error' => "No order found for consignment: {$p['consignment_id']}"], $r, $resp);
                return ['status' => 200, 'body' => $resp];
            }
            return DB::transaction(function () use ($b, $p, $courier, $order, $noteOnly, $raw, $r) {
                Ctx::begin(new \App\Gateway\Access(null));
                $detailed = CourierStatus::detailed($courier, $p['status']);
                $new = OrderRpc::record_courier_event(['_order_id' => $order->id, '_provider' => $courier, '_raw_status' => $noteOnly ? 'tracking_update' : mb_substr($p['status'], 0, 120), '_normalized' => $detailed,
                    '_event_at' => CourierStatus::parseEventTime($p['timestamp']), '_source' => 'webhook', '_dedupe_key' => "$courier:" . hash('sha256', "$courier:$raw"), '_payload' => $b, '_message' => $p['message'] ?: null]);
                if ($noteOnly) {
                    $ack = ['success' => true, 'duplicate' => $new === false, 'message' => 'Courier note saved; shipment status unchanged'];
                    self::log($courier, $b, 'no_change', ['order_id' => $order->id, 'order_number' => $order->order_number, 'status_received' => 'tracking_update', 'status_mapped' => $order->status], $r, $ack);
                    return ['status' => 200, 'body' => $ack];
                }
                $charge = $b['delivery_charge'] ?? null;
                if ($charge !== null && is_numeric($charge) && $charge >= 0 && $charge < 100000) {
                    Writer::update('orders', ['id' => $order->id], ['courier_delivery_charge' => (float) $charge]);
                }
                if ($new === false) {
                    $dup = ['success' => true, 'duplicate' => true, 'order_number' => $order->order_number];
                    self::log($courier, $b, 'no_change', ['order_id' => $order->id, 'order_number' => $order->order_number, 'status_received' => $p['status'], 'status_mapped' => $order->status, 'error' => 'Duplicate event ignored'], $r, $dup);
                    return ['status' => 200, 'body' => $dup];
                }
                $mapped = CourierStatus::coarse($courier, $p['status'], $order->status);
                $newStatus = $mapped ?: $order->status;
                if ($newStatus !== $order->status) {
                    $upd = ['status' => $newStatus, 'updated_at' => Dt::now()] + ($newStatus === 'delivered' ? ['payment_status' => 'paid'] : []);
                    // compare-and-swap: a concurrent change since we read the order wins
                    if (DB::table('orders')->where('id', $order->id)->lockForUpdate()->value('status') === $order->status) {
                        Writer::update('orders', ['id' => $order->id], $upd);
                    } else {
                        $newStatus = $order->status;
                    }
                }
                $resp = ['success' => true, 'order_id' => $order->id, 'order_number' => $order->order_number, 'previous_status' => $order->status, 'new_status' => $newStatus, 'courier_status' => $p['status']];
                self::log($courier, $b, ! $mapped ? 'unsupported_status' : ($newStatus !== $order->status ? 'success' : 'no_change'), ['order_id' => $order->id, 'order_number' => $order->order_number, 'status_received' => $p['status'], 'status_mapped' => $newStatus], $r, $resp);
                if ($newStatus !== $order->status) {
                    DB::afterCommit(function () use ($order, $newStatus, $p) {
                        try { OrderNotifier::handle(['order_id' => $order->id, 'new_status' => $newStatus, 'tracking_code' => $p['tracking_code'] ?: null], true); } catch (\Throwable $e) { report($e); }
                    });
                }
                return ['status' => 200, 'body' => $resp];
            });
        } catch (\Throwable $e) {
            report($e);
            $resp = ['error' => 'Internal server error', 'details' => $e->getMessage()];
            self::log('unknown', ['error' => 'Failed to parse'], 'error', ['error' => $e->getMessage()], $r, $resp);
            return ['status' => 500, 'body' => $resp];
        }
    }

    private static function fail500(string $msg, string $courier, array $b, array $p, Request $r): array
    {
        $resp = ['error' => 'Database error', 'details' => $msg];
        self::log($courier, $b, 'error', ['status_received' => $p['status'], 'error' => "Database error: $msg"], $r, $resp);
        return ['status' => 500, 'body' => $resp];
    }
}
