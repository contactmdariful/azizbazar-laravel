<?php

namespace App\Services\Courier;

use App\Domain\Ctx;
use App\Domain\Dt;
use App\Domain\Rpc\OrderRpc;
use App\Domain\Writer;
use App\Gateway\Access;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/** Port of _shared/courier-tracking.ts */
final class CourierTracking
{
    public const PATHAO = 'https://api-hermes.pathao.com';
    public const STEADFAST = 'https://portal.packzy.com/api/v1';
    public const REDX = 'https://openapi.redx.com.bd/v1.0.0-beta';

    public static function pathaoToken(string $id, string $secret): string
    {
        $r = Http::acceptJson()->timeout(25)->post(self::PATHAO . '/aladdin/api/v1/issue-token', ['client_id' => $id, 'client_secret' => $secret, 'grant_type' => 'client_credentials']);
        if (! $r->successful()) { throw new \RuntimeException('Pathao auth failed: ' . $r->body()); }
        return (string) $r->json('access_token');
    }

    /** @return array{status: string, details: mixed} */
    public static function track(string $code, ?string $key, ?string $secret, ?string $consignmentId, ?string $trackingCode): array
    {
        $id = $consignmentId ?: $trackingCode ?: '';
        return match (strtolower($code)) {
            'pathao' => self::pathao($key, $secret, $id),
            'steadfast' => self::steadfast($key, $secret, $id, $trackingCode),
            'redx' => self::redx($key, $id),
            default => throw new \RuntimeException("Unsupported courier: $code"),
        };
    }

    private static function pathao(?string $key, ?string $secret, string $id): array
    {
        if (! $key || ! $secret) { throw new \RuntimeException('Pathao API credentials not configured'); }
        $tok = self::pathaoToken($key, $secret);
        $r = Http::withToken($tok)->acceptJson()->timeout(25)->get(self::PATHAO . '/aladdin/api/v1/orders/' . $id);
        if (! $r->successful()) { throw new \RuntimeException('Pathao tracking failed: ' . $r->body()); }
        return ['status' => $r->json('data.order_status') ?: 'unknown', 'details' => $r->json('data')];
    }

    private static function steadfastLookup(string $key, string $secret, string $path): array
    {
        $r = Http::withHeaders(['Api-Key' => $key, 'Secret-Key' => $secret])->timeout(25)->get(self::STEADFAST . '/' . $path);
        return $r->successful() ? ['ok' => true, 'data' => $r->json()] : ['ok' => false, 'status' => $r->status(), 'text' => mb_substr($r->body(), 0, 500)];
    }

    private static function unauthorized(int $status, string $text): bool
    {
        return $status === 401 || $status === 403 || preg_match('/unauthori[sz]ed/i', $text) === 1;
    }

    private static function steadfast(?string $key, ?string $secret, string $cid, ?string $tracking): array
    {
        if (! $key || ! $secret) { throw new \RuntimeException('Steadfast API credentials not configured'); }
        $lookups = array_values(array_filter([$tracking ? 'status_by_trackingcode/' . rawurlencode($tracking) : null, $cid && $cid !== $tracking ? 'status_by_cid/' . rawurlencode($cid) : null]));
        $last = null;
        foreach ($lookups as $path) {
            $r = self::steadfastLookup($key, $secret, $path);
            if ($r['ok']) { return ['status' => $r['data']['delivery_status'] ?? 'unknown', 'details' => $r['data']]; }
            $last = $r;
            if (! self::unauthorized($r['status'], $r['text']) && $r['status'] !== 404) { break; }
        }
        $text = $last['text'] ?? '';
        if (str_starts_with(trim($text), '<')) { throw new \RuntimeException("Steadfast server error (HTTP {$last['status']}). সার্ভার সাময়িকভাবে অনুপলব্ধ।"); }
        if ($last && self::unauthorized($last['status'], $text)) {
            throw new \RuntimeException('Steadfast refused this parcel (Unauthorized Access). Other parcels still sync, so the API key works — this parcel (ID ' . ($cid ?: $tracking) . ') is probably deleted, cancelled or booked under another Steadfast account. Check it in the Steadfast panel.');
        }
        throw new \RuntimeException('Steadfast tracking failed: ' . ($text ?: 'HTTP ' . ($last['status'] ?? '?')));
    }

    private static function redx(?string $key, string $id): array
    {
        if (! $key) { throw new \RuntimeException('RedX API credentials not configured'); }
        $r = Http::withHeaders(['API-ACCESS-TOKEN' => 'Bearer ' . $key])->timeout(25)->get(self::REDX . '/parcel/track/' . $id);
        if (! $r->successful()) { throw new \RuntimeException('RedX tracking failed: ' . $r->body()); }
        return ['status' => $r->json('parcel.status') ?: 'unknown', 'details' => $r->json()];
    }

    /**
     * Fetches the courier's status for one saved order, stores it as an idempotent event (per status/note/hour)
     * and moves the coarse order status when the guarded mapping allows it. Runs as "system".
     * @param array $order orders row (id, order_number, status, consignment_id, tracking_code)
     * @return array{result: array, mappedStatus: ?string, updated: bool}
     */
    public static function syncOrder(array $order, string $code, ?string $key, ?string $secret, ?callable $notify = null, string $event = 'manual_status_check'): array
    {
        $code = strtolower($code);
        try {
            $result = self::track($code, $key, $secret, $order['consignment_id'] ?: null, $order['tracking_code'] ?: null);
        } catch (\Throwable $e) {
            DB::table('webhook_logs')->insert(['id' => (string) Str::uuid(), 'source' => $code, 'courier_code' => $code, 'event' => $event, 'status' => 'error', 'processing_result' => 'error', 'order_id' => $order['id'],
                'order_number' => $order['order_number'], 'error_message' => mb_substr($e->getMessage(), 0, 500), 'is_processed' => 0, 'payload' => json_encode(['action' => $event]), 'processed_at' => Dt::now()]);
            throw $e;
        }
        Ctx::begin(new Access(null));
        $synced = mb_substr((string) $result['status'], 0, 120);
        if ($synced !== '') {
            $msg = CourierStatus::message($result['details']);
            $noteKey = hash('sha256', $msg ?? '');
            OrderRpc::record_courier_event(['_order_id' => $order['id'], '_provider' => $code, '_raw_status' => $synced, '_normalized' => CourierStatus::detailed($code, $synced), '_event_at' => null,
                '_source' => 'sync', '_dedupe_key' => "sync:{$order['id']}:" . CourierStatus::normalize($synced) . ":$noteKey:" . gmdate('Y-m-d\TH'), '_payload' => ['details' => $result['details'] ?? null], '_message' => $msg]);
        }
        $mapped = CourierStatus::coarse($code, (string) $result['status'], $order['status']);
        $updated = false;
        if ($mapped && $mapped !== $order['status']) {
            $changes = ['status' => $mapped, 'updated_at' => Dt::now()] + ($mapped === 'delivered' ? ['payment_status' => 'paid'] : []);
            $cur = DB::table('orders')->where('id', $order['id'])->lockForUpdate()->first();
            if ($cur && $cur->status === $order['status']) {
                Writer::update('orders', ['id' => $order['id']], $changes);
                $updated = true;
            }
            if ($updated && $notify) { try { $notify($order['id'], $mapped, $order['tracking_code'] ?: null); } catch (\Throwable) { } }
        }
        $outcome = ! $mapped ? 'unsupported_status' : ($updated ? 'success' : 'no_change');
        DB::table('webhook_logs')->insert(['id' => (string) Str::uuid(), 'source' => $code, 'courier_code' => $code, 'event' => $event, 'status' => $outcome, 'processing_result' => $outcome, 'order_id' => $order['id'],
            'order_number' => $order['order_number'], 'status_received' => $result['status'], 'status_mapped' => $mapped ?: $order['status'], 'is_processed' => $mapped ? 1 : 0, 'payload' => json_encode(['action' => $event]), 'processed_at' => Dt::now()]);
        return ['result' => $result, 'mappedStatus' => $mapped, 'updated' => $updated];
    }
}
