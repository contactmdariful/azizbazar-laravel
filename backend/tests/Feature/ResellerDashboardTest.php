<?php

namespace Tests\Feature;

use App\Domain\Hooks;
use App\Functions\ManageSubscriptions;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResellerDashboardTest extends TestCase
{
    use RefreshDatabase;

    private string $admin;
    private string $rs;
    private string $rid;

    protected function setUp(): void
    {
        parent::setUp();
        $u = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $this->admin = $this->token('boss@example.com', 'boss-pass-1');
        $ru = User::create(['email' => 'rs@example.com', 'password' => 'rs-pass-12']);
        $this->rid = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->rid, 'user_id' => $ru->id, 'full_name' => 'Rafi', 'phone' => '01822222222', 'email' => 'rs@example.com',
            'business_name' => 'Rafi Mart', 'status' => 'approved', 'wallet_balance' => 0, 'pending_balance' => 0, 'total_withdrawn' => 0]);
        $this->rs = $this->token('rs@example.com', 'rs-pass-12');
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10, 'min_withdraw_amount' => 500]);
    }

    private function token(string $email, string $pw): string
    {
        return $this->postJson('/api/auth/login', ['email' => $email, 'password' => $pw])->json('data.session.access_token');
    }

    private function rpc(string $fn, array $args = [], ?string $token = null)
    {
        $this->app['auth']->forgetGuards();
        return $this->postJson('/api/rpc', ['fn' => $fn, 'args' => $args], ['Authorization' => 'Bearer ' . ($token ?? $this->rs)]);
    }

    private function r(): object
    {
        return DB::table('resellers')->where('id', $this->rid)->first();
    }

    private function order(): \Illuminate\Testing\TestResponse
    {
        $p = DB::table('products')->value('id');
        if (! $p) {
            $p = (string) Str::uuid();
            DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 200, 'is_active' => 1]);
        }
        $this->app['auth']->forgetGuards();
        return $this->postJson('/api/functions/manage-resellers', ['action' => 'create_order', 'customer_name' => 'Cust', 'customer_phone' => '01811111111', 'customer_address' => 'Dhaka',
            'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $p, 'quantity' => 1]], 'sale_amount' => 300], ['Authorization' => 'Bearer ' . $this->rs]);
    }

    public function test_credit_covers_a_short_prepaid_is_repaid_from_new_money_and_overdue_credit_pauses_orders(): void
    {
        DB::table('resellers')->where('id', $this->rid)->update(['prepaid_balance' => 30]);
        $this->order()->assertStatus(400); // no credit yet: 70 needed
        $this->rpc('admin_reseller_set_credit', ['_id' => $this->rid, '_limit' => 100], $this->rs)->assertStatus(403);
        $this->rpc('admin_reseller_set_credit', ['_id' => $this->rid, '_limit' => 100], $this->admin)->assertOk();

        $this->order()->assertOk();
        $r = $this->r();
        $this->assertEquals(0, $r->prepaid_balance);
        $this->assertEquals(40, $r->credit_used);
        $this->assertNotNull($r->credit_due_at);
        $this->assertSame(1, DB::table('reseller_wallet_transactions')->where('reseller_id', $this->rid)->where('type', 'credit_use')->count());

        DB::transaction(fn () => Hooks::adjustReseller($this->rid, ['prepaid_balance' => 100], log: ['type' => 'prepaid_topup']));
        $r = $this->r();
        $this->assertEquals(0, $r->credit_used);
        $this->assertNull($r->credit_due_at);
        $this->assertEquals(60, $r->prepaid_balance);

        DB::table('resellers')->where('id', $this->rid)->update(['credit_used' => 20, 'credit_due_at' => now()->subDay()]);
        $this->order()->assertStatus(400)->assertJsonFragment(['error' => 'Your credit of ৳20.00 is overdue. Top up or move profit to prepaid to repay it, then place the order.']);

        $tx = $this->rpc('reseller_transactions', ['_type' => 'credit'])->assertOk()->json('data');
        $this->assertSame(['credit_repay', 'credit_use'], array_column($tx, 'type'));
    }

    public function test_move_profit_to_prepaid_repays_credit_first_and_summary_shows_balances(): void
    {
        DB::table('resellers')->where('id', $this->rid)->update(['wallet_balance' => 500, 'credit_limit' => 300, 'credit_used' => 50, 'credit_due_at' => now()->addDays(5)]);
        $this->rpc('reseller_move_to_prepaid', ['_amount' => 900])->assertStatus(400);
        $m = $this->rpc('reseller_move_to_prepaid', ['_amount' => 200])->assertOk()->json('data');
        $this->assertSame(300, $m['wallet']);
        $this->assertSame(150, $m['prepaid']);
        $this->assertSame(0, $m['credit_used']);
        $this->assertSame(300, $m['credit_available']);
        $this->assertSame(500, $m['min_withdraw']);
        $this->assertSame(70, $m['per_order']); // 60 delivery + 10 packaging, no orders yet
        $this->assertSame(2, $m['orders_covered']);
        $this->assertSame('30 minutes to 24 hours', $m['withdraw_processing']);

        $this->rpc('reseller_set_low_alert', ['_amount' => 300])->assertOk();
        $this->assertEquals(300, $this->r()->low_balance_alert);
        $types = array_column($this->rpc('reseller_transactions', ['_type' => 'transfer'])->json('data'), 'bucket');
        $this->assertEqualsCanonicalizing(['wallet', 'prepaid'], $types);
    }

    public function test_plan_paid_from_profit_carries_over_days_and_grace_keeps_premium(): void
    {
        $plan = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->first();
        $this->rpc('reseller_plan_pay_from_balance', ['_plan_id' => $plan->id])->assertStatus(400); // no profit
        DB::table('resellers')->where('id', $this->rid)->update(['wallet_balance' => 1000]);
        $a = $this->rpc('reseller_plan_pay_from_balance', ['_plan_id' => $plan->id])->assertOk()->json('data');
        $this->assertTrue(ManageSubscriptions::isPremiumActive($this->rid));
        $b = $this->rpc('reseller_plan_pay_from_balance', ['_plan_id' => $plan->id])->assertOk()->json('data');
        $this->assertSame($a['subscription_id'], $b['subscription_id']);
        $this->assertEqualsWithDelta(60, (strtotime($b['current_period_end']) - time()) / 86400, 0.1);
        $this->assertEquals(1000 - 2 * (float) $plan->price, $this->r()->wallet_balance);
        $this->assertCount(1, $this->rpc('reseller_plan_history')->json('data'));

        DB::table('reseller_subscriptions')->where('id', $a['subscription_id'])->update(['current_period_end' => now()->subDay()]);
        $this->assertTrue(ManageSubscriptions::isPremiumActive($this->rid)); // 3 grace days
        DB::table('reseller_subscriptions')->where('id', $a['subscription_id'])->update(['current_period_end' => now()->subDays(4)]);
        $this->assertFalse(ManageSubscriptions::isPremiumActive($this->rid));
        // An unpaid checkout must not hide the active row.
        DB::table('reseller_subscriptions')->where('id', $a['subscription_id'])->update(['current_period_end' => now()->addDays(10)]);
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $this->rid, 'plan_id' => $plan->id, 'status' => 'pending', 'created_at' => now()->addMinute(), 'updated_at' => now()]);
        $this->assertTrue(ManageSubscriptions::isPremiumActive($this->rid));
    }

    public function test_renewal_run_renews_from_profit_reminds_and_expires_after_grace(): void
    {
        $plan = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->first();
        DB::table('resellers')->where('id', $this->rid)->update(['wallet_balance' => 1000]);
        $s1 = (string) Str::uuid();
        DB::table('reseller_subscriptions')->insert(['id' => $s1, 'reseller_id' => $this->rid, 'plan_id' => $plan->id, 'price' => 499, 'status' => 'active', 'started_at' => now()->subDays(30),
            'current_period_end' => now()->addHours(12), 'auto_renew' => true, 'gateway' => 'uddoktapay', 'created_at' => now(), 'updated_at' => now()]);
        $this->artisan('subscription:renewal-check')->assertSuccessful();
        $this->assertEqualsWithDelta(30.5, (strtotime(DB::table('reseller_subscriptions')->where('id', $s1)->value('current_period_end')) - time()) / 86400, 0.1);
        $this->assertEquals(501, $this->r()->wallet_balance);

        DB::table('resellers')->where('id', $this->rid)->update(['wallet_balance' => 0]);
        DB::table('reseller_subscriptions')->where('id', $s1)->update(['current_period_end' => now()->addHours(12)]);
        $this->artisan('subscription:renewal-check')->assertSuccessful();
        $this->assertSame(1, (int) DB::table('reseller_subscriptions')->where('id', $s1)->value('renewal_stage'));

        DB::table('reseller_subscriptions')->where('id', $s1)->update(['current_period_end' => now()->subDays(4)]);
        $this->artisan('subscription:renewal-check')->assertSuccessful();
        $this->assertSame('expired', DB::table('reseller_subscriptions')->where('id', $s1)->value('status'));
    }

    public function test_rules_version_accept_and_admin_publish(): void
    {
        $info = $this->rpc('reseller_rules')->assertOk()->json('data');
        $this->assertSame(1, $info['version']);
        $this->assertNull($info['accepted_version']);
        $this->assertTrue($this->rpc('reseller_home')->assertOk()->json('data.rules_need_accept'));
        $this->rpc('reseller_rules_accept', ['_version' => 2])->assertStatus(400);
        $this->rpc('reseller_rules_accept', ['_version' => 1])->assertOk();
        $this->assertFalse($this->rpc('reseller_home')->json('data.rules_need_accept'));

        $this->rpc('admin_reseller_settings_save', ['_withdraw_processing_text' => 'within 12 hours'], $this->rs)->assertStatus(403);
        $s = $this->rpc('admin_reseller_settings_save', ['_withdraw_processing_text' => 'within 12 hours', '_plan_grace_days' => 5, '_rules_change_note' => 'Credit added', '_publish' => true], $this->admin)->assertOk()->json('data');
        $this->assertSame(2, $s['rules_version']);
        $this->assertSame(0, $s['accepted_count']);
        $this->assertTrue($this->rpc('reseller_home')->json('data.rules_need_accept'));
        $this->assertSame('within 12 hours', $this->rpc('reseller_money_summary')->json('data.withdraw_processing'));
        $this->assertSame(5, ManageSubscriptions::graceDays());
    }

    public function test_courier_status_and_default_courier(): void
    {
        $this->rpc('reseller_set_default_courier', ['_code' => 'steadfast'])->assertStatus(400);
        DB::table('reseller_couriers')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $this->rid, 'code' => 'steadfast', 'api_key' => 'k', 'api_secret' => 's', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->rpc('reseller_set_default_courier', ['_code' => 'steadfast'])->assertOk();
        $st = $this->rpc('reseller_courier_status')->assertOk()->json('data');
        $this->assertSame('steadfast', $st['default_courier_code']);
        $this->assertCount(1, $st['couriers']);
        $this->assertArrayNotHasKey('api_key', $st['couriers'][0]);
    }
    public function test_orders_page_lists_buckets_money_history_and_notes_both_ways(): void
    {
        DB::table('resellers')->where('id', $this->rid)->update(['prepaid_balance' => 500]);
        $this->order()->assertOk();
        $o = DB::table('orders')->where('reseller_id', $this->rid)->first();
        // An older delivered order from the same customer shows up as history.
        DB::table('orders')->insert(['id' => (string) Str::uuid(), 'order_number' => 'OLD-1', 'customer_name' => 'Cust', 'customer_phone' => '+8801811111111', 'customer_address' => 'Dhaka',
            'customer_id' => $o->customer_id, 'status' => 'delivered', 'subtotal' => 100, 'total' => 160, 'shipping_cost' => 60, 'created_at' => now()->subMonth()]);

        $res = $this->rpc('reseller_orders')->assertOk()->json('data');
        $this->assertSame(1, $res['counts']['all']);
        $this->assertSame(1, $res['counts']['pending_confirmation']);
        $row = $res['rows'][0];
        $this->assertSame($o->order_number, $row['order_number']);
        $this->assertSame(1, $row['history']['delivered']);
        $this->assertEquals(300, $row['money']['items']);
        $this->assertSame('Mug', $row['items'][0]['name']);
        $this->assertTrue($row['can_rider_note']);
        $this->assertSame([], $row['notes']);
        $this->assertSame(0, $this->rpc('reseller_orders', ['_status' => 'delivered'])->json('data.total'));

        // A rider note before booking travels with the parcel; a team note opens a follow-up for staff.
        $this->rpc('reseller_order_note_add', ['_order_id' => $o->id, '_note' => 'Call before coming', '_for' => 'rider'])->assertOk()->assertJsonPath('data.sent_to_courier', true);
        $this->assertStringContainsString('Reseller: Call before coming', DB::table('orders')->where('id', $o->id)->value('notes'));
        $this->rpc('reseller_order_note_add', ['_order_id' => $o->id, '_note' => 'Customer wants red', '_for' => 'team'])->assertOk();
        $this->assertSame(1, DB::table('order_courier_notes')->where('order_id', $o->id)->where('source', 'reseller')->where('requires_follow_up', 1)->count());

        // Staff notes stay internal unless staff choose to show them.
        $this->rpc('add_order_courier_note', ['_order_id' => $o->id, '_source' => 'staff', '_note' => 'internal only'], $this->admin)->assertOk();
        $this->rpc('add_order_courier_note', ['_order_id' => $o->id, '_source' => 'staff', '_note' => 'Red is in stock', '_visible_to_reseller' => true], $this->admin)->assertOk();
        $notes = $this->rpc('reseller_orders')->json('data.rows.0.notes');
        $this->assertEqualsCanonicalizing(['Call before coming', 'Customer wants red', 'Red is in stock'], array_column($notes, 'text'));
        $byText = array_column($notes, null, 'text');
        $this->assertFalse($byText['Red is in stock']['mine']);
        $this->assertTrue($byText['Call before coming']['for_rider']);

        // Another reseller cannot touch this order.
        $ru = User::create(['email' => 'rs2@example.com', 'password' => 'rs-pass-22']);
        DB::table('resellers')->insert(['id' => (string) Str::uuid(), 'user_id' => $ru->id, 'full_name' => 'X', 'phone' => '01833333333', 'email' => 'rs2@example.com', 'business_name' => 'X', 'status' => 'approved']);
        $t2 = $this->token('rs2@example.com', 'rs-pass-22');
        $this->rpc('reseller_order_note_add', ['_order_id' => $o->id, '_note' => 'hi'], $t2)->assertStatus(400);
        $this->assertSame(0, $this->rpc('reseller_orders', [], $t2)->json('data.total'));
    }
}
