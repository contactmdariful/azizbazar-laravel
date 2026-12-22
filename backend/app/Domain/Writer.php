<?php

namespace App\Domain;

use App\Gateway\Schema;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The only way application code writes rows. It runs the former Postgres triggers
 * (before/after hooks) so every path (API, RPC, webhooks, jobs) behaves identically.
 * Rows are in raw database representation (decimals as strings, booleans 0/1, datetimes 'Y-m-d H:i:s.u').
 */
final class Writer
{
    /** Tables whose old trigger refreshed updated_at on UPDATE. */
    private const TOUCH_UPDATED_AT = ['email_settings', 'manual_payment_methods', 'order_advance_payments', 'order_returns', 'pickup_batches',
        'product_reseller_prices', 'reseller_notices', 'reseller_payout_accounts', 'reseller_settings', 'reseller_tutorials',
        'reseller_withdrawals', 'resellers', 'reseller_subscription_plans', 'reseller_subscriptions', 'reseller_couriers'];
    private const APPEND_ONLY = ['courier_tracking_events', 'inventory_movements', 'order_events'];

    public static function insert(string $table, array $row): array
    {
        $meta = Schema::table($table);
        $pk = $meta['pk'];
        if (count($pk) === 1 && ($meta['columns'][$pk[0]] ?? null) === 'uuid' && empty($row[$pk[0]])) {
            $row[$pk[0]] = (string) Str::uuid();
        }
        Hooks::before($table, 'insert', null, $row);
        DB::table($table)->insert($row);
        $id = [];
        foreach ($pk as $c) {
            $id[$c] = $row[$c] ?? DB::getPdo()->lastInsertId();
        }
        $new = $pk ? (array) DB::table($table)->where($id)->first() : $row;
        Hooks::after($table, 'insert', null, $new);
        return $new;
    }

    /** @param array<string,mixed> $pk  e.g. ['id' => '...'] */
    public static function update(string $table, array $pk, array $changes): ?array
    {
        if (in_array($table, self::APPEND_ONLY, true)) {
            throw new DomainException('History records cannot be changed or deleted');
        }
        $old = DB::table($table)->where($pk)->lockForUpdate()->first();
        if (! $old) {
            return null;
        }
        $old = (array) $old;
        $new = array_merge($old, $changes);
        if (in_array($table, self::TOUCH_UPDATED_AT, true) && ! array_key_exists('updated_at', $changes)) {
            $new['updated_at'] = Ctx::now();
        }
        Hooks::before($table, 'update', $old, $new);
        $diff = [];
        foreach ($new as $k => $v) {
            if (! array_key_exists($k, $old) || self::distinct($old[$k], $v)) {
                $diff[$k] = $v;
            }
        }
        if ($diff) {
            DB::table($table)->where($pk)->update($diff);
        }
        $fresh = (array) DB::table($table)->where($pk)->first();
        Hooks::after($table, 'update', $old, $fresh);
        return $fresh;
    }

    public static function delete(string $table, array $pk): ?array
    {
        $old = DB::table($table)->where($pk)->lockForUpdate()->first();
        if (! $old) {
            return null;
        }
        $old = (array) $old;
        Hooks::before($table, 'delete', $old, $old);
        DB::table($table)->where($pk)->delete();
        Hooks::after($table, 'delete', $old, $old);
        return $old;
    }

    /** SQL "IS DISTINCT FROM" for raw values. */
    public static function distinct(mixed $a, mixed $b): bool
    {
        if ($a === null || $b === null) {
            return $a !== $b;
        }
        if (is_bool($a)) { $a = (int) $a; }
        if (is_bool($b)) { $b = (int) $b; }
        if (is_numeric($a) && is_numeric($b)) {
            return (float) $a !== (float) $b;
        }
        return (string) $a !== (string) $b;
    }
}
