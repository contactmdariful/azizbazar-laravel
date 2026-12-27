<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResellerAppTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private string $rid;

    protected function setUp(): void
    {
        parent::setUp();
        $this->user = User::create(['email' => 'rs@example.com', 'password' => 'rs-pass-12']);
        $this->rid = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->rid, 'user_id' => $this->user->id, 'full_name' => 'Rafi', 'phone' => '01822222222', 'email' => 'rs@example.com',
            'business_name' => 'Rafi Mart', 'status' => 'approved', 'wallet_balance' => 0, 'pending_balance' => 0, 'total_withdrawn' => 0, 'prepaid_balance' => 0]);
    }

    private function send(string $url, array $body, ?string $token = null)
    {
        $this->app['auth']->forgetGuards();
        return $this->postJson('/api' . $url, $body, $token ? ['Authorization' => 'Bearer ' . $token] : []);
    }

    private function login(array $extra = []): array
    {
        return $this->send('/app/login', ['email' => 'rs@example.com', 'password' => 'rs-pass-12', 'device_name' => 'Redmi 12'] + $extra)->assertOk()->json('data');
    }

    private function loginWithPin(): array
    {
        $d = $this->login();
        $this->send('/app/pin', ['pin' => '2580'], $d['session']['access_token'])->assertOk();
        return $d;
    }

    public function test_only_approved_resellers_can_sign_in_and_there_is_no_signup(): void
    {
        User::create(['email' => 'buyer@example.com', 'password' => 'buyer-pass-1']);
        $this->send('/app/login', ['email' => 'buyer@example.com', 'password' => 'buyer-pass-1'])->assertStatus(403)->assertJsonPath('error.code', 'not_reseller');
        $this->send('/app/login', ['email' => 'rs@example.com', 'password' => 'wrong'])->assertStatus(400)->assertJsonPath('error.code', 'invalid_credentials');
        DB::table('resellers')->where('id', $this->rid)->update(['status' => 'pending']);
        $this->send('/app/login', ['email' => 'rs@example.com', 'password' => 'rs-pass-12'])->assertStatus(403)->assertJsonPath('error.code', 'not_approved');
        $this->assertSame(0, DB::table('reseller_app_devices')->count());
        $this->send('/app/register', ['email' => 'new@example.com'])->assertNotFound();
    }

    public function test_pin_unlock_keeps_the_phone_signed_in_and_the_session_works_on_the_normal_api(): void
    {
        $d = $this->loginWithPin();
        $this->assertStringNotContainsString($d['device_key'], json_encode(DB::table('reseller_app_devices')->get()));
        $this->travel(200)->days(); // closed the app for months: still the same phone
        $u = $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertOk()->json('data');
        $this->send('/rpc', ['fn' => 'reseller_home'], $u['session']['access_token'])->assertOk()->assertJsonPath('data.business_name', 'Rafi Mart');
        // Web "sign out everywhere" ends the session but the PIN still opens the phone.
        \App\Services\AuthService::revokeAll($this->user);
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertOk();
    }

    public function test_weak_pin_and_changing_the_pin(): void
    {
        $d = $this->login();
        $t = $d['session']['access_token'];
        $this->send('/app/pin', ['pin' => '1111'], $t)->assertStatus(422);
        $this->send('/app/pin', ['pin' => '12'], $t)->assertStatus(422);
        $this->send('/app/pin', ['pin' => '2580'], $t)->assertOk();
        $this->send('/app/pin', ['pin' => '9137'], $t)->assertStatus(400)->assertJsonPath('error.code', 'wrong_pin');
        $this->send('/app/pin', ['pin' => '9137', 'current_pin' => '2580'], $t)->assertOk();
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '9137'])->assertOk();
        // A normal web session cannot set a PIN.
        $web = $this->send('/auth/login', ['email' => 'rs@example.com', 'password' => 'rs-pass-12'])->json('data.session.access_token');
        $this->send('/app/pin', ['pin' => '9137'], $web)->assertStatus(401);
    }

    public function test_five_wrong_pins_sign_the_phone_out(): void
    {
        $d = $this->loginWithPin();
        for ($i = 4; $i >= 1; $i--) {
            $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '0000'])->assertStatus(400)->assertJsonPath('error.attempts_left', $i);
        }
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '0000'])->assertStatus(401)->assertJsonPath('error.code', 'device_revoked');
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertStatus(401);
        $this->send('/rpc', ['fn' => 'reseller_home'], $d['session']['access_token'])->assertJsonMissingPath('data.business_name');
    }

    public function test_password_change_suspension_and_wrong_key(): void
    {
        $d = $this->loginWithPin();
        $this->send('/app/unlock', ['device_key' => $d['device_id'] . '.guess', 'pin' => '2580'])->assertStatus(401);
        DB::table('resellers')->where('id', $this->rid)->update(['status' => 'suspended']);
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertStatus(403);
        DB::table('resellers')->where('id', $this->rid)->update(['status' => 'approved']);
        \App\Services\AuthService::setPassword($this->user, 'changed-pass-1');
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertStatus(401)->assertJsonPath('error.code', 'device_revoked');
    }

    public function test_in_app_password_change_keeps_this_phone_only(): void
    {
        $a = $this->loginWithPin();
        $b = $this->loginWithPin();
        $this->send('/app/password', ['current_password' => 'nope', 'password' => 'brand-new-1'], $b['session']['access_token'])->assertStatus(400);
        $this->send('/app/password', ['current_password' => 'rs-pass-12', 'password' => 'brand-new-1'], $b['session']['access_token'])->assertOk();
        $this->send('/app/unlock', ['device_key' => $b['device_key'], 'pin' => '2580'])->assertOk();
        $this->send('/app/unlock', ['device_key' => $a['device_key'], 'pin' => '2580'])->assertStatus(401);
    }

    public function test_reset_code_by_email(): void
    {
        $d = $this->loginWithPin();
        $this->send('/app/password/code', ['email' => 'nobody@example.com'])->assertOk();
        $this->assertSame(0, DB::table('reseller_app_reset_codes')->count());
        $this->send('/app/password/code', ['email' => 'rs@example.com'])->assertOk();
        DB::table('reseller_app_reset_codes')->update(['code_hash' => hash('sha256', '123456')]);
        $this->send('/app/password/reset', ['email' => 'rs@example.com', 'code' => '000000', 'password' => 'fresh-pass-1'])->assertStatus(400);
        $this->send('/app/password/reset', ['email' => 'rs@example.com', 'code' => '123456', 'password' => 'fresh-pass-1'])->assertOk();
        $this->send('/app/password/reset', ['email' => 'rs@example.com', 'code' => '123456', 'password' => 'other-pass-1'])->assertStatus(400);
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertStatus(401);
        $this->send('/app/login', ['email' => 'rs@example.com', 'password' => 'fresh-pass-1'])->assertOk();
    }

    public function test_owner_and_staff_manage_phones_from_the_web(): void
    {
        $d = $this->loginWithPin();
        $web = $this->send('/auth/login', ['email' => 'rs@example.com', 'password' => 'rs-pass-12'])->json('data.session.access_token');
        $list = $this->send('/functions/reseller-app', ['action' => 'devices'], $web)->assertOk()->json('devices');
        $this->assertSame('Redmi 12', $list[0]['name']);
        $this->assertTrue($list[0]['has_pin']);
        $this->assertStringNotContainsString('hash', json_encode($list));

        $this->send('/functions/reseller-app', ['action' => 'reset_pin', 'device_id' => $d['device_id']], $web)->assertOk()->assertJsonPath('devices.0.has_pin', false);
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertStatus(401)->assertJsonPath('error.code', 'pin_reset');

        // Another reseller cannot touch it, and cannot pass someone else's id.
        $o = User::create(['email' => 'other@example.com', 'password' => 'other-pass-1']);
        DB::table('resellers')->insert(['id' => (string) Str::uuid(), 'user_id' => $o->id, 'full_name' => 'O', 'phone' => '01833333333', 'email' => 'other@example.com',
            'business_name' => 'O Shop', 'status' => 'approved']);
        $ot = $this->send('/auth/login', ['email' => 'other@example.com', 'password' => 'other-pass-1'])->json('data.session.access_token');
        $this->send('/functions/reseller-app', ['action' => 'remove', 'device_id' => $d['device_id']], $ot)->assertStatus(404);
        $this->send('/functions/reseller-app', ['action' => 'devices', 'reseller_id' => $this->rid], $ot)->assertStatus(403);

        $boss = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $boss->id, 'role' => 'super_admin']);
        $at = $this->send('/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        $this->send('/functions/reseller-app', ['action' => 'remove', 'reseller_id' => $this->rid, 'device_id' => $d['device_id']], $at)->assertOk()->assertJsonPath('devices', []);
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertStatus(401)->assertJsonPath('error.code', 'device_revoked');
    }

    public function test_logout_removes_the_phone(): void
    {
        $d = $this->loginWithPin();
        $this->send('/app/logout', ['device_key' => $d['device_key']])->assertOk();
        $this->send('/app/unlock', ['device_key' => $d['device_key'], 'pin' => '2580'])->assertStatus(401);
        $this->assertSame(0, DB::table('personal_access_tokens')->where('name', 'like', 'app:%')->count());
    }
}
