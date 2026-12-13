<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_with_legacy_2a_hash_session_refresh_logout(): void
    {
        $hash = '$2a$10$' . substr(password_hash('secret12', PASSWORD_BCRYPT, ['cost' => 10]), 7); // GoTrue-style prefix
        DB::table('users')->insert(['id' => $id = (string) Str::uuid(), 'email' => 'Admin@Example.com', 'password' => $hash, 'created_at' => now(), 'updated_at' => now()]);
        $bad = $this->postJson('/api/auth/login', ['email' => 'admin@example.com', 'password' => 'nope']);
        $bad->assertStatus(400)->assertJsonPath('error.message', 'Invalid login credentials');
        $ok = $this->postJson('/api/auth/login', ['email' => 'admin@example.com', 'password' => 'secret12']);
        $ok->assertOk()->assertJsonPath('data.user.id', $id);
        $s = $ok->json('data.session');
        $this->getJson('/api/auth/user', ['Authorization' => 'Bearer ' . $s['access_token']])->assertOk()->assertJsonPath('data.user.email', 'Admin@Example.com');
        $r = $this->postJson('/api/auth/refresh', ['refresh_token' => $s['refresh_token']])->assertOk();
        $this->postJson('/api/auth/refresh', ['refresh_token' => $s['refresh_token']])->assertStatus(401); // single use
        $new = $r->json('data.session');
        $this->putJson('/api/auth/user', ['password' => 'newsecret'], ['Authorization' => 'Bearer ' . $new['access_token']])->assertOk();
        $this->postJson('/api/auth/login', ['email' => 'admin@example.com', 'password' => 'newsecret'])->assertOk();
        $this->postJson('/api/auth/logout', [], ['Authorization' => 'Bearer ' . $new['access_token']])->assertOk();
        $this->getJson('/api/auth/user', ['Authorization' => 'Bearer ' . $new['access_token']])->assertStatus(401);
    }

    public function test_access_token_works_for_gateway(): void
    {
        $u = User::create(['email' => 'g@example.com', 'password' => 'abcdef']);
        $s = $this->postJson('/api/auth/login', ['email' => 'g@example.com', 'password' => 'abcdef'])->json('data.session');
        $this->postJson('/api/rpc', ['fn' => 'order_lifecycle_counts', 'args' => []], ['Authorization' => 'Bearer ' . $s['access_token']])->assertStatus(403); // not staff
        $this->postJson('/api/rpc', ['fn' => 'order_lifecycle_counts'])->assertStatus(403);
    }

    public function test_customer_otp_login_flow(): void
    {
        $send = $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01712345678'])->assertOk();
        $this->assertTrue($send->json('success'));
        $otp = DB::table('customer_otps')->where('phone', '01712345678')->value('otp_code');
        $this->postJson('/api/functions/customer-auth', ['action' => 'verify-otp', 'phone' => '01712345678', 'otp' => '000000'])->assertStatus(400)->assertJsonPath('error', 'Invalid OTP');
        $v = $this->postJson('/api/functions/customer-auth', ['action' => 'verify-otp', 'phone' => '01712345678', 'otp' => $otp])->assertOk();
        $this->assertTrue($v->json('needs_password_setup'));
        $tok = $v->json('session.access_token');
        $this->assertSame('01712345678@customer.local', $v->json('session.user.email'));
        $h = ['Authorization' => 'Bearer ' . $tok];
        $this->postJson('/api/functions/customer-auth', ['action' => 'set-password', 'password' => '123456'], $h)->assertOk();
        $this->postJson('/api/auth/login', ['email' => '01712345678@customer.local', 'password' => '123456'])->assertOk();
        $this->postJson('/api/functions/customer-auth', ['action' => 'change-password', 'current_password' => 'wrong1', 'new_password' => '654321'], $h)->assertStatus(400);
        $this->postJson('/api/functions/customer-auth', ['action' => 'change-password', 'current_password' => '123456', 'new_password' => '654321'], $h)->assertOk();
        DB::table('customers')->insert(['id' => Str::uuid(), 'name' => 'Rafi', 'phone' => '01712345678']);
        $p = $this->postJson('/api/functions/customer-auth', ['action' => 'get-profile'], $h)->assertOk();
        $this->assertSame('Rafi', $p->json('profile.name'));
        $this->postJson('/api/functions/customer-auth', ['action' => 'update-profile', 'city' => 'Dhaka'], $h)->assertOk();
        $this->assertSame('Dhaka', DB::table('customers')->value('city'));
        $this->postJson('/api/functions/customer-auth', ['action' => 'get-profile'])->assertStatus(401);
        // OTP rate limit: 3 per 10 minutes
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01712345678']);
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01712345678']);
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '01712345678'])->assertStatus(429);
        $this->postJson('/api/functions/customer-auth', ['action' => 'send-otp', 'phone' => '123'])->assertStatus(400);
    }

    public function test_staff_only_functions(): void
    {
        $this->postJson('/api/functions/send-sms', ['phone' => '017', 'message' => 'Hi'])->assertStatus(401);
        $this->postJson('/api/functions/email-service', ['action' => 'get_settings'])->assertStatus(401);
        $this->postJson('/api/functions/nope', [])->assertStatus(404);
    }
}
