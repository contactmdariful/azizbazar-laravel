<?php

namespace App\Functions;

use App\Services\AuthService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Self-service for the currently signed-in staff member: their own name/phone/avatar/other
 * profile fields, their own email, and their own password — no admin/super_admin permission
 * required, unlike ManageTeam (which manages *other* staff). Always acts on the caller's own
 * user id; a user_id in the request body is ignored.
 */
final class MyProfile
{
    private static function fail(string $m, int $s = 400): array
    {
        return FunctionContext::fail($m, $s);
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user) { return self::fail('Unauthorized', 401); }
        if (! $c->isStaff()) { return self::fail('Forbidden', 403); }
        $uid = $c->user->id;

        switch ($b['action'] ?? null) {
            case 'get':
                $profile = DB::table('team_profiles')->where('user_id', $uid)->first();
                $roles = DB::table('user_roles')->where('user_id', $uid)->pluck('role')->all();
                return FunctionContext::ok(['profile' => [
                    'user_id' => $uid, 'email' => $c->user->email, 'phone_login' => $c->user->phone,
                    'display_name' => $profile->display_name ?? null, 'phone' => $profile->phone ?? null,
                    'address' => $profile->address ?? null, 'designation' => $profile->designation ?? null,
                    'emergency_contact' => $profile->emergency_contact ?? null, 'notes' => $profile->notes ?? null,
                    'avatar_url' => $profile->avatar_url ?? null, 'roles' => $roles,
                ]]);

            case 'update_profile':
                $up = [];
                foreach (['display_name', 'phone', 'address', 'designation', 'emergency_contact', 'notes', 'avatar_url'] as $k) {
                    if (array_key_exists($k, $b)) { $up[$k] = is_string($b[$k]) ? mb_substr(trim($b[$k]), 0, 2000) : $b[$k]; }
                }
                if (! $up) { return self::fail('Nothing to update'); }
                $up['updated_at'] = now()->utc()->format('Y-m-d H:i:s.u');
                if (DB::table('team_profiles')->where('user_id', $uid)->exists()) {
                    DB::table('team_profiles')->where('user_id', $uid)->update($up);
                } else {
                    DB::table('team_profiles')->insert($up + ['id' => (string) Str::uuid(), 'user_id' => $uid, 'is_active' => 1]);
                }
                return FunctionContext::ok(['success' => true]);

            case 'update_email':
                $new = mb_strtolower(trim((string) ($b['new_email'] ?? '')));
                $pw = (string) ($b['current_password'] ?? '');
                if ($new === '') { return self::fail('new_email is required'); }
                if (! filter_var($new, FILTER_VALIDATE_EMAIL)) { return self::fail('Invalid email format'); }
                if (! AuthService::check($pw, $c->user->password)) { return self::fail('Current password is incorrect', 403); }
                $other = AuthService::findByEmail($new);
                if ($other && $other->id !== $uid) { return self::fail('A user with this email address has already been registered'); }
                if ($new === mb_strtolower((string) $c->user->email)) { return FunctionContext::ok(['success' => true]); }
                $c->user->email = $new;
                $c->user->email_verified_at = now();
                $c->user->save();
                return FunctionContext::ok(['success' => true]);

            case 'change_password':
                $cur = (string) ($b['current_password'] ?? '');
                $new = (string) ($b['new_password'] ?? '');
                if (strlen($new) < 6) { return self::fail('New password must be at least 6 characters'); }
                if (! AuthService::check($cur, $c->user->password)) { return self::fail('Current password is incorrect', 403); }
                AuthService::setPassword($c->user, $new);
                AuthService::revokeAll($c->user);
                // re-issue a session for the caller's current device so they aren't logged out by their own change
                return FunctionContext::ok(['success' => true, 'session' => AuthService::issueSession($c->user->fresh())]);
        }
        return self::fail('Invalid action');
    }
}
