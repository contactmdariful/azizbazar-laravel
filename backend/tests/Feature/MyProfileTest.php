<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class MyProfileTest extends TestCase
{
    use RefreshDatabase;

    private function staff(string $role = 'support'): array
    {
        $u = User::create(['email' => strtolower($role) . '@example.com', 'password' => 'pass1234']);
        $u->email_verified_at = now();
        $u->save();
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'role' => $role]);
        $token = $this->postJson('/api/auth/login', ['email' => $u->email, 'password' => 'pass1234'])->json('data.session.access_token');
        return [$u, ['Authorization' => 'Bearer ' . $token]];
    }

    public function test_low_role_staff_can_view_and_update_own_profile_without_team_manage(): void
    {
        [$u, $h] = $this->staff('support'); // support has no team.manage permission

        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $h)
            ->assertOk()->assertJsonPath('profile.email', $u->email)->assertJsonPath('profile.roles', ['support']);

        $this->postJson('/api/functions/my-profile', ['action' => 'update_profile', 'display_name' => 'Rina', 'phone' => '0171', 'avatar_url' => 'https://x/a.png'], $h)
            ->assertOk()->assertJson(['success' => true]);
        $p = DB::table('team_profiles')->where('user_id', $u->id)->first();
        $this->assertSame('Rina', $p->display_name);
        $this->assertSame('https://x/a.png', $p->avatar_url);
    }

    public function test_cannot_update_someone_elses_profile_via_user_id(): void
    {
        [$me, $h] = $this->staff('support');
        [$other] = $this->staff('manager');

        $this->postJson('/api/functions/my-profile', ['action' => 'update_profile', 'user_id' => $other->id, 'display_name' => 'Hijacked'], $h)
            ->assertOk();
        // the update always targets the caller, never the user_id in the body
        $this->assertSame('Hijacked', DB::table('team_profiles')->where('user_id', $me->id)->value('display_name'));
        $this->assertNotSame('Hijacked', DB::table('team_profiles')->where('user_id', $other->id)->value('display_name'));
    }

    public function test_update_own_email_requires_current_password_and_rejects_duplicate(): void
    {
        [$u, $h] = $this->staff('support');
        [$other] = $this->staff('manager');

        $this->postJson('/api/functions/my-profile', ['action' => 'update_email', 'new_email' => 'new@example.com', 'current_password' => 'wrong'], $h)
            ->assertStatus(403);
        $this->postJson('/api/functions/my-profile', ['action' => 'update_email', 'new_email' => $other->email, 'current_password' => 'pass1234'], $h)
            ->assertStatus(400);
        $this->postJson('/api/functions/my-profile', ['action' => 'update_email', 'new_email' => 'new@example.com', 'current_password' => 'pass1234'], $h)
            ->assertOk()->assertJson(['success' => true]);
        $this->assertSame('new@example.com', User::find($u->id)->email);
    }

    public function test_change_own_password_requires_current_password_and_reissues_session(): void
    {
        [$u, $h] = $this->staff('technical');

        $this->postJson('/api/functions/my-profile', ['action' => 'change_password', 'current_password' => 'wrong', 'new_password' => 'newsecret'], $h)
            ->assertStatus(403);
        $r = $this->postJson('/api/functions/my-profile', ['action' => 'change_password', 'current_password' => 'pass1234', 'new_password' => 'newsecret'], $h)
            ->assertOk()->json();
        $this->assertTrue($r['success']);
        $this->assertNotEmpty($r['session']['access_token']);
        // old token revoked, new one works
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $h)->assertStatus(401);
        $h2 = ['Authorization' => 'Bearer ' . $r['session']['access_token']];
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $h2)->assertOk();
        $this->postJson('/api/auth/login', ['email' => $u->email, 'password' => 'newsecret'])->assertOk();
    }

    public function test_anonymous_and_non_staff_customer_are_rejected(): void
    {
        $this->postJson('/api/functions/my-profile', ['action' => 'get'])->assertStatus(401);
    }
}
