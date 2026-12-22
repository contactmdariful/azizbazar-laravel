<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class PushNotificationsTest extends TestCase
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
        return ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => "$role@example.com", 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    private function sub(string $endpoint): array
    {
        return ['endpoint' => $endpoint, 'keys' => ['p256dh' => 'p256dh-key', 'auth' => 'auth-secret']];
    }

    public function test_vapid_public_key_is_generated_once_and_persisted(): void
    {
        $r1 = $this->postJson('/api/functions/push-notifications', ['action' => 'vapid_public_key'])->assertOk();
        $key = $r1->json('public_key');
        $this->assertNotEmpty($key);
        $r2 = $this->postJson('/api/functions/push-notifications', ['action' => 'vapid_public_key'])->assertOk();
        $this->assertSame($key, $r2->json('public_key')); // same key returned on a second call, not regenerated
        $this->assertSame(1, DB::table('site_settings')->where('key', 'vapid_keys')->count());
    }

    public function test_anonymous_customer_subscribe_and_unsubscribe(): void
    {
        $this->postJson('/api/functions/push-notifications', ['action' => 'subscribe', 'subscription' => $this->sub('https://fcm.googleapis.com/send/CUST1')])->assertOk()->assertJsonPath('success', true);
        $row = DB::table('push_subscriptions')->where('endpoint_hash', hash('sha256', 'https://fcm.googleapis.com/send/CUST1'))->first();
        $this->assertNotNull($row);
        $this->assertSame('customer', $row->audience);
        $this->assertNull($row->subscriber_id);

        $this->postJson('/api/functions/push-notifications', ['action' => 'unsubscribe', 'endpoint' => 'https://fcm.googleapis.com/send/CUST1'])->assertOk();
        $this->assertSame(0, DB::table('push_subscriptions')->count());
    }

    public function test_reseller_subscribe_is_tagged_with_reseller_audience_and_id(): void
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => 'push-reseller@example.com', 'password' => 'rpass12', 'full_name' => 'R', 'phone' => '01712340001', 'business_name' => 'B'])->assertOk();
        $rid = DB::table('resellers')->value('id');
        $ah = $this->admin();
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'R', 'phone' => '01712340001', 'business_name' => 'B', 'status' => 'approved'], $ah)->assertOk();
        $rh = $this->login('push-reseller@example.com', 'rpass12');

        $this->postJson('/api/functions/push-notifications', ['action' => 'subscribe', 'subscription' => $this->sub('https://fcm.googleapis.com/send/RES1')], $rh)->assertOk();
        $row = DB::table('push_subscriptions')->where('endpoint_hash', hash('sha256', 'https://fcm.googleapis.com/send/RES1'))->first();
        $this->assertSame('reseller', $row->audience);
        $this->assertSame($rid, $row->subscriber_id);
    }

    public function test_staff_subscribe_is_tagged_with_staff_audience(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/push-notifications', ['action' => 'subscribe', 'subscription' => $this->sub('https://fcm.googleapis.com/send/STAFF1')], $ah)->assertOk();
        $row = DB::table('push_subscriptions')->where('endpoint_hash', hash('sha256', 'https://fcm.googleapis.com/send/STAFF1'))->first();
        $this->assertSame('staff', $row->audience);
        $this->assertNotNull($row->subscriber_id);
    }

    public function test_broadcast_requires_marketing_permission_and_logs_history_with_no_subscribers(): void
    {
        // Anonymous and an unprivileged staff role (no role_permissions seeded) cannot broadcast.
        $this->postJson('/api/functions/push-notifications', ['action' => 'broadcast', 'title' => 'T', 'body' => 'B', 'audience' => 'all'])->assertStatus(403);
        $supportH = $this->admin('support');
        $this->postJson('/api/functions/push-notifications', ['action' => 'broadcast', 'title' => 'T', 'body' => 'B', 'audience' => 'all'], $supportH)->assertStatus(403);
        // Any staff member (not just marketing-permitted ones) may read broadcast history.
        $this->postJson('/api/functions/push-notifications', ['action' => 'history'], $supportH)->assertOk();

        // super_admin always has every permission, including with zero subscribers to send to.
        $ah = $this->admin();
        $r = $this->postJson('/api/functions/push-notifications', ['action' => 'broadcast', 'title' => 'নতুন অফার!', 'body' => 'আজই কিনুন', 'url' => '/shop', 'audience' => 'customer'], $ah)->assertOk();
        $this->assertSame(['success' => true, 'sent' => 0, 'failed' => 0, 'total' => 0], $r->json());
        $this->assertSame(1, DB::table('push_broadcasts')->count());
        $b = DB::table('push_broadcasts')->first();
        $this->assertSame('নতুন অফার!', $b->title);
        $this->assertSame('customer', $b->audience);

        $hist = $this->postJson('/api/functions/push-notifications', ['action' => 'history'], $ah)->assertOk();
        $this->assertCount(1, $hist->json('broadcasts'));
    }

    public function test_broadcast_validates_input(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/push-notifications', ['action' => 'broadcast', 'title' => '', 'body' => 'B'], $ah)->assertStatus(400);
        $this->postJson('/api/functions/push-notifications', ['action' => 'broadcast', 'title' => 'T', 'body' => ''], $ah)->assertStatus(400);
        $this->postJson('/api/functions/push-notifications', ['action' => 'broadcast', 'title' => 'T', 'body' => 'B', 'audience' => 'everyone'], $ah)->assertStatus(400);
    }
}
