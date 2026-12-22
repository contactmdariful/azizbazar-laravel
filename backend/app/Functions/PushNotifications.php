<?php

namespace App\Functions;

use App\Domain\Ctx;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

/**
 * Web push (no native app yet). Anyone can subscribe (customer storefront, logged-in reseller,
 * logged-in staff); only staff can broadcast. Audience is inferred from the caller for
 * reseller/staff subscribers and taken from the body (defaulting to 'customer') for anonymous ones.
 */
final class PushNotifications
{
    private const AUDIENCES = ['customer', 'reseller', 'staff'];

    private static function vapidConfig(): array
    {
        $raw = DB::table('site_settings')->where('key', 'vapid_keys')->value('value');
        $cfg = is_string($raw) ? json_decode($raw, true) : $raw;
        if (is_array($cfg) && ! empty($cfg['publicKey']) && ! empty($cfg['privateKey'])) {
            return $cfg;
        }
        $keys = \Minishlink\WebPush\VAPID::createVapidKeys();
        $cfg = ['publicKey' => $keys['publicKey'], 'privateKey' => $keys['privateKey'], 'subject' => 'mailto:support@azizbazar.com'];
        DB::table('site_settings')->updateOrInsert(['key' => 'vapid_keys'], ['id' => (string) Str::uuid(), 'key' => 'vapid_keys', 'value' => json_encode($cfg)]);
        return $cfg;
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? null;
        return match ($action) {
            'vapid_public_key' => self::publicKey(),
            'subscribe' => self::subscribe($b, $c),
            'unsubscribe' => self::unsubscribe($b),
            'broadcast' => self::broadcast($b, $c),
            'history' => self::history($c),
            default => FunctionContext::fail('Invalid action'),
        };
    }

    private static function publicKey(): array
    {
        return FunctionContext::ok(['public_key' => self::vapidConfig()['publicKey']]);
    }

    private static function subscribe(array $b, FunctionContext $c): array
    {
        $sub = $b['subscription'] ?? null;
        $endpoint = is_string($sub['endpoint'] ?? null) ? $sub['endpoint'] : null;
        $p256dh = $sub['keys']['p256dh'] ?? null;
        $auth = $sub['keys']['auth'] ?? null;
        if (! $endpoint || ! $p256dh || ! $auth) { return FunctionContext::fail('Invalid push subscription'); }

        $audience = $b['audience'] ?? 'customer';
        $subscriberId = null;
        if ($c->user) {
            $reseller = DB::table('resellers')->where('user_id', $c->user->getKey())->first();
            if ($reseller && $reseller->status === 'approved') {
                $audience = 'reseller';
                $subscriberId = $reseller->id;
            } elseif ($c->isStaff()) {
                $audience = 'staff';
                $subscriberId = $c->user->getKey();
            }
        }
        if (! in_array($audience, self::AUDIENCES, true)) { $audience = 'customer'; }

        $hash = hash('sha256', $endpoint);
        DB::table('push_subscriptions')->updateOrInsert(
            ['endpoint_hash' => $hash],
            ['id' => (string) Str::uuid(), 'audience' => $audience, 'subscriber_id' => $subscriberId, 'endpoint' => $endpoint, 'endpoint_hash' => $hash,
                'p256dh' => mb_substr((string) $p256dh, 0, 255), 'auth' => mb_substr((string) $auth, 0, 255), 'user_agent' => mb_substr((string) ($b['user_agent'] ?? ''), 0, 300) ?: null, 'updated_at' => now()],
        );
        return FunctionContext::ok(['success' => true]);
    }

    private static function unsubscribe(array $b): array
    {
        $endpoint = $b['endpoint'] ?? null;
        if (! $endpoint) { return FunctionContext::fail('Endpoint required'); }
        DB::table('push_subscriptions')->where('endpoint_hash', hash('sha256', (string) $endpoint))->delete();
        return FunctionContext::ok(['success' => true]);
    }

    /** Sends a push notification to every subscription under the requested audience. Prunes dead (410 Gone / expired) subscriptions as it goes. */
    private static function broadcast(array $b, FunctionContext $c): array
    {
        if (! $c->isStaff() || ! $c->access()->hasPermission('marketing.manage')) { return FunctionContext::fail('Only staff with marketing access can send broadcasts', 403); }
        $title = trim((string) ($b['title'] ?? ''));
        $body = trim((string) ($b['body'] ?? ''));
        $url = trim((string) ($b['url'] ?? '')) ?: null;
        $audience = $b['audience'] ?? 'all';
        if ($title === '' || mb_strlen($title) > 150) { return FunctionContext::fail('Title is required (max 150 characters)'); }
        if ($body === '' || mb_strlen($body) > 500) { return FunctionContext::fail('Message is required (max 500 characters)'); }
        if (! in_array($audience, ['all', ...self::AUDIENCES], true)) { return FunctionContext::fail('Invalid audience'); }

        $q = DB::table('push_subscriptions');
        if ($audience !== 'all') { $q->where('audience', $audience); }
        $subs = $q->get();

        $cfg = self::vapidConfig();
        // Pass Laravel's logger so the library logs its "install GMP/BCMath for speed" notice via
        // PSR-3 instead of trigger_error() — Laravel's error handler turns an unhandled E_USER_NOTICE
        // into a thrown ErrorException, which would otherwise fail every broadcast on a server without
        // those (optional, perf-only) extensions.
        $wp = new WebPush(['VAPID' => $cfg], [], null, null, null, null, app('log'));
        $payload = json_encode(['title' => $title, 'body' => $body, 'url' => $url]);
        foreach ($subs as $s) {
            $wp->queueNotification(Subscription::create(['endpoint' => $s->endpoint, 'keys' => ['p256dh' => $s->p256dh, 'auth' => $s->auth]]), $payload);
        }
        $sent = 0; $failed = 0; $dead = [];
        foreach ($wp->flush() as $report) {
            if ($report->isSuccess()) { $sent++; } else {
                $failed++;
                if ($report->isSubscriptionExpired()) { $dead[] = $report->getRequest()->getUri()->__toString(); }
            }
        }
        if ($dead) { DB::table('push_subscriptions')->whereIn('endpoint_hash', array_map(fn ($e) => hash('sha256', $e), $dead))->delete(); }

        DB::table('push_broadcasts')->insert(['id' => (string) Str::uuid(), 'title' => $title, 'body' => $body, 'url' => $url, 'audience' => $audience,
            'sent_count' => $sent, 'failed_count' => $failed, 'created_by' => Ctx::uid(), 'created_at' => now(), 'updated_at' => now()]);

        return FunctionContext::ok(['success' => true, 'sent' => $sent, 'failed' => $failed, 'total' => $subs->count()]);
    }

    /**
     * Sends a push notification to a single subscriber's devices (e.g. a reseller's subscription
     * renewal reminder). Not an admin broadcast, so it is not logged in push_broadcasts. Silently
     * does nothing if that subscriber has no push subscription — the caller should still fall back
     * to its own in-app/email notice.
     */
    public static function sendToSubscriber(string $audience, string $subscriberId, string $title, string $body, ?string $url = null): int
    {
        $subs = DB::table('push_subscriptions')->where('audience', $audience)->where('subscriber_id', $subscriberId)->get();
        if ($subs->isEmpty()) { return 0; }
        $cfg = self::vapidConfig();
        $wp = new WebPush(['VAPID' => $cfg], [], null, null, null, null, app('log'));
        $payload = json_encode(['title' => $title, 'body' => $body, 'url' => $url]);
        foreach ($subs as $s) {
            $wp->queueNotification(Subscription::create(['endpoint' => $s->endpoint, 'keys' => ['p256dh' => $s->p256dh, 'auth' => $s->auth]]), $payload);
        }
        $sent = 0; $dead = [];
        foreach ($wp->flush() as $report) {
            if ($report->isSuccess()) { $sent++; } elseif ($report->isSubscriptionExpired()) { $dead[] = $report->getRequest()->getUri()->__toString(); }
        }
        if ($dead) { DB::table('push_subscriptions')->whereIn('endpoint_hash', array_map(fn ($e) => hash('sha256', $e), $dead))->delete(); }
        return $sent;
    }

    private static function history(FunctionContext $c): array
    {
        if (! $c->isStaff()) { return FunctionContext::fail('Only staff can view broadcast history', 403); }
        $rows = DB::table('push_broadcasts')->orderByDesc('created_at')->limit(100)->get();
        return FunctionContext::ok(['broadcasts' => $rows]);
    }
}
