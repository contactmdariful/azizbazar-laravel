<?php

namespace App\Services\ResellerApp;

use App\Models\User;
use App\Services\AuthService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/** Phones signed in to the AB Reseller app: the phone key, the PIN and the short sessions made from them. */
final class Devices
{
    public const SESSION_HOURS = 12;
    public const MAX_PIN_ATTEMPTS = 5;
    public const MAX_DEVICES = 5;

    public static function passwordMark(User $u): string
    {
        return hash('sha256', 'app|' . $u->getAuthPassword());
    }

    public static function banned(User $u): bool
    {
        return (bool) ($u->banned_until && $u->banned_until->isFuture());
    }

    /** New phone (or the same phone signing in again). Returns [row, "id.secret"]. */
    public static function register(User $u, object $reseller, array $info, ?string $previousKey, ?string $ip): array
    {
        $old = $previousKey ? self::find($previousKey) : null;
        if ($old && $old->user_id === $u->id) { self::revoke($old->id, 'replaced'); }
        $live = DB::table('reseller_app_devices')->where('user_id', $u->id)->whereNull('revoked_at')->orderByDesc('last_used_at')->orderByDesc('created_at')->pluck('id');
        foreach ($live->slice(self::MAX_DEVICES - 1) as $id) { self::revoke($id, 'too_many'); }
        $id = (string) Str::uuid();
        $secret = Str::random(48);
        DB::table('reseller_app_devices')->insert(['id' => $id, 'user_id' => $u->id, 'reseller_id' => $reseller->id,
            'name' => mb_substr(trim((string) ($info['device_name'] ?? '')) ?: 'Phone', 0, 120), 'platform' => ($info['platform'] ?? '') === 'ios' ? 'ios' : 'android',
            'app_version' => mb_substr((string) ($info['app_version'] ?? ''), 0, 20) ?: null, 'secret_hash' => hash('sha256', $secret), 'password_mark' => self::passwordMark($u),
            'last_used_at' => now(), 'last_ip' => $ip, 'created_at' => now(), 'updated_at' => now()]);
        return [DB::table('reseller_app_devices')->where('id', $id)->first(), $id . '.' . $secret];
    }

    /** The row for a phone key, revoked or not; null when the key is wrong. */
    public static function find(string $key, bool $lock = false): ?object
    {
        [$id, $secret] = array_pad(explode('.', $key, 2), 2, '');
        if (! Str::isUuid($id) || $secret === '') { return null; }
        $q = DB::table('reseller_app_devices')->where('id', $id);
        $d = $lock ? $q->lockForUpdate()->first() : $q->first();
        return $d && hash_equals($d->secret_hash, hash('sha256', $secret)) ? $d : null;
    }

    /** A short access token tied to this phone; the normal /rpc, /functions and /db endpoints accept it. */
    public static function session(User $u, string $deviceId): array
    {
        self::dropSessions($deviceId);
        $exp = now()->addHours(self::SESSION_HOURS);
        $t = $u->createToken('app:' . $deviceId, ['access'], $exp)->plainTextToken;
        $u->forceFill(['last_sign_in_at' => now()])->saveQuietly();
        return ['access_token' => $t, 'token_type' => 'bearer', 'expires_in' => self::SESSION_HOURS * 3600, 'expires_at' => $exp->timestamp, 'user' => AuthService::userArray($u)];
    }

    public static function dropSessions(string $deviceId): void
    {
        DB::table('personal_access_tokens')->where('name', 'app:' . $deviceId)->delete();
    }

    public static function revoke(string $deviceId, string $reason): void
    {
        DB::table('reseller_app_devices')->where('id', $deviceId)->whereNull('revoked_at')->update(['revoked_at' => now(), 'revoked_reason' => $reason, 'pin_hash' => null, 'updated_at' => now()]);
        self::dropSessions($deviceId);
    }

    public static function revokeForUser(string $userId, string $reason): void
    {
        foreach (DB::table('reseller_app_devices')->where('user_id', $userId)->whereNull('revoked_at')->pluck('id') as $id) { self::revoke($id, $reason); }
    }

    /** Forget the PIN: the phone must sign in with the password again and choose a new one. */
    public static function resetPin(string $deviceId): void
    {
        DB::table('reseller_app_devices')->where('id', $deviceId)->whereNull('revoked_at')->update(['pin_hash' => null, 'pin_attempts' => 0, 'updated_at' => now()]);
        self::dropSessions($deviceId);
    }

    public static function weakPin(string $pin): bool
    {
        return preg_match('/^(\d)\1{3}$/', $pin) === 1 || in_array($pin, ['1234', '4321', '0123'], true);
    }

    public static function setPin(string $deviceId, string $pin): void
    {
        DB::table('reseller_app_devices')->where('id', $deviceId)->update(['pin_hash' => Hash::make($pin), 'pin_attempts' => 0, 'updated_at' => now()]);
    }

    /** What the web panel and the admin see: never any key or PIN material. */
    public static function list(string $resellerId): array
    {
        return DB::table('reseller_app_devices')->where('reseller_id', $resellerId)->whereNull('revoked_at')->orderByDesc('last_used_at')->get()
            ->map(fn ($d) => ['id' => $d->id, 'name' => $d->name, 'platform' => $d->platform, 'app_version' => $d->app_version, 'has_pin' => $d->pin_hash !== null,
                'last_used_at' => $d->last_used_at ? \Illuminate\Support\Carbon::parse($d->last_used_at)->toIso8601String() : null,
                'created_at' => \Illuminate\Support\Carbon::parse($d->created_at)->toIso8601String()])->all();
    }
}
