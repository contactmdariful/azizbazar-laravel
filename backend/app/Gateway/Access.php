<?php

namespace App\Gateway;

use Illuminate\Support\Facades\DB;

/** Who is calling: replaces Supabase auth.uid() and the SQL helper functions (is_staff, ...). */
final class Access
{
    public const STAFF_ROLES = ['super_admin', 'admin', 'manager', 'support', 'technical'];

    private ?bool $staff = null;
    private ?array $reseller = null;
    private bool $resellerLoaded = false;
    private array $perm = [];
    private ?bool $teamActive = null;

    public function __construct(public readonly ?string $userId = null) {}

    /** Postgres role equivalent: unauthenticated = anon, logged-in = authenticated. */
    public function role(): string
    {
        return $this->userId ? 'authenticated' : 'anon';
    }

    /**
     * team_profiles.is_active: the "Status" toggle in Team Management is meant to deactivate a staff
     * member outright, not just hide a display flag. A missing team_profiles row (not every seeded/
     * imported user has one) is treated as active, matching the original design's default.
     */
    private function teamActive(): bool
    {
        if ($this->teamActive !== null) { return $this->teamActive; }
        if (! $this->userId) { return $this->teamActive = false; }
        $v = DB::table('team_profiles')->where('user_id', $this->userId)->value('is_active');
        return $this->teamActive = ($v === null || (bool) $v);
    }

    /** Same check ManageTeam uses: only admin/super_admin manage other staff accounts (and their avatars). */
    public function isTeamAdmin(): bool
    {
        if (! $this->userId) { return false; }
        return $this->teamActive()
            && DB::table('user_roles')->where('user_id', $this->userId)->whereIn('role', ['super_admin', 'admin'])->exists();
    }

    public function isStaff(): bool
    {
        if (! $this->userId) {
            return false;
        }
        return $this->staff ??= ($this->teamActive() && DB::table('user_roles')
            ->where('user_id', $this->userId)->whereIn('role', self::STAFF_ROLES)->exists());
    }

    private function reseller(): ?array
    {
        if (! $this->resellerLoaded) {
            $this->resellerLoaded = true;
            $r = $this->userId ? DB::table('resellers')->where('user_id', $this->userId)->first(['id', 'status']) : null;
            $this->reseller = $r ? (array) $r : null;
        }
        return $this->reseller;
    }

    /** current_reseller_id() */
    public function resellerId(): ?string
    {
        return $this->reseller()['id'] ?? null;
    }

    /** is_approved_reseller(auth.uid()) */
    public function isApprovedReseller(): bool
    {
        return ($this->reseller()['status'] ?? null) === 'approved';
    }

    /** has_permission(auth.uid(), key) */
    public function hasPermission(string $key): bool
    {
        if (! $this->userId) {
            return false;
        }
        if (array_key_exists($key, $this->perm)) {
            return $this->perm[$key];
        }
        if (! $this->teamActive()) {
            return $this->perm[$key] = false;
        }
        $uid = $this->userId;
        if (DB::table('user_roles')->where('user_id', $uid)->where('role', 'super_admin')->exists()) {
            return $this->perm[$key] = true;
        }
        $viaRole = DB::table('role_permissions as rp')
            ->join('user_roles as ur', 'ur.role', '=', 'rp.role')
            ->where('ur.user_id', $uid)->where('rp.permission_key', $key)->exists();
        $granted = DB::table('user_permissions')->where('user_id', $uid)->where('permission_key', $key)->where('override_type', 'grant')->exists();
        $revoked = DB::table('user_permissions')->where('user_id', $uid)->where('permission_key', $key)->where('override_type', 'revoke')->exists();
        return $this->perm[$key] = (($viaRole || $granted) && ! $revoked);
    }
}
