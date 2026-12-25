<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Landing Pages: introduce two distinct permission keys (`landing.view`, `landing.manage`) so the
 * Team > permission-override UI can grant/revoke landing-page access per staff member, same as
 * `orders.view`/`orders.edit` and `marketing.manage` already work (see Access::hasPermission()).
 *
 * Idempotent and additive only: grants both keys to every role in Access::STAFF_ROLES so every
 * staff member who can manage landing pages TODAY (via the old coarse isStaff() check) keeps that
 * exact access after LandingPages::handle() starts enforcing these keys — no live lockout. A team
 * admin can later tighten this per-role or per-user from the existing Team permissions screen,
 * the same way they already do for other modules.
 */
return new class extends Migration
{
    public function up(): void
    {
        $perms = [
            ['key' => 'landing.view', 'label' => 'Landing pages: view', 'group_name' => 'Landing Pages'],
            ['key' => 'landing.manage', 'label' => 'Landing pages: create, edit, publish', 'group_name' => 'Landing Pages'],
        ];
        foreach ($perms as $p) {
            if (! DB::table('permissions')->where('key', $p['key'])->exists()) {
                DB::table('permissions')->insert(['id' => (string) Str::uuid(), ...$p, 'created_at' => now()]);
            }
        }

        $staffRoles = ['super_admin', 'admin', 'manager', 'support', 'technical'];
        foreach ($staffRoles as $role) {
            foreach (['landing.view', 'landing.manage'] as $key) {
                if (! DB::table('role_permissions')->where('role', $role)->where('permission_key', $key)->exists()) {
                    DB::table('role_permissions')->insert(['id' => (string) Str::uuid(), 'role' => $role, 'permission_key' => $key, 'created_at' => now()]);
                }
            }
        }
    }

    public function down(): void
    {
        DB::table('role_permissions')->whereIn('permission_key', ['landing.view', 'landing.manage'])->delete();
        DB::table('permissions')->whereIn('key', ['landing.view', 'landing.manage'])->delete();
    }
};
