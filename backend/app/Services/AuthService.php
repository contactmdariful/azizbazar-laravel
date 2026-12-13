<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/** Session handling that mimics the Supabase auth session shape the frontend already understands. */
final class AuthService
{
    public const ACCESS_HOURS = 24 * 7;
    public const REFRESH_DAYS = 90;

    /** bcrypt $2a$ (GoTrue) and $2y$ (PHP) are the same algorithm. */
    public static function check(string $plain, ?string $hash): bool
    {
        if (! $hash) {
            return false;
        }
        $h = preg_match('/^\$2[abx]\$/', $hash) ? '$2y$' . substr($hash, 4) : $hash; // same algorithm, PHP only knows $2y$
        return password_verify($plain, $h);
    }

    public static function userArray(User $u): array
    {
        return [
            'id' => $u->id, 'aud' => 'authenticated', 'role' => 'authenticated', 'email' => $u->email, 'phone' => $u->phone ?? '',
            'email_confirmed_at' => $u->email_verified_at?->toIso8601String(), 'app_metadata' => (object) ($u->app_metadata ?? ['provider' => 'email']),
            'user_metadata' => (object) ($u->user_metadata ?? []), 'created_at' => $u->created_at?->toIso8601String(), 'updated_at' => $u->updated_at?->toIso8601String(),
        ];
    }

    public static function issueSession(User $u): array
    {
        $exp = now()->addHours(self::ACCESS_HOURS);
        $access = $u->createToken('access', ['access'], $exp)->plainTextToken;
        $refresh = $u->createToken('refresh', ['refresh'], now()->addDays(self::REFRESH_DAYS))->plainTextToken;
        $u->forceFill(['last_sign_in_at' => now()])->saveQuietly();
        return ['access_token' => $access, 'token_type' => 'bearer', 'expires_in' => self::ACCESS_HOURS * 3600, 'expires_at' => $exp->timestamp,
            'refresh_token' => $refresh, 'user' => self::userArray($u)];
    }

    public static function findByEmail(string $email): ?User
    {
        return User::whereRaw('lower(email) = ?', [mb_strtolower(trim($email))])->first();
    }

    public static function revokeAll(User $u): void
    {
        DB::table('personal_access_tokens')->where('tokenable_id', $u->id)->delete();
    }

    public static function setPassword(User $u, string $plain, array $meta = []): void
    {
        $u->password = $plain; // hashed by cast
        if ($meta) { $u->user_metadata = array_merge($u->user_metadata ?? [], $meta); }
        $u->save();
    }
}
