<?php

namespace App\Domain;

use App\Gateway\Access;
use Illuminate\Support\Facades\DB;

/**
 * Request context. Replaces auth.uid() and Postgres set_config('app.*') session settings.
 * Background jobs / webhooks run with no user (= "system", same as service_role in Supabase).
 */
final class Ctx
{
    private static ?Access $access = null;
    private static array $settings = [];

    public static function begin(?Access $access = null): void
    {
        self::$access = $access ?? new Access(null);
        self::$settings = [];
    }

    public static function access(): Access
    {
        return self::$access ??= new Access(null);
    }

    public static function uid(): ?string
    {
        return self::access()->userId;
    }

    public static function set(string $key, ?string $value): void
    {
        self::$settings[$key] = $value ?? '';
    }

    public static function get(string $key): ?string
    {
        $v = self::$settings[$key] ?? '';
        return $v === '' ? null : $v;
    }

    public static function require(string $permission): void
    {
        if (! self::access()->hasPermission($permission)) {
            throw new DomainException("You do not have permission for this action ($permission)", '42501');
        }
    }

    /** current_actor_name() */
    public static function actorName(): ?string
    {
        $uid = self::uid();
        if (! $uid) {
            return null;
        }
        $n = DB::table('team_profiles')->where('user_id', $uid)->value('display_name');
        return $n ?: DB::table('users')->where('id', $uid)->value('email');
    }

    public static function now(): string
    {
        return now()->utc()->format('Y-m-d H:i:s.u');
    }
}
