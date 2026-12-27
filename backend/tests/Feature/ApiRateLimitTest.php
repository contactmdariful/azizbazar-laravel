<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Signed-in users get their own request budget; visitors share one per IP (generous for mobile networks). */
class ApiRateLimitTest extends TestCase
{
    use RefreshDatabase;

    public function test_data_budget_is_per_user_when_signed_in_and_per_ip_for_visitors(): void
    {
        $this->postJson('/api/db', ['table' => 'products', 'action' => 'select', 'select' => 'id', 'limit' => 1])
            ->assertOk()->assertHeader('X-RateLimit-Limit', '1200');

        User::create(['email' => 'rl@example.com', 'password' => 'rl-pass-123']);
        $token = $this->postJson('/api/auth/login', ['email' => 'rl@example.com', 'password' => 'rl-pass-123'])->json('data.session.access_token');
        $this->assertNotEmpty($token);
        $this->withHeader('Authorization', 'Bearer ' . $token)->postJson('/api/db', ['table' => 'products', 'action' => 'select', 'select' => 'id', 'limit' => 1])
            ->assertOk()->assertHeader('X-RateLimit-Limit', '1500');
        // Token refresh / "who am I" no longer share the strict sign-in budget.
        $this->withHeader('Authorization', 'Bearer ' . $token)->getJson('/api/auth/user')->assertOk()->assertHeader('X-RateLimit-Limit', '1500');
    }
}
