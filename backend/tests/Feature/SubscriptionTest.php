<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class SubscriptionTest extends TestCase
{
    use RefreshDatabase;

    private ?array $cachedAdmin = null;

    /** Memoized per test — repeated calls return the same admin instead of colliding on a duplicate email. */
    private function admin(): array
    {
        if ($this->cachedAdmin) { return $this->cachedAdmin; }
        $email = 'subadmin-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        return $this->cachedAdmin = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    private function approvedReseller(string $email, string $phone): array
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => $email, 'password' => 'rpass12', 'full_name' => 'R', 'phone' => $phone, 'business_name' => 'B'])->assertOk();
        $rid = DB::table('resellers')->where('email', $email)->value('id');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'R', 'phone' => $phone, 'business_name' => 'B', 'status' => 'approved'], $this->admin())->assertOk();
        $rh = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'rpass12'])->json('data.session.access_token')];
        return [$rid, $rh];
    }

    public function test_plans_are_seeded_and_publicly_listable(): void
    {
        $r = $this->getJson('/api/functions/manage-subscriptions/plans')->assertOk();
        $slugs = collect($r->json('plans'))->pluck('slug')->all();
        $this->assertContains('free', $slugs);
        $this->assertContains('premium_monthly', $slugs);
        $this->assertContains('premium_yearly', $slugs);
    }

    public function test_reseller_without_subscription_defaults_to_free_plan_in_my_subscription(): void
    {
        [, $rh] = $this->approvedReseller('sub1@example.com', '01711111101');
        $r = $this->postJson('/api/functions/manage-subscriptions', ['action' => 'my_subscription'], $rh)->assertOk();
        $this->assertNull($r->json('subscription'));
        $this->assertSame('free', $r->json('plan.slug'));
    }

    public function test_reseller_can_activate_free_plan_without_payment(): void
    {
        [, $rh] = $this->approvedReseller('sub2@example.com', '01711111102');
        $r = $this->postJson('/api/functions/manage-subscriptions', ['action' => 'subscribe_free'], $rh)->assertOk();
        $this->assertTrue($r->json('success'));
        $my = $this->postJson('/api/functions/manage-subscriptions', ['action' => 'my_subscription'], $rh)->assertOk();
        $this->assertSame('active', $my->json('subscription.status'));
        $this->assertSame('free', $my->json('plan.slug'));
    }

    public function test_only_staff_can_manage_plans(): void
    {
        [, $rh] = $this->approvedReseller('sub3@example.com', '01711111103');
        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'plan_create', 'slug' => 'x', 'name' => 'X'], $rh)->assertStatus(401);

        $admin = $this->admin();
        $r = $this->postJson('/api/functions/manage-subscriptions', ['action' => 'plan_create', 'slug' => 'premium_quarterly', 'name' => 'Premium (Quarterly)', 'price' => 1299, 'billing_period_days' => 90, 'is_premium' => true], $admin)->assertOk();
        $this->assertTrue($r->json('success'));
        $planId = $r->json('plan_id');

        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'plan_update', 'plan_id' => $planId, 'price' => 1199], $admin)->assertOk();
        $this->assertEquals(1199, DB::table('reseller_subscription_plans')->where('id', $planId)->value('price'));

        // Deleting a plan with no subscription history is allowed.
        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'plan_delete', 'plan_id' => $planId], $admin)->assertOk();
        $this->assertFalse(DB::table('reseller_subscription_plans')->where('id', $planId)->exists());
    }

    public function test_plan_with_subscription_history_cannot_be_deleted(): void
    {
        [$rid] = $this->approvedReseller('sub4@example.com', '01711111104');
        $freeId = DB::table('reseller_subscription_plans')->where('slug', 'free')->value('id');
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $rid, 'plan_id' => $freeId, 'status' => 'active', 'started_at' => now(), 'created_at' => now(), 'updated_at' => now()]);

        $admin = $this->admin();
        $r = $this->postJson('/api/functions/manage-subscriptions', ['action' => 'plan_delete', 'plan_id' => $freeId], $admin);
        $r->assertStatus(400);
        $this->assertTrue(DB::table('reseller_subscription_plans')->where('id', $freeId)->exists());
    }

    public function test_subscribing_to_premium_creates_checkout_and_verify_activates_it_once(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'payment_gateway', 'value' => json_encode(['is_enabled' => true, 'uddoktapay_api_key' => 'k', 'uddoktapay_api_url' => 'https://pay.test/api'])]);
        [$rid, $rh] = $this->approvedReseller('sub5@example.com', '01711111105');
        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');

        Http::fake(['pay.test/*' => Http::sequence()
            ->push(['status' => true, 'payment_url' => 'https://pay.test/checkout/INVSUB1', 'invoice_id' => 'INVSUB1']) // subscription_checkout_create -> checkout-v2
            ->push(['status' => 'COMPLETED']) // verify #1
            ->push(['status' => 'COMPLETED']), // verify #2 (idempotency check)
        ]);

        $r = $this->postJson('/api/functions/uddoktapay', ['action' => 'subscription_checkout_create', 'plan_id' => $planId], $rh)->assertOk();
        $this->assertSame('https://pay.test/checkout/INVSUB1', $r->json('payment_url'));
        $this->assertSame('pending', DB::table('reseller_subscriptions')->where('reseller_id', $rid)->value('status'));

        $v1 = $this->postJson('/api/functions/uddoktapay', ['action' => 'verify', 'invoice_id' => 'INVSUB1'])->assertOk();
        $this->assertTrue($v1->json('success'));
        $this->assertSame('subscription', $v1->json('type'));
        $sub = DB::table('reseller_subscriptions')->where('reseller_id', $rid)->first();
        $this->assertSame('active', $sub->status);
        $this->assertNotNull($sub->current_period_end);
        $firstPeriodEnd = $sub->current_period_end;

        // Idempotent: calling verify again must not extend the period a second time off one invoice.
        $this->postJson('/api/functions/uddoktapay', ['action' => 'verify', 'invoice_id' => 'INVSUB1'])->assertOk();
        $this->assertSame($firstPeriodEnd, DB::table('reseller_subscriptions')->where('reseller_id', $rid)->value('current_period_end'));

        $my = $this->postJson('/api/functions/manage-subscriptions', ['action' => 'my_subscription'], $rh)->assertOk();
        $this->assertSame('premium_monthly', $my->json('plan.slug'));
    }

    public function test_cannot_checkout_a_second_time_while_already_active_for_the_same_plan(): void
    {
        [$rid, $rh] = $this->approvedReseller('sub6@example.com', '01711111106');
        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $rid, 'plan_id' => $planId, 'status' => 'active', 'started_at' => now(), 'current_period_end' => now()->addDays(20), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'payment_gateway', 'value' => json_encode(['is_enabled' => true, 'uddoktapay_api_key' => 'k', 'uddoktapay_api_url' => 'https://pay.test/api'])]);

        $this->postJson('/api/functions/uddoktapay', ['action' => 'subscription_checkout_create', 'plan_id' => $planId], $rh)->assertStatus(400);
    }

    public function test_cancel_and_resume_auto_renew(): void
    {
        [$rid, $rh] = $this->approvedReseller('sub7@example.com', '01711111107');
        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $rid, 'plan_id' => $planId, 'status' => 'active', 'auto_renew' => true, 'started_at' => now(), 'current_period_end' => now()->addDays(20), 'created_at' => now(), 'updated_at' => now()]);

        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'cancel_auto_renew'], $rh)->assertOk();
        $this->assertEquals(0, DB::table('reseller_subscriptions')->where('reseller_id', $rid)->value('auto_renew'));

        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'resume_auto_renew'], $rh)->assertOk();
        $this->assertEquals(1, DB::table('reseller_subscriptions')->where('reseller_id', $rid)->value('auto_renew'));
    }

    public function test_renewal_check_command_reminds_before_expiry_and_expires_lapsed_subscriptions(): void
    {
        [$rid1] = $this->approvedReseller('sub8@example.com', '01711111108');
        [$rid2] = $this->approvedReseller('sub9@example.com', '01711111109');
        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');

        // Expiring in 2 days, auto_renew on, not yet notified -> should be reminded (0 subscribers, so sent=0, but notified flag still set).
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $rid1, 'plan_id' => $planId, 'status' => 'active', 'auto_renew' => true, 'started_at' => now()->subDays(28), 'current_period_end' => now()->addDays(2), 'created_at' => now(), 'updated_at' => now()]);
        // Already lapsed -> should flip to expired.
        $lapsedId = (string) Str::uuid();
        DB::table('reseller_subscriptions')->insert(['id' => $lapsedId, 'reseller_id' => $rid2, 'plan_id' => $planId, 'status' => 'active', 'auto_renew' => false, 'started_at' => now()->subDays(40), 'current_period_end' => now()->subDay(), 'created_at' => now(), 'updated_at' => now()]);

        $this->artisan('subscription:renewal-check')->assertExitCode(0);

        $r1 = DB::table('reseller_subscriptions')->where('reseller_id', $rid1)->first();
        $this->assertNotNull($r1->renewal_notified_at);
        $this->assertSame('active', $r1->status); // not expired yet, only reminded

        $this->assertSame('expired', DB::table('reseller_subscriptions')->where('id', $lapsedId)->value('status'));
    }
}
