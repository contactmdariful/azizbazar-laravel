<?php

namespace App\Services\ResellerApi;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Signed order webhooks for resellers' websites.
 *
 * Change detection is a scan (every minute, from the scheduler) that compares each recent order's fingerprint
 * with the last one sent, so every way an order changes (admin screens, courier sync, returns) is covered
 * without hooking each code path. Deliveries retry 1m, 5m, 30m, 2h, 6h, then stop as "failed".
 */
final class Webhooks
{
    public const RETRY_MINUTES = [1, 5, 30, 120, 360];
    public const SCAN_DAYS = 60;

    public static function newSecret(): string
    {
        return 'whsec_' . bin2hex(random_bytes(24));
    }

    /** Refuse non-https and private / loopback / link-local targets (the request is made from our server). */
    public static function validateUrl(string $url): ?string
    {
        $url = trim($url);
        if (strlen($url) > 500 || ! filter_var($url, FILTER_VALIDATE_URL)) { return 'Enter a full webhook URL, e.g. https://yourshop.com/azizbazar-webhook'; }
        $parts = parse_url($url);
        if (strtolower($parts['scheme'] ?? '') !== 'https') { return 'The webhook URL must start with https://'; }
        $host = strtolower($parts['host'] ?? '');
        if ($host === '' || $host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) { return 'This webhook address is not reachable from the internet'; }
        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
        if (! $ips && ! app()->environment('testing')) { return 'Could not find this website. Check the address.'; }
        foreach ($ips as $ip) {
            if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) { return 'This webhook address is not reachable from the internet'; }
        }
        return null;
    }

    public static function get(string $resellerId): ?object
    {
        return DB::table('reseller_webhooks')->where('reseller_id', $resellerId)->first();
    }

    /** Create or update the webhook. Returns the row. Existing orders are baselined so turning it on does not send a flood. */
    public static function save(string $resellerId, string $url, bool $active, bool $rotateSecret = false): object
    {
        $row = self::get($resellerId);
        if (! $row) {
            DB::table('reseller_webhooks')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $resellerId, 'url' => trim($url), 'secret' => self::newSecret(), 'is_active' => $active]);
            self::baseline($resellerId);
        } else {
            $upd = ['url' => trim($url), 'is_active' => $active, 'updated_at' => now()];
            if ($rotateSecret) { $upd['secret'] = self::newSecret(); }
            if ($active && ! $row->is_active) { $upd['consecutive_failures'] = 0; self::baseline($resellerId); }
            DB::table('reseller_webhooks')->where('id', $row->id)->update($upd);
        }
        return self::get($resellerId);
    }

    private static function recentOrders(string $resellerId)
    {
        return DB::table('orders')->where('reseller_id', $resellerId)->where('is_deleted', 0)
            ->where('created_at', '>=', now()->subDays(self::SCAN_DAYS)->format('Y-m-d H:i:s'));
    }

    private static function teamNotes(array $orderIds): array
    {
        if (! $orderIds) { return []; }
        return DB::table('order_courier_notes')->whereIn('order_id', $orderIds)->where('visible_to_reseller', 1)->whereNotIn('source', ['reseller', 'reseller_rider'])
            ->selectRaw('order_id, count(*) as c')->groupBy('order_id')->pluck('c', 'order_id')->map(fn ($c) => (int) $c)->all();
    }

    public static function baseline(string $resellerId): void
    {
        $orders = self::recentOrders($resellerId)->get()->map(fn ($o) => (array) $o)->all();
        $tn = self::teamNotes(array_column($orders, 'id'));
        foreach ($orders as $o) {
            DB::table('reseller_webhook_state')->updateOrInsert(['order_id' => $o['id']], ['reseller_id' => $resellerId, 'signature' => Orders::signature($o), 'team_notes' => $tn[$o['id']] ?? 0, 'updated_at' => now()]);
        }
    }

    /** Find changed orders for every active webhook and queue events. */
    public static function scan(): int
    {
        $queued = 0;
        foreach (DB::table('reseller_webhooks')->where('is_active', true)->get() as $hook) {
            $orders = self::recentOrders($hook->reseller_id)->get()->map(fn ($o) => (array) $o)->all();
            if (! $orders) { continue; }
            $state = DB::table('reseller_webhook_state')->whereIn('order_id', array_column($orders, 'id'))->get()->keyBy('order_id');
            $tn = self::teamNotes(array_column($orders, 'id'));
            foreach ($orders as $o) {
                $sig = Orders::signature($o); $notes = $tn[$o['id']] ?? 0; $prev = $state[$o['id']] ?? null;
                $event = null;
                if (! $prev) { $event = 'order.created'; }
                elseif ($prev->signature !== $sig) { $event = 'order.updated'; }
                elseif ($notes > (int) $prev->team_notes) { $event = 'order.note_added'; }
                if (! $event) { continue; }
                DB::table('reseller_webhook_state')->updateOrInsert(['order_id' => $o['id']], ['reseller_id' => $hook->reseller_id, 'signature' => $sig, 'team_notes' => $notes, 'updated_at' => now()]);
                self::queue($hook->reseller_id, $event, $o);
                $queued++;
            }
        }
        return $queued;
    }

    public static function queue(string $resellerId, string $event, ?array $order, ?array $data = null): string
    {
        $id = (string) Str::uuid();
        $payload = ['id' => $id, 'event' => $event, 'created_at' => gmdate('Y-m-d\TH:i:s\Z'), 'data' => $data ?? ['order' => Orders::present([$order])[0]]];
        DB::table('reseller_webhook_deliveries')->insert(['id' => $id, 'reseller_id' => $resellerId, 'event' => $event, 'order_id' => $order['id'] ?? null,
            'payload' => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION), 'status' => 'pending', 'next_attempt_at' => now()]);
        return $id;
    }

    public static function sign(string $secret, int $ts, string $body): string
    {
        return 't=' . $ts . ',v1=' . hash_hmac('sha256', $ts . '.' . $body, $secret);
    }

    /** Send due deliveries (oldest first, per reseller in order). */
    public static function deliver(int $limit = 50): int
    {
        $sent = 0;
        $due = DB::table('reseller_webhook_deliveries')->where('status', 'pending')->where('next_attempt_at', '<=', now())->orderBy('created_at')->limit($limit)->get();
        $hooks = DB::table('reseller_webhooks')->whereIn('reseller_id', $due->pluck('reseller_id')->unique()->all())->get()->keyBy('reseller_id');
        foreach ($due as $d) {
            $hook = $hooks[$d->reseller_id] ?? null;
            if (! $hook || ! $hook->is_active) {
                DB::table('reseller_webhook_deliveries')->where('id', $d->id)->update(['status' => 'failed', 'response_excerpt' => 'Webhook is turned off']);
                continue;
            }
            if (self::attempt($hook, $d)) { $sent++; }
        }
        return $sent;
    }

    /** One HTTP attempt. Returns true when the receiver answered 2xx. */
    public static function attempt(object $hook, object $d): bool
    {
        $ts = time();
        $code = null; $excerpt = null;
        // Checked again at send time: the address may now point somewhere private.
        if ($bad = self::validateUrl($hook->url)) { $excerpt = $bad; }
        else try {
            $res = Http::timeout(10)->connectTimeout(5)->withoutRedirecting()->withHeaders([
                'Content-Type' => 'application/json',
                'User-Agent' => 'AzizBazar-Webhooks/1.0',
                'X-AzizBazar-Event' => $d->event,
                'X-AzizBazar-Delivery' => $d->id,
                'X-AzizBazar-Signature' => self::sign($hook->secret, $ts, $d->payload),
            ])->withBody($d->payload, 'application/json')->post($hook->url);
            $code = $res->status();
            $excerpt = mb_substr(trim(strip_tags((string) $res->body())), 0, 300) ?: null;
        } catch (\Throwable $e) {
            $excerpt = mb_substr($e->getMessage(), 0, 300);
        }
        $ok = $code !== null && $code >= 200 && $code < 300;
        $attempts = (int) $d->attempts + 1;
        $upd = ['attempts' => $attempts, 'response_code' => $code, 'response_excerpt' => $excerpt];
        if ($ok) {
            $upd += ['status' => 'sent', 'delivered_at' => now(), 'next_attempt_at' => null];
            DB::table('reseller_webhooks')->where('id', $hook->id)->update(['consecutive_failures' => 0]);
        } else {
            $wait = self::RETRY_MINUTES[$attempts - 1] ?? null;
            $upd += $wait === null ? ['status' => 'failed', 'next_attempt_at' => null] : ['next_attempt_at' => now()->addMinutes($wait)];
            DB::table('reseller_webhooks')->where('id', $hook->id)->increment('consecutive_failures');
        }
        DB::table('reseller_webhook_deliveries')->where('id', $d->id)->update($upd);
        return $ok;
    }

    /** Queue a test event and try it right away. */
    public static function test(string $resellerId): array
    {
        $hook = self::get($resellerId);
        if (! $hook) { return ['ok' => false, 'message' => 'Save a webhook URL first']; }
        $id = self::queue($resellerId, 'ping', null, ['message' => 'Test event from Aziz Bazar. Your webhook works if you see this.']);
        $d = DB::table('reseller_webhook_deliveries')->where('id', $id)->first();
        $ok = self::attempt($hook, $d);
        $d = DB::table('reseller_webhook_deliveries')->where('id', $id)->first();
        if (! $ok) { DB::table('reseller_webhook_deliveries')->where('id', $id)->update(['status' => 'failed', 'next_attempt_at' => null]); }
        return ['ok' => $ok, 'response_code' => $d->response_code, 'message' => $ok ? 'Your website answered ' . $d->response_code . '.' : 'Your website did not accept the test' . ($d->response_code ? ' (HTTP ' . $d->response_code . ')' : '') . ($d->response_excerpt ? ': ' . $d->response_excerpt : '.')];
    }

    public static function recent(string $resellerId, int $limit = 20): array
    {
        return DB::table('reseller_webhook_deliveries as d')->leftJoin('orders as o', 'o.id', '=', 'd.order_id')->where('d.reseller_id', $resellerId)
            ->orderByDesc('d.created_at')->limit($limit)->get(['d.id', 'd.event', 'd.status', 'd.attempts', 'd.response_code', 'd.response_excerpt', 'd.created_at', 'd.delivered_at', 'd.next_attempt_at', 'o.order_number'])
            ->map(fn ($r) => (array) $r)->all();
    }

    /** Resend a failed delivery now. */
    public static function retry(string $resellerId, string $deliveryId): bool
    {
        return DB::table('reseller_webhook_deliveries')->where('id', $deliveryId)->where('reseller_id', $resellerId)->where('status', 'failed')
            ->update(['status' => 'pending', 'next_attempt_at' => now(), 'attempts' => 0]) > 0;
    }
}
