<?php

namespace App\Services\ResellerApi;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Signed webhooks for resellers' websites (catalogue + order events; up to 5 endpoints per reseller).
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

    public const MAX_PER_RESELLER = 5;

    /** First webhook (older single-webhook callers). */
    public static function get(string $resellerId): ?object
    {
        return DB::table('reseller_webhooks')->where('reseller_id', $resellerId)->orderBy('created_at')->first();
    }

    /** @return \Illuminate\Support\Collection<int,object> every webhook of the reseller (one per website) */
    public static function all(string $resellerId)
    {
        return DB::table('reseller_webhooks')->where('reseller_id', $resellerId)->orderBy('created_at')->get();
    }

    /**
     * Create or update a webhook, matched by id or by URL — so each website (e.g. each WordPress shop) owns
     * its own endpoint and secret and never disturbs another one. New endpoints start from the current state
     * of the reseller's orders (no flood of old events).
     */
    public static function save(string $resellerId, string $url, bool $active, bool $rotateSecret = false, ?string $id = null): object
    {
        $url = trim($url);
        $q = DB::table('reseller_webhooks')->where('reseller_id', $resellerId);
        $row = $id ? (clone $q)->where('id', $id)->first() : (clone $q)->where('url', $url)->first();
        if (! $row) {
            if ((clone $q)->count() >= self::MAX_PER_RESELLER) { throw new \DomainException('You can have up to ' . self::MAX_PER_RESELLER . ' webhooks. Remove one first.'); }
            $first = ! (clone $q)->exists();
            $id = (string) Str::uuid();
            DB::table('reseller_webhooks')->insert(['id' => $id, 'reseller_id' => $resellerId, 'url' => $url, 'secret' => self::newSecret(), 'is_active' => $active]);
            if ($first) { self::baseline($resellerId); }
            return DB::table('reseller_webhooks')->where('id', $id)->first();
        }
        $upd = ['url' => $url, 'is_active' => $active, 'updated_at' => now()];
        if ($rotateSecret) { $upd['secret'] = self::newSecret(); }
        if ($active && ! $row->is_active) {
            $upd['consecutive_failures'] = 0;
            // Order tracking pauses while no webhook of this reseller is on: start again from now.
            if (! DB::table('reseller_webhooks')->where('reseller_id', $resellerId)->where('is_active', true)->exists()) { self::baseline($resellerId); }
        }
        DB::table('reseller_webhooks')->where('id', $row->id)->update($upd);
        return DB::table('reseller_webhooks')->where('id', $row->id)->first();
    }

    public static function remove(string $resellerId, string $hookId): bool
    {
        $n = DB::table('reseller_webhooks')->where('reseller_id', $resellerId)->where('id', $hookId)->delete();
        DB::table('reseller_webhook_deliveries')->where('webhook_id', $hookId)->where('status', 'pending')->update(['status' => 'failed', 'response_excerpt' => 'Webhook removed']);
        return $n > 0;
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

    public const PRODUCT_EVENTS = ['product.created', 'product.updated', 'product.removed', 'inventory.updated'];
    public const ORDER_EVENTS = ['order.created', 'order.updated', 'order.note_added'];

    /** Find catalogue and order changes and queue events for every active webhook. */
    public static function scan(): int
    {
        $queued = 0;
        $hooks = DB::table('reseller_webhooks')->where('is_active', true)->get();
        // Keep the delivery log small: 30 days is plenty for the panel and for support.
        DB::table('reseller_webhook_deliveries')->whereIn('status', ['sent', 'failed'])->where('created_at', '<', now()->subDays(30)->format('Y-m-d H:i:s'))->limit(1000)->delete();
        // Always runs (keeps `updated_since` exact for polling integrations), even with no webhooks.
        $changes = ProductWatch::scan();
        if (! $changes['baseline']) {
            foreach ($hooks as $hook) { $queued += self::queueProductChanges($hook, $changes); }
        }
        // Order changes are detected once per reseller and sent to each of the reseller's webhooks.
        foreach ($hooks->groupBy('reseller_id') as $resellerId => $resellerHooks) {
            $orders = self::recentOrders($resellerId)->get()->map(fn ($o) => (array) $o)->all();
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
                DB::table('reseller_webhook_state')->updateOrInsert(['order_id' => $o['id']], ['reseller_id' => $resellerId, 'signature' => $sig, 'team_notes' => $notes, 'updated_at' => now()]);
                foreach ($resellerHooks as $hook) { self::queue($resellerId, $event, $o, null, [], $hook->id); $queued++; }
            }
        }
        return $queued;
    }

    /**
     * Queue product events for one reseller. Not-yet-sent events for the same product are not duplicated:
     * every payload is built from the current state when it is sent, so one pending event is enough.
     */
    public static function queueProductChanges(object $hook, array $changes): int
    {
        $n = 0;
        $resellerId = $hook->reseller_id;
        $pending = DB::table('reseller_webhook_deliveries')->where('webhook_id', $hook->id)->where('status', 'pending')->where('attempts', 0)
            ->whereIn('event', self::PRODUCT_EVENTS)->get(['id', 'event', 'product_id', 'ref_ids']);
        $has = fn (string $ev, string $pid) => $pending->contains(fn ($d) => $d->event === $ev && $d->product_id === $pid);
        foreach (['created' => 'product.created', 'updated' => 'product.updated', 'removed' => 'product.removed'] as $k => $ev) {
            foreach ($changes[$k] as $pid) {
                if ($has($ev, $pid)) { continue; }
                self::queue($resellerId, $ev, null, null, ['product_id' => $pid], $hook->id);
                $n++;
            }
        }
        // Stock/price changes travel together in one inventory.updated event (one request, up to 500 products).
        $inv = array_values(array_unique(array_merge($changes['inventory'], $changes['created'])));
        if ($inv) {
            $open = $pending->first(fn ($d) => $d->event === 'inventory.updated' && count(json_decode((string) $d->ref_ids, true) ?: []) < 500);
            if ($open) {
                $ids = array_values(array_unique(array_merge(json_decode((string) $open->ref_ids, true) ?: [], $inv)));
                DB::table('reseller_webhook_deliveries')->where('id', $open->id)->update(['ref_ids' => json_encode(array_slice($ids, 0, 500))]);
                $inv = array_slice($ids, 500);
            }
            foreach (array_chunk($inv, 500) as $chunk) {
                self::queue($resellerId, 'inventory.updated', null, null, ['ref_ids' => $chunk], $hook->id);
                $n++;
            }
        }
        return $n;
    }

    public static function queue(string $resellerId, string $event, ?array $order, ?array $data = null, array $refs = [], ?string $webhookId = null): string
    {
        $id = (string) Str::uuid();
        DB::table('reseller_webhook_deliveries')->insert(['id' => $id, 'reseller_id' => $resellerId, 'webhook_id' => $webhookId, 'event' => $event, 'order_id' => $order['id'] ?? null,
            'product_id' => $refs['product_id'] ?? null, 'ref_ids' => isset($refs['ref_ids']) ? json_encode(array_values($refs['ref_ids'])) : null,
            'payload' => $data !== null ? json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : '', 'status' => 'pending', 'next_attempt_at' => now()]);
        return $id;
    }

    /**
     * The body for a delivery, built from the CURRENT state at send time — so a late retry can never
     * overwrite newer stock, price or status on the receiver with old values.
     * @return array{0: string, 1: string} [event, json body]
     */
    public static function body(object $d): array
    {
        $event = $d->event;
        $data = null;
        if (str_starts_with($event, 'order.') && $d->order_id) {
            $o = DB::table('orders')->where('id', $d->order_id)->first();
            $data = $o ? ['order' => Orders::present([(array) $o])[0]] : null;
        } elseif ($event === 'product.created' || $event === 'product.updated') {
            $row = Catalog::base()->where('p.id', $d->product_id)->first(Catalog::columns());
            if ($row) { $data = ['product' => Catalog::present(collect([$row]))[0]]; }
            else { $event = 'product.removed'; $data = ['product_id' => $d->product_id]; } // no longer offered by now
        } elseif ($event === 'product.removed') {
            $data = ['product_id' => $d->product_id];
            if (Catalog::base()->where('p.id', $d->product_id)->exists()) { $event = 'inventory.updated'; $data = ['items' => Catalog::inventory([$d->product_id])]; } // offered again since
        } elseif ($event === 'inventory.updated') {
            $data = ['items' => Catalog::inventory(json_decode((string) $d->ref_ids, true) ?: [])];
        }
        $data ??= json_decode((string) $d->payload, true) ?: [];
        return [$event, json_encode(['id' => $d->id, 'event' => $event, 'created_at' => gmdate('Y-m-d\TH:i:s\Z'), 'data' => $data], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION)];
    }

    public static function sign(string $secret, int $ts, string $body): string
    {
        return 't=' . $ts . ',v1=' . hash_hmac('sha256', $ts . '.' . $body, $secret);
    }

    /** Send due deliveries (oldest first, per reseller in order). */
    public static function deliver(int $limit = 200): int
    {
        $sent = 0;
        $down = []; // a receiver that just failed is not called again in this run (avoids many 10 s timeouts)
        $due = DB::table('reseller_webhook_deliveries')->where('status', 'pending')->where('next_attempt_at', '<=', now())->orderBy('created_at')->limit($limit)->get();
        $hooks = DB::table('reseller_webhooks')->whereIn('reseller_id', $due->pluck('reseller_id')->unique()->all())->orderBy('created_at')->get();
        $byId = $hooks->keyBy('id'); $first = $hooks->groupBy('reseller_id')->map->first();
        foreach ($due as $d) {
            $hook = $d->webhook_id ? ($byId[$d->webhook_id] ?? null) : ($first[$d->reseller_id] ?? null);
            if (! $hook || ! $hook->is_active) {
                DB::table('reseller_webhook_deliveries')->where('id', $d->id)->update(['status' => 'failed', 'response_excerpt' => 'Webhook is turned off']);
                continue;
            }
            if (isset($down[$hook->id])) { continue; }
            if (self::attempt($hook, $d)) { $sent++; } else { $down[$hook->id] = true; }
        }
        return $sent;
    }

    /** One HTTP attempt. Returns true when the receiver answered 2xx. */
    public static function attempt(object $hook, object $d): bool
    {
        $ts = time();
        [$event, $body] = self::body($d);
        $code = null; $excerpt = null;
        // Checked again at send time: the address may now point somewhere private.
        if ($bad = self::validateUrl($hook->url)) { $excerpt = $bad; }
        else try {
            $res = Http::timeout(10)->connectTimeout(5)->withoutRedirecting()->withHeaders([
                'Content-Type' => 'application/json',
                'User-Agent' => 'AzizBazar-Webhooks/1.0',
                'X-AzizBazar-Event' => $event,
                'X-AzizBazar-Delivery' => $d->id,
                'X-AzizBazar-Signature' => self::sign($hook->secret, $ts, $body),
            ])->withBody($body, 'application/json')->post($hook->url);
            $code = $res->status();
            $excerpt = mb_substr(trim(strip_tags((string) $res->body())), 0, 300) ?: null;
        } catch (\Throwable $e) {
            $excerpt = mb_substr($e->getMessage(), 0, 300);
        }
        $ok = $code !== null && $code >= 200 && $code < 300;
        $attempts = (int) $d->attempts + 1;
        $upd = ['attempts' => $attempts, 'response_code' => $code, 'response_excerpt' => $excerpt, 'payload' => $body, 'event' => $event];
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
    public static function test(string $resellerId, ?string $hookId = null): array
    {
        $hook = $hookId ? DB::table('reseller_webhooks')->where('reseller_id', $resellerId)->where('id', $hookId)->first() : self::get($resellerId);
        if (! $hook) { return ['ok' => false, 'message' => 'Save a webhook URL first']; }
        $id = self::queue($resellerId, 'ping', null, ['message' => 'Test event from Aziz Bazar. Your webhook works if you see this.'], [], $hook->id);
        $d = DB::table('reseller_webhook_deliveries')->where('id', $id)->first();
        $ok = self::attempt($hook, $d);
        $d = DB::table('reseller_webhook_deliveries')->where('id', $id)->first();
        if (! $ok) { DB::table('reseller_webhook_deliveries')->where('id', $id)->update(['status' => 'failed', 'next_attempt_at' => null]); }
        return ['ok' => $ok, 'response_code' => $d->response_code, 'message' => $ok ? 'Your website answered ' . $d->response_code . '.' : 'Your website did not accept the test' . ($d->response_code ? ' (HTTP ' . $d->response_code . ')' : '') . ($d->response_excerpt ? ': ' . $d->response_excerpt : '.')];
    }

    public static function recent(string $resellerId, int $limit = 20): array
    {
        return DB::table('reseller_webhook_deliveries as d')->leftJoin('orders as o', 'o.id', '=', 'd.order_id')->leftJoin('products as p', 'p.id', '=', 'd.product_id')
            ->leftJoin('reseller_webhooks as w', 'w.id', '=', 'd.webhook_id')
            ->where('d.reseller_id', $resellerId)->orderByDesc('d.created_at')->limit($limit)
            ->get(['d.id', 'd.event', 'd.status', 'd.attempts', 'd.response_code', 'd.response_excerpt', 'd.created_at', 'd.delivered_at', 'd.next_attempt_at', 'o.order_number', 'p.name_en as product_name', 'd.ref_ids', 'w.url as webhook_url'])
            ->map(function ($r) {
                $a = (array) $r;
                $n = $a['ref_ids'] ? count(json_decode($a['ref_ids'], true) ?: []) : 0;
                unset($a['ref_ids']);
                $a['site'] = $a['webhook_url'] ? parse_url($a['webhook_url'], PHP_URL_HOST) : null;
                unset($a['webhook_url']);
                $a['subject'] = $a['order_number'] ?? $a['product_name'] ?? ($n ? $n . ' product' . ($n === 1 ? '' : 's') : null);
                return $a;
            })->all();
    }

    /** Resend a failed delivery now. */
    public static function retry(string $resellerId, string $deliveryId): bool
    {
        return DB::table('reseller_webhook_deliveries')->where('id', $deliveryId)->where('reseller_id', $resellerId)->where('status', 'failed')
            ->update(['status' => 'pending', 'next_attempt_at' => now(), 'attempts' => 0]) > 0;
    }
}
