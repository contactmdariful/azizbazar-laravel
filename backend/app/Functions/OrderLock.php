<?php

namespace App\Functions;

use Illuminate\Support\Facades\DB;

/**
 * "Who's working on this order" presence/hard-lock, ported from the Zabely sister codebase's
 * `backend/app/Functions/OrderLock.php`. Simple polling, no websocket/broadcast infra:
 *  - Admin order-detail UI calls `acquire` on mount and every 30s (heartbeat) and on tab-focus.
 *  - Admin orders-list UI calls `list` every 15s to show a badge on rows someone else is in.
 *  - A lock is "live" for LIVE seconds after its last heartbeat; `list` also opportunistically
 *    deletes rows that have gone stale for 10+ minutes (abandoned tabs, crashed sessions).
 *  - This is a genuine hard lock: a non-holder's order-detail page is read-only (frontend-enforced
 *    via the hook's `locked` flag) unless they force-takeover, which is restricted to
 *    super_admin/admin/manager (this project's closest equivalent of Zabely's BOSS_ROLES).
 *  - Fail-open by design: if this endpoint is unreachable, the frontend hook treats the order as
 *    unlocked rather than blocking the page — a presence feature must never be able to brick
 *    order editing.
 *
 * Scope: admin-panel-only. Nothing here is called by ManageResellers::placeOrder, the reseller
 * dashboard, POS, or any storefront-facing code path — this table/handler has no bearing on
 * reseller profit/wallet accounting or order placement.
 */
final class OrderLock
{
    /** Seconds a lock stays "live" after its last heartbeat (acquire call). */
    public const LIVE = 90;

    /** Rows with last_seen older than this are deleted outright on every `list` call. */
    private const STALE_MINUTES = 10;

    /** This project's equivalent of Zabely's BOSS_ROLES — who may force-takeover someone else's live lock. */
    private const BOSS_ROLES = ['super_admin', 'admin', 'manager'];

    private static function fail(string $m, int $s = 400): array
    {
        return FunctionContext::fail($m, $s);
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->request->isMethod('POST')) {
            return self::fail('POST only', 405);
        }
        if (! $c->user || ! $c->isStaff()) {
            return self::fail('Unauthorized', 401);
        }

        $action = $b['action'] ?? $c->request->query('action') ?? $c->request->attributes->get('fn_action');

        return match ($action) {
            'list' => self::list($c),
            'acquire' => self::acquire($b, $c),
            'release' => self::release($b, $c),
            default => self::fail('Invalid action'),
        };
    }

    /** Deletes long-abandoned rows, then returns every currently-live lock. */
    private static function list(FunctionContext $c): array
    {
        $uid = (string) $c->user->id;
        DB::table('order_locks')->where('last_seen', '<', now()->subMinutes(self::STALE_MINUTES))->delete();

        $rows = DB::table('order_locks')
            ->where('last_seen', '>=', now()->subSeconds(self::LIVE))
            ->get(['order_id', 'user_id', 'user_name']);

        return FunctionContext::ok(['locks' => $rows->map(fn ($l) => [
            'order_id' => $l->order_id,
            'user_id' => $l->user_id,
            'user_name' => $l->user_name,
            'mine' => $l->user_id === $uid,
        ])->all()]);
    }

    private static function release(array $b, FunctionContext $c): array
    {
        $orderId = (string) ($b['order_id'] ?? '');
        if ($orderId === '') {
            return self::fail('order_id required');
        }
        DB::table('order_locks')->where('order_id', $orderId)->where('user_id', (string) $c->user->id)->delete();
        return FunctionContext::ok(['ok' => true]);
    }

    private static function acquire(array $b, FunctionContext $c): array
    {
        $orderId = (string) ($b['order_id'] ?? '');
        if ($orderId === '') {
            return self::fail('order_id required');
        }
        $uid = (string) $c->user->id;
        $name = self::nameOf($uid, $c->user->email ?? 'Staff');
        $force = self::canForce($b, $c);

        return DB::transaction(function () use ($orderId, $uid, $name, $force) {
            $row = DB::table('order_locks')->where('order_id', $orderId)->lockForUpdate()->first();
            $alive = $row && $row->last_seen >= now()->subSeconds(self::LIVE)->toDateTimeString();

            if ($row && $alive && $row->user_id !== $uid) {
                if (! $force) {
                    return FunctionContext::ok(['ok' => false, 'holder' => [
                        'order_id' => $orderId, 'user_id' => $row->user_id, 'user_name' => $row->user_name,
                    ]]);
                }
                // Boss-role force-takeover: fall through and overwrite below.
            }

            if ($row && $alive && $row->user_id === $uid) {
                DB::table('order_locks')->where('order_id', $orderId)->update(['last_seen' => now()]);
            } else {
                DB::table('order_locks')->where('order_id', $orderId)->delete();
                DB::table('order_locks')->insert([
                    'order_id' => $orderId, 'user_id' => $uid, 'user_name' => $name,
                    'locked_at' => now(), 'last_seen' => now(),
                ]);
            }

            return FunctionContext::ok(['ok' => true, 'holder' => [
                'order_id' => $orderId, 'user_id' => $uid, 'user_name' => $name,
            ]]);
        });
    }

    /** Only a boss-role (super_admin/admin/manager) caller, and only when they explicitly asked to force. */
    private static function canForce(array $b, FunctionContext $c): bool
    {
        if (empty($b['force'])) {
            return false;
        }
        $roles = DB::table('user_roles')->where('user_id', $c->user->id)->pluck('role')->all();
        return array_intersect($roles, self::BOSS_ROLES) !== [];
    }

    private static function nameOf(string $uid, string $fallback): string
    {
        $name = DB::table('team_profiles')->where('user_id', $uid)->value('display_name');
        return mb_substr(trim((string) ($name ?: $fallback)), 0, 120);
    }
}
