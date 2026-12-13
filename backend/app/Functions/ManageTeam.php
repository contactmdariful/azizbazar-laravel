<?php

namespace App\Functions;

use App\Models\User;
use App\Services\AuthService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class ManageTeam
{
    private static function fail(string $m, int $s = 400): array
    {
        return FunctionContext::fail($m, $s);
    }

    private static function roles(string $uid): array
    {
        return DB::table('user_roles')->where('user_id', $uid)->pluck('role')->all();
    }

    private static function upsertProfile(string $uid, array $vals): void
    {
        $vals['updated_at'] = now()->utc()->format('Y-m-d H:i:s.u');
        if (DB::table('team_profiles')->where('user_id', $uid)->exists()) {
            DB::table('team_profiles')->where('user_id', $uid)->update($vals);
        } else {
            DB::table('team_profiles')->insert($vals + ['id' => (string) Str::uuid(), 'user_id' => $uid]);
        }
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        if (! $c->user) { return self::fail('Unauthorized', 401); }
        $caller = self::roles($c->user->id);
        if (! array_intersect(['super_admin', 'admin'], $caller)) { return self::fail('Only Super Admin or Admin can manage team', 403); }
        $isSuper = in_array('super_admin', $caller, true);
        $uid = (string) ($b['user_id'] ?? '');

        switch ($b['action'] ?? null) {
            case 'invite':
                $email = trim((string) ($b['email'] ?? '')); $pw = (string) ($b['password'] ?? ''); $role = (string) ($b['role'] ?? '');
                if ($email === '' || $pw === '' || $role === '') { return self::fail('Email, password, and role are required'); }
                if ($role === 'super_admin' && ! $isSuper) { return self::fail('Only Super Admin can create Super Admin users', 403); }
                if (! filter_var($email, FILTER_VALIDATE_EMAIL)) { return self::fail('Unable to validate email address: invalid format'); }
                if (strlen($pw) < 6) { return self::fail('Password should be at least 6 characters.'); }
                if (AuthService::findByEmail($email)) { return self::fail('A user with this email address has already been registered'); }
                if (! in_array($role, ['super_admin', 'admin', 'manager', 'support', 'technical', 'user'], true)) { return self::fail('Invalid role'); }
                $u = new User(['email' => $email, 'password' => $pw]);
                $u->email_verified_at = now();
                $u->save();
                DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'role' => $role]);
                DB::table('team_profiles')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'display_name' => ($b['display_name'] ?? null) ?: explode('@', $email)[0], 'is_active' => 1]);
                return FunctionContext::ok(['success' => true, 'user_id' => $u->id]);

            case 'update':
                if ($uid === '') { return self::fail('user_id is required'); }
                if (! empty($b['role'])) {
                    if ($b['role'] === 'super_admin' && ! $isSuper) { return self::fail('Only Super Admin can create Super Admin users', 403); }
                    DB::table('user_roles')->where('user_id', $uid)->where('role', '<>', 'super_admin')->delete();
                    DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $uid, 'role' => $b['role']]);
                }
                $up = [];
                if (array_key_exists('is_active', $b)) { $up['is_active'] = $b['is_active'] ? 1 : 0; }
                if (array_key_exists('display_name', $b)) { $up['display_name'] = $b['display_name']; }
                if ($up) { self::upsertProfile($uid, $up); }
                // Deactivating isn't just a display flag: it must actually end their access right away.
                if (array_key_exists('is_active', $up) && $up['is_active'] === 0 && ($t = User::find($uid))) {
                    AuthService::revokeAll($t);
                }
                return FunctionContext::ok(['success' => true]);

            case 'update_profile':
                if ($uid === '') { return self::fail('user_id is required'); }
                $up = [];
                foreach (['display_name', 'phone', 'address', 'designation', 'emergency_contact', 'notes', 'avatar_url'] as $k) {
                    if (array_key_exists($k, $b)) { $up[$k] = $b[$k]; }
                }
                self::upsertProfile($uid, $up);
                return FunctionContext::ok(['success' => true]);

            case 'reset_password':
                $pw = (string) ($b['new_password'] ?? '');
                if ($uid === '' || $pw === '') { return self::fail('user_id and new_password are required'); }
                if (strlen($pw) < 6) { return self::fail('Password must be at least 6 characters'); }
                if (in_array('super_admin', self::roles($uid), true) && ! $isSuper) { return self::fail('Only Super Admin can reset Super Admin password', 403); }
                $t = User::find($uid);
                if (! $t) { return self::fail('User not found'); }
                AuthService::setPassword($t, $pw);
                AuthService::revokeAll($t);
                return FunctionContext::ok(['success' => true]);

            case 'update_email':
                $new = trim((string) ($b['new_email'] ?? ''));
                if ($uid === '' || $new === '') { return self::fail('user_id and new_email are required'); }
                if (in_array('super_admin', self::roles($uid), true) && ! $isSuper) { return self::fail('Only Super Admin can change Super Admin email', 403); }
                if (! filter_var($new, FILTER_VALIDATE_EMAIL)) { return self::fail('Unable to validate email address: invalid format'); }
                $other = AuthService::findByEmail($new);
                if ($other && $other->id !== $uid) { return self::fail('A user with this email address has already been registered'); }
                $t = User::find($uid);
                if (! $t) { return self::fail('User not found'); }
                $t->email = $new; $t->email_verified_at = now(); $t->save();
                return FunctionContext::ok(['success' => true]);

            case 'remove':
                if ($uid === '') { return self::fail('user_id is required'); }
                if (in_array('super_admin', self::roles($uid), true)) { return self::fail('Cannot remove a Super Admin', 403); }
                DB::table('user_roles')->where('user_id', $uid)->delete();
                DB::table('team_profiles')->where('user_id', $uid)->update(['is_active' => 0]);
                if ($t = User::find($uid)) { AuthService::revokeAll($t); }
                return FunctionContext::ok(['success' => true]);

            case 'get_emails':
                if (! is_array($b['user_ids'] ?? null)) { return self::fail('user_ids array is required'); }
                return FunctionContext::ok(['emails' => (object) DB::table('users')->whereIn('id', $b['user_ids'])->pluck('email', 'id')->all()]);
        }
        return self::fail('Invalid action');
    }
}
