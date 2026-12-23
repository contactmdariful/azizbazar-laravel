<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class OrderLockTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{0: array, 1: string} [authHeader, userId] */
    private function staff(string $role = 'support'): array
    {
        $email = 'lockstaff-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'staffpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => $role]);
        $h = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'staffpass'])->json('data.session.access_token')];
        return [$h, $u->id];
    }

    public function test_guest_and_non_staff_cannot_use_order_lock(): void
    {
        $this->postJson('/api/functions/order-lock', ['action' => 'list'])->assertStatus(401);

        $email = 'cust-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'custpass']);
        $h = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'custpass'])->json('data.session.access_token')];
        $this->postJson('/api/functions/order-lock', ['action' => 'list'], $h)->assertStatus(401);
    }

    public function test_staff_can_acquire_and_release_a_lock(): void
    {
        [$h] = $this->staff();
        $orderId = (string) Str::uuid();

        $r = $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h)->assertOk()->json();
        $this->assertTrue($r['ok']);
        $this->assertSame($orderId, $r['holder']['order_id']);
        $this->assertDatabaseHas('order_locks', ['order_id' => $orderId]);

        // Re-acquiring your own live lock just refreshes last_seen, not an error.
        $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h)->assertOk()->assertJson(['ok' => true]);

        $this->postJson('/api/functions/order-lock', ['action' => 'release', 'order_id' => $orderId], $h)->assertOk();
        $this->assertDatabaseMissing('order_locks', ['order_id' => $orderId]);
    }

    public function test_a_second_staff_member_is_blocked_without_force(): void
    {
        [$h1] = $this->staff();
        [$h2] = $this->staff();
        $orderId = (string) Str::uuid();

        $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h1)->assertOk()->assertJson(['ok' => true]);

        $r = $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h2)->assertOk()->json();
        $this->assertFalse($r['ok']);
        $this->assertSame($orderId, $r['holder']['order_id']);
    }

    public function test_non_boss_role_cannot_force_takeover(): void
    {
        [$h1] = $this->staff('support');
        [$h2] = $this->staff('support'); // support is NOT a boss role
        $orderId = (string) Str::uuid();

        $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h1)->assertOk();

        $r = $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId, 'force' => true], $h2)->assertOk()->json();
        $this->assertFalse($r['ok'], 'a non-boss role must not be able to force a takeover');
    }

    public function test_manager_or_admin_can_force_takeover(): void
    {
        [$h1] = $this->staff('support');
        [$h2, $bossUid] = $this->staff('manager');
        $orderId = (string) Str::uuid();

        $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h1)->assertOk();

        $r = $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId, 'force' => true], $h2)->assertOk()->json();
        $this->assertTrue($r['ok']);
        $this->assertSame($bossUid, $r['holder']['user_id']);
        $this->assertDatabaseHas('order_locks', ['order_id' => $orderId, 'user_id' => $bossUid]);
    }

    public function test_list_marks_the_callers_own_lock_as_mine(): void
    {
        [$h1, $uid1] = $this->staff();
        [$h2] = $this->staff();
        $orderId = (string) Str::uuid();

        $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h1)->assertOk();

        $mine = $this->postJson('/api/functions/order-lock', ['action' => 'list'], $h1)->assertOk()->json('locks');
        $this->assertTrue(collect($mine)->firstWhere('order_id', $orderId)['mine']);

        $theirs = $this->postJson('/api/functions/order-lock', ['action' => 'list'], $h2)->assertOk()->json('locks');
        $this->assertFalse(collect($theirs)->firstWhere('order_id', $orderId)['mine']);
    }

    public function test_a_stale_lock_can_be_reacquired_by_someone_else(): void
    {
        [$h1] = $this->staff();
        [$h2, $uid2] = $this->staff();
        $orderId = (string) Str::uuid();

        $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h1)->assertOk();
        // Simulate the first holder going stale (past the 90s liveness window).
        DB::table('order_locks')->where('order_id', $orderId)->update(['last_seen' => now()->subSeconds(200)]);

        $r = $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h2)->assertOk()->json();
        $this->assertTrue($r['ok'], 'a stale lock should not block a new acquire');
        $this->assertSame($uid2, $r['holder']['user_id']);
    }

    public function test_list_deletes_rows_abandoned_for_over_ten_minutes(): void
    {
        [$h] = $this->staff();
        $orderId = (string) Str::uuid();

        $this->postJson('/api/functions/order-lock', ['action' => 'acquire', 'order_id' => $orderId], $h)->assertOk();
        DB::table('order_locks')->where('order_id', $orderId)->update(['last_seen' => now()->subMinutes(15)]);

        $this->postJson('/api/functions/order-lock', ['action' => 'list'], $h)->assertOk();
        $this->assertDatabaseMissing('order_locks', ['order_id' => $orderId]);
    }
}
