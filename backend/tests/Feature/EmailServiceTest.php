<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class EmailServiceTest extends TestCase
{
    use RefreshDatabase;

    private function staff(string $role): array
    {
        $u = User::create(['email' => $role . '@example.com', 'password' => 'pass1234']);
        DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => $u->id, 'role' => $role]);
        $token = $this->postJson('/api/auth/login', ['email' => $u->email, 'password' => 'pass1234'])->json('data.session.access_token');
        return [$u, ['Authorization' => 'Bearer ' . $token]];
    }

    public function test_non_staff_and_non_admin_are_rejected(): void
    {
        $this->postJson('/api/functions/email-service', ['action' => 'get_settings'])->assertStatus(401);

        [, $supportH] = $this->staff('support');
        $this->postJson('/api/functions/email-service', ['action' => 'save_settings', 'settings' => ['smtp_host' => 'mail.example.com']], $supportH)
            ->assertStatus(403);
    }

    public function test_admin_can_save_smtp_settings_and_password_is_never_echoed_back(): void
    {
        [, $adminH] = $this->staff('admin');

        $this->postJson('/api/functions/email-service', ['action' => 'save_settings', 'settings' => [
            'enabled' => true, 'from_name' => 'Aziz Bazar', 'from_email' => 'noreply@azizbazar.com',
            'smtp_host' => 'mail.azizbazar.com', 'smtp_port' => 587, 'smtp_username' => 'noreply@azizbazar.com',
            'smtp_password' => 'secret-pass', 'smtp_encryption' => 'tls',
        ]], $adminH)->assertOk()->assertJson(['ok' => true]);

        $row = DB::table('email_settings')->first();
        $this->assertSame('smtp', $row->provider);
        $this->assertSame('mail.azizbazar.com', $row->smtp_host);
        $this->assertSame(587, $row->smtp_port);
        $this->assertSame('secret-pass', $row->smtp_password);

        $r = $this->postJson('/api/functions/email-service', ['action' => 'get_settings'], $adminH)->assertOk()->json('settings');
        $this->assertTrue($r['has_password']);
        $this->assertArrayNotHasKey('smtp_password', $r);
        $this->assertSame('mail.azizbazar.com', $r['smtp_host']);
    }

    public function test_save_settings_rejects_bad_port_and_bad_encryption(): void
    {
        [, $adminH] = $this->staff('super_admin');

        $this->postJson('/api/functions/email-service', ['action' => 'save_settings', 'settings' => ['smtp_port' => 99999]], $adminH)
            ->assertStatus(400);
        $this->postJson('/api/functions/email-service', ['action' => 'save_settings', 'settings' => ['smtp_encryption' => 'rot13']], $adminH)
            ->assertStatus(400);
    }

    public function test_send_test_fails_cleanly_when_smtp_not_configured(): void
    {
        [, $adminH] = $this->staff('admin');
        $this->postJson('/api/functions/email-service', ['action' => 'send_test', 'to' => 'someone@example.com'], $adminH)
            ->assertStatus(400)->assertJsonFragment(['error' => 'Email (SMTP) is not configured or disabled']);
    }

    public function test_send_test_logs_a_failure_when_smtp_connection_is_refused(): void
    {
        [, $adminH] = $this->staff('admin');
        $this->postJson('/api/functions/email-service', ['action' => 'save_settings', 'settings' => [
            'enabled' => true, 'from_email' => 'noreply@azizbazar.com', 'smtp_host' => '127.0.0.1', 'smtp_port' => 1, 'smtp_encryption' => 'none',
        ]], $adminH)->assertOk();

        $this->postJson('/api/functions/email-service', ['action' => 'send_test', 'to' => 'someone@example.com'], $adminH)
            ->assertStatus(400);

        $log = DB::table('email_logs')->where('to_email', 'someone@example.com')->first();
        $this->assertSame('failed', $log->status);
        $this->assertNotEmpty($log->error);
    }
}
