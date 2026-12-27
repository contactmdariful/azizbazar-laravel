<?php

namespace Tests\Feature;

use App\Domain\Ctx;
use App\Domain\Writer;
use App\Gateway\Access;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResellerAdminTest extends TestCase
{
    use RefreshDatabase;

    private string $admin;
    private string $resellerId;
    private string $resellerUser;

    protected function setUp(): void
    {
        parent::setUp();
        $u = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $this->admin = $this->token('boss@example.com', 'boss-pass-1');
        $ru = User::create(['email' => 'rs@example.com', 'password' => 'rs-pass-12']);
        $this->resellerUser = $ru->id;
        $this->resellerId = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->resellerId, 'user_id' => $ru->id, 'full_name' => 'Sumaiya', 'phone' => '01822222222', 'email' => 'rs@example.com',
            'business_name' => 'Sumaiya Boutique', 'status' => 'approved', 'wallet_balance' => 0, 'pending_balance' => 0, 'total_withdrawn' => 0, 'nid_number' => '1990']);
    }

    private function token(string $email, string $pw): string
    {
        return $this->postJson('/api/auth/login', ['email' => $email, 'password' => $pw])->json('data.session.access_token');
    }

    private function rpc(string $fn, array $args = [], ?string $token = null)
    {
        $this->app['auth']->forgetGuards();
        return $this->postJson('/api/rpc', ['fn' => $fn, 'args' => $args], ['Authorization' => 'Bearer ' . ($token ?? $this->admin)]);
    }

    private function resellerOrder(string $number, float $profit = 200): string
    {
        Ctx::begin(new Access(null));
        $cid = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cid, 'name' => 'C', 'phone' => '0170000' . random_int(1000, 9999)]);
        $o = Writer::insert('orders', ['order_number' => $number, 'customer_id' => $cid, 'customer_name' => 'C', 'customer_phone' => '01700000000', 'customer_address' => 'Dhaka',
            'status' => 'pending', 'payment_status' => 'pending', 'shipping_zone' => 'inside_dhaka', 'shipping_cost' => 60, 'subtotal' => 1000, 'total' => 1060,
            'reseller_id' => $this->resellerId, 'reseller_sale_amount' => 1000, 'reseller_base_amount' => 760, 'reseller_profit' => $profit]);
        return $o['id'];
    }

    public function test_order_profit_moves_are_written_to_the_ledger_and_overview_counts_them(): void
    {
        $id = $this->resellerOrder('RS-1');
        $staff = DB::table('user_roles')->value('user_id');
        Ctx::begin(new Access($staff));
        foreach (['confirmed', 'shipped', 'delivered'] as $st) { Writer::update('orders', ['id' => $id], ['status' => $st]); }
        $rows = DB::table('reseller_wallet_transactions')->where('reseller_id', $this->resellerId)->orderBy('created_at')->get();
        $this->assertSame(['order_pending', 'order_credit', 'order_credit'], $rows->pluck('type')->all());
        $this->assertEqualsCanonicalizing(['pending', 'pending', 'wallet'], $rows->pluck('bucket')->all());
        $this->assertSame('RS-1', $rows[0]->order_number);
        $this->assertEquals(200, DB::table('resellers')->where('id', $this->resellerId)->value('wallet_balance'));

        $ov = $this->rpc('admin_reseller_overview', ['_id' => $this->resellerId])->assertOk()->json('data');
        $this->assertSame(200, $ov['kpis']['wallet']);
        $this->assertSame(100, $ov['kpis']['delivered_rate']);
        $this->assertCount(30, $ov['series']);
        $this->assertContains('nid', array_column($ov['attention'], 'kind'));

        $list = $this->rpc('admin_resellers_list', ['_sort' => 'sales'])->assertOk()->json('data');
        $this->assertSame('Sumaiya Boutique', $list[0]['business_name']);
        $this->assertSame(1, $list[0]['month_orders']);
        $sum = $this->rpc('admin_resellers_summary')->assertOk()->json('data');
        $this->assertSame(1, $sum['total']);
        $this->assertSame(200, $sum['wallet_owed']);
    }

    public function test_balance_adjustment_needs_a_reason_and_is_logged(): void
    {
        $this->rpc('admin_reseller_adjust', ['_id' => $this->resellerId, '_direction' => 'add', '_amount' => 120, '_reason' => ''])->assertStatus(400);
        $this->rpc('admin_reseller_adjust', ['_id' => $this->resellerId, '_direction' => 'subtract', '_amount' => 50, '_reason' => 'Wrong charge'])->assertStatus(400);
        $r = $this->rpc('admin_reseller_adjust', ['_id' => $this->resellerId, '_direction' => 'add', '_amount' => 120, '_reason' => 'Courier charge refund', '_notify' => false])
            ->assertOk()->json('data');
        $this->assertSame(120, $r['wallet']);
        $led = $this->rpc('admin_reseller_ledger', ['_id' => $this->resellerId, '_type' => 'adjustments'])->assertOk()->json('data');
        $this->assertCount(1, $led['rows']);
        $this->assertSame('Courier charge refund', $led['rows'][0]['note']);
        $this->assertNotNull($led['rows'][0]['actor_name']);
        $this->assertSame(1, DB::table('reseller_activity')->where('reseller_id', $this->resellerId)->where('action', 'balance_adjusted')->count());

        // a support member (no accounts permission) cannot touch money
        $u = User::create(['email' => 'sup@example.com', 'password' => 'sup-pass-12']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'support']);
        $this->rpc('admin_reseller_adjust', ['_id' => $this->resellerId, '_direction' => 'add', '_amount' => 5, '_reason' => 'Bonus'], $this->token('sup@example.com', 'sup-pass-12'))->assertStatus(400);
        // resellers cannot use admin calls
        $this->rpc('admin_resellers_list', [], $this->token('rs@example.com', 'rs-pass-12'))->assertStatus(403);
    }

    public function test_withdrawal_queue_pay_and_reject(): void
    {
        DB::table('resellers')->where('id', $this->resellerId)->update(['wallet_balance' => 5000]);
        $acc = (string) Str::uuid();
        DB::table('reseller_payout_accounts')->insert(['id' => $acc, 'reseller_id' => $this->resellerId, 'method' => 'bkash', 'account_number' => '01822222222',
            'account_name' => 'Sumaiya', 'verified_at' => now(), 'allow_edit' => 0]);
        $rt = $this->token('rs@example.com', 'rs-pass-12');
        $w1 = $this->rpc('request_reseller_withdrawal', ['_account_id' => $acc, '_amount' => 2000], $rt)->assertOk()->json('data');
        $q = $this->rpc('admin_reseller_withdrawals')->assertOk()->json('data');
        $this->assertSame(1, $q['summary']['pending']);
        $this->assertTrue($q['rows'][0]['account_verified']);
        $this->assertSame(3000, $q['rows'][0]['wallet_left']);
        $this->rpc('admin_withdrawals_pay', ['_ids' => [$w1]])->assertStatus(400); // one request needs the TrxID
        $this->rpc('admin_withdrawals_pay', ['_ids' => [$w1], '_transaction_ref' => 'TRX9'])->assertOk()->assertJsonPath('data.paid', 1);
        $this->assertSame('paid', DB::table('reseller_withdrawals')->where('id', $w1)->value('status'));
        $this->assertEquals(2000, DB::table('resellers')->where('id', $this->resellerId)->value('total_withdrawn'));

        $w2 = $this->rpc('request_reseller_withdrawal', ['_account_id' => $acc, '_amount' => 1000], $rt)->assertOk()->json('data');
        $this->rpc('admin_withdrawal_reject', ['_id' => $w2, '_reason' => 'Name did not match'])->assertOk();
        $this->assertEquals(3000, DB::table('resellers')->where('id', $this->resellerId)->value('wallet_balance'));
        $types = DB::table('reseller_wallet_transactions')->where('reseller_id', $this->resellerId)->pluck('type')->all();
        foreach (['withdrawal_request', 'withdrawal_paid', 'withdrawal_rejected'] as $t) { $this->assertContains($t, $types); }
    }

    public function test_status_message_note_and_account_tools(): void
    {
        $this->rpc('admin_resellers_set_status', ['_ids' => [$this->resellerId], '_status' => 'suspended'])->assertOk()->assertJsonPath('data.changed', 1);
        $this->assertSame('suspended', DB::table('resellers')->where('id', $this->resellerId)->value('status'));
        $this->rpc('admin_resellers_message', ['_ids' => [$this->resellerId], '_title' => 'Eid', '_message' => 'Order early'])->assertOk();
        $this->assertSame($this->resellerId, DB::table('reseller_notices')->value('target_reseller_id'));
        $this->rpc('admin_reseller_note', ['_id' => $this->resellerId, '_text' => 'Calls in the afternoon'])->assertOk();
        $this->rpc('admin_reseller_verify_nid', ['_id' => $this->resellerId])->assertOk();
        $this->rpc('admin_reseller_own_courier', ['_id' => $this->resellerId, '_on' => true])->assertOk();
        DB::table('reseller_api_keys')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $this->resellerId, 'key_prefix' => 'ab_123', 'key_hash' => str_repeat('a', 64)]);
        $this->rpc('admin_reseller_revoke_api', ['_id' => $this->resellerId])->assertOk()->assertJsonPath('data.revoked', 1);
        $acct = $this->rpc('admin_reseller_account', ['_id' => $this->resellerId])->assertOk()->json('data');
        $this->assertTrue($acct['own_courier']);
        $this->assertTrue($acct['nid_verified']);
        $this->assertNotNull($acct['api_keys'][0]['revoked_at']);
        $log = $this->rpc('admin_reseller_activity', ['_id' => $this->resellerId])->assertOk()->json('data');
        $actions = array_column($log, 'action');
        foreach (['status_suspended', 'message_sent', 'note', 'nid_verified', 'own_courier_on', 'api_key_revoked'] as $x) { $this->assertContains($x, $actions); }
        $this->rpc('admin_reseller_logout_all', ['_id' => $this->resellerId])->assertOk();
    }

    public function test_support_tickets_between_reseller_and_admin(): void
    {
        $rt = $this->token('rs@example.com', 'rs-pass-12');
        $this->rpc('reseller_ticket_create', ['_subject' => '', '_body' => 'x'], $rt)->assertStatus(400);
        $t = $this->rpc('reseller_ticket_create', ['_subject' => 'Payment not received', '_category' => 'payment', '_body' => 'Two days ago'], $rt)->assertOk()->json('data');
        $this->assertSame(101, $t['number']);
        $list = $this->rpc('admin_tickets_list', ['_status' => 'needs_reply'])->assertOk()->json('data');
        $this->assertSame(1, $list['counts']['needs_reply']);
        $this->assertSame('urgent', $list['tickets'][0]['priority']);
        $this->rpc('admin_ticket_reply', ['_id' => $t['id'], '_body' => 'Sending at 4pm', '_internal' => true])->assertOk();
        $after = $this->rpc('admin_ticket_reply', ['_id' => $t['id'], '_body' => 'We will pay today', '_notify' => false])->assertOk()->json('data');
        $this->assertFalse($after['needs_reply']);
        $this->assertSame('waiting', $after['status']);
        $this->assertCount(3, $after['messages']);
        $mine = $this->rpc('reseller_ticket_get', ['_id' => $t['id']], $rt)->assertOk()->json('data');
        $this->assertCount(2, $mine['messages'], 'internal notes are never shown to the reseller');
        $this->assertArrayNotHasKey('assigned_to', $mine);
        $this->rpc('reseller_ticket_reply', ['_id' => $t['id'], '_body' => 'Thanks'], $rt)->assertOk()->assertJsonPath('data.needs_reply', true);
        $this->rpc('admin_ticket_update', ['_id' => $t['id'], '_status' => 'resolved'])->assertOk()->assertJsonPath('data.status', 'resolved');
        // another reseller cannot read it
        $o = User::create(['email' => 'o@example.com', 'password' => 'o-pass-123']);
        DB::table('resellers')->insert(['id' => (string) Str::uuid(), 'user_id' => $o->id, 'full_name' => 'O', 'phone' => '01833333333', 'business_name' => 'O', 'status' => 'approved']);
        $this->rpc('reseller_ticket_get', ['_id' => $t['id']], $this->token('o@example.com', 'o-pass-123'))->assertStatus(400);
        $this->rpc('admin_tickets_list', [], $rt)->assertStatus(403);
    }
}
