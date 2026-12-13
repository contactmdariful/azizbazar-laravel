<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResellerFunctionsTest extends TestCase
{
    use RefreshDatabase;

    private function login(string $email, string $pw): array
    {
        return ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => $pw])->json('data.session.access_token')];
    }

    private function admin(string $role = 'super_admin'): array
    {
        $u = User::create(['email' => "$role@example.com", 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => $role]);
        return $this->login("$role@example.com", 'adminpass');
    }

    public function test_team_management(): void
    {
        $h = $this->admin();
        $r = $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 'm@example.com', 'password' => 'mpass12', 'role' => 'manager', 'display_name' => 'Mina'], $h)->assertOk();
        $uid = $r->json('user_id');
        $this->assertSame('Mina', DB::table('team_profiles')->where('user_id', $uid)->value('display_name'));
        $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 'm@example.com', 'password' => 'mpass12', 'role' => 'manager'], $h)->assertStatus(400);
        $this->postJson('/api/functions/manage-team', ['action' => 'reset_password', 'user_id' => $uid, 'new_password' => 'newpass1'], $h)->assertOk();
        $this->postJson('/api/auth/login', ['email' => 'm@example.com', 'password' => 'newpass1'])->assertOk();
        $this->assertSame(['m@example.com'], array_values($this->postJson('/api/functions/manage-team', ['action' => 'get_emails', 'user_ids' => [$uid]], $h)->json('emails')));
        // a manager cannot manage the team
        $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 'x@example.com', 'password' => 'xxxxxx', 'role' => 'support'], $this->login('m@example.com', 'newpass1'))->assertStatus(403);
        $this->postJson('/api/functions/manage-team', ['action' => 'remove', 'user_id' => $uid], $h)->assertOk();
        $this->assertSame(0, DB::table('user_roles')->where('user_id', $uid)->count());
    }

    public function test_reseller_email_change_otp_is_gated_on_smtp_not_the_old_resend_key(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'emailchange@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01799999999', 'business_name' => 'RS Shop'])->assertOk();
        $rh = $this->login('emailchange@example.com', 'rpass12');

        // no email_settings row at all yet: the OTP request must be refused, not silently pass
        $this->postJson('/api/functions/manage-resellers', ['action' => 'email_otp_request', 'new_email' => 'new@example.com'], $rh)
            ->assertStatus(503)->assertJsonFragment(['error' => 'Email service is not set up yet. Please contact support.']);

        // configuring SMTP (the replacement for the old Resend API key) must open the gate
        DB::table('email_settings')->insert(['id' => (string) Str::uuid(), 'provider' => 'smtp', 'enabled' => 1, 'from_email' => 'noreply@azizbazar.com', 'from_name' => 'Aziz Bazar', 'smtp_host' => '127.0.0.1', 'smtp_port' => 1, 'smtp_encryption' => 'none']);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'email_otp_request', 'new_email' => 'new@example.com'], $rh)
            ->assertStatus(502); // SMTP configured but unreachable in tests, so it fails at send time -- not at the "is it configured" gate
    }

    public function test_deactivating_a_staff_member_actually_revokes_their_access(): void
    {
        $ah = $this->admin();
        $r = $this->postJson('/api/functions/manage-team', ['action' => 'invite', 'email' => 's@example.com', 'password' => 'spass123', 'role' => 'support'], $ah)->assertOk();
        $uid = $r->json('user_id');
        $sh = $this->login('s@example.com', 'spass123');

        // while active, the support account can use its own session normally
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh)->assertOk();

        // flipping the "Status" switch off must end their access immediately -- not just change a display flag
        $this->postJson('/api/functions/manage-team', ['action' => 'update', 'user_id' => $uid, 'is_active' => false], $ah)->assertOk();
        $this->assertSame(0, DB::table('team_profiles')->where('user_id', $uid)->value('is_active'));
        $this->assertSame(1, DB::table('user_roles')->where('user_id', $uid)->where('role', 'support')->count()); // role is untouched
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh)->assertStatus(401); // old session token was revoked
        // logging back in (login itself is role-agnostic, shared with customers/resellers) still works,
        // but every staff-only action is blocked downstream because the account is now inactive
        $sh2 = $this->login('s@example.com', 'spass123');
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh2)->assertStatus(403);

        // re-activating restores access
        $this->postJson('/api/functions/manage-team', ['action' => 'update', 'user_id' => $uid, 'is_active' => true], $ah)->assertOk();
        $this->postJson('/api/functions/my-profile', ['action' => 'get'], $sh2)->assertOk();
    }

    public function test_reseller_register_approve_order_and_wallet(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'r@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01712345678', 'business_name' => 'RS Shop'])->assertOk();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'r@example.com', 'password' => 'rpass12', 'full_name' => 'Rafi', 'phone' => '01712345678', 'business_name' => 'RS Shop'])->assertStatus(400);
        $rid = DB::table('resellers')->value('id');
        $rh = $this->login('r@example.com', 'rpass12');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'create_order'], $rh)->assertStatus(403); // pending
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'Rafi', 'phone' => '01712345678', 'business_name' => 'RS Shop', 'status' => 'approved'], $ah)->assertOk()->assertJsonPath('status_changed', true);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'status' => 'approved'], $rh)->assertStatus(403);

        $p = (string) Str::uuid(); $v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 200, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 10]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        $body = ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01811111111', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            'items' => [['product_id' => $p, 'variant_id' => $v, 'quantity' => 2]], 'sale_amount' => 500];
        $this->postJson('/api/functions/manage-resellers', ['sale_amount' => 100] + $body, $rh)->assertStatus(400); // below base+packaging (410)
        $o = $this->postJson('/api/functions/manage-resellers', $body, $rh)->assertOk();
        $this->assertEquals(90, $o->json('profit'));
        $order = DB::table('orders')->where('order_number', $o->json('order_number'))->first();
        $this->assertEquals(560, $order->total);
        $this->assertSame('pending', $order->reseller_profit_state);
        $this->assertEquals(90, DB::table('resellers')->where('id', $rid)->value('pending_balance'));
        $this->assertSame(8, (int) DB::table('product_variants')->where('id', $v)->value('stock'));
        $this->assertSame(1, DB::table('inventory_movements')->where('variant_id', $v)->count());
        $this->assertSame(1, DB::table('order_items')->where('order_id', $order->id)->count());
        // cannot delete a reseller with balance
        $this->postJson('/api/functions/manage-resellers', ['action' => 'delete', 'reseller_id' => $rid], $ah)->assertStatus(400);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'set_password', 'reseller_id' => $rid, 'password' => 'brandnew'], $ah)->assertOk();
        $this->postJson('/api/auth/login', ['email' => 'r@example.com', 'password' => 'brandnew'])->assertOk();
    }

    public function test_phone_otp_flow_for_reseller(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'p@example.com', 'password' => 'ppass12', 'full_name' => 'P', 'phone' => '01712345678', 'business_name' => 'B'])->assertOk();
        $h = $this->login('p@example.com', 'ppass12');
        $uid = DB::table('users')->where('email', 'p@example.com')->value('id');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_request'], $h)->assertOk()->assertJsonPath('success', true);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_request'], $h)->assertJsonPath('success', false);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_verify', 'code' => '000000'], $h)->assertJsonPath('success', false);
        DB::table('reseller_phone_otps')->where('user_id', $uid)->update(['code_hash' => hash('sha256', "$uid:01712345678:123456")]);
        $this->postJson('/api/functions/manage-resellers', ['action' => 'phone_otp_verify', 'code' => '123456'], $h)->assertJsonPath('success', true);
        $this->assertNotNull(DB::table('resellers')->where('user_id', $uid)->value('phone_verified_at'));
    }
}
