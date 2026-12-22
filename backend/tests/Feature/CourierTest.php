<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class CourierTest extends TestCase
{
    use RefreshDatabase;

    private function cust(): string
    {
        $id = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $id, 'name' => 'C', 'phone' => '01700000000']);
        return $id;
    }

    private function admin(): array
    {
        $u = User::create(['email' => 'a@example.com', 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        return ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => 'a@example.com', 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    public function test_steadfast_create_and_requires_admin(): void
    {
        $cid = (string) Str::uuid(); $oid = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $cid, 'name' => 'Steadfast', 'code' => 'steadfast', 'api_key' => 'k', 'api_secret' => 's', 'is_active' => 1]);
        DB::table('orders')->insert(['id' => $oid, 'customer_id' => $this->cust(), 'order_number' => 'AB1', 'customer_name' => 'X', 'customer_phone' => '01700000000', 'customer_address' => 'Dhaka', 'status' => 'confirmed', 'total' => 500, 'subtotal' => 500, 'notes' => 'ring bell']);
        Http::fake(['portal.packzy.com/*' => Http::response(['consignment' => ['consignment_id' => 77, 'tracking_code' => 'TC77']])]);
        $this->postJson('/api/functions/courier/create-consignment', [])->assertStatus(401);
        $r = $this->postJson('/api/functions/courier/create-consignment', ['order_id' => $oid, 'courier_code' => 'steadfast', 'recipient_name' => 'X', 'recipient_phone' => '8801700000000', 'recipient_address' => 'Dhaka', 'amount_to_collect' => 500], $this->admin());
        $r->assertOk()->assertJson(['consignment_id' => '77', 'tracking_code' => 'TC77']);
        Http::assertSent(fn ($q) => str_contains($q->url(), 'create_order') && $q['invoice'] === 'AB1' && $q['recipient_phone'] === '01700000000' && $q['note'] === 'ring bell');
        $o = DB::table('orders')->where('id', $oid)->first();
        $this->assertSame('shipped', $o->status);
        $this->assertSame('77', $o->consignment_id);
    }

    public function test_sync_status_marks_delivered(): void
    {
        $cid = (string) Str::uuid(); $oid = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $cid, 'name' => 'Steadfast', 'code' => 'steadfast', 'api_key' => 'k', 'api_secret' => 's', 'is_active' => 1]);
        DB::table('orders')->insert(['id' => $oid, 'customer_id' => $this->cust(), 'order_number' => 'AB2', 'customer_name' => 'X', 'customer_phone' => '01700000000', 'customer_address' => 'Dhaka', 'status' => 'shipped', 'total' => 500, 'subtotal' => 500, 'courier_id' => $cid, 'consignment_id' => '77', 'tracking_code' => 'TC77']);
        Http::fake(['portal.packzy.com/*' => Http::response(['delivery_status' => 'delivered'])]);
        $this->postJson('/api/functions/courier/sync-status', ['order_id' => $oid], $this->admin())->assertOk()->assertJson(['updated' => true, 'mapped_status' => 'delivered']);
        $this->assertSame('delivered', DB::table('orders')->where('id', $oid)->value('status'));
        $this->assertSame(1, DB::table('courier_tracking_events')->where('order_id', $oid)->count());
    }

    public function test_steadfast_webhook(): void
    {
        $cid = (string) Str::uuid(); $oid = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $cid, 'name' => 'Steadfast', 'code' => 'steadfast', 'api_key' => 'k', 'api_secret' => 's', 'webhook_secret' => 'whs', 'is_active' => 1]);
        DB::table('orders')->insert(['id' => $oid, 'customer_id' => $this->cust(), 'order_number' => 'AB3', 'customer_name' => 'X', 'customer_phone' => '01700000000', 'customer_address' => 'Dhaka', 'status' => 'shipped', 'total' => 500, 'subtotal' => 500, 'courier_id' => $cid, 'consignment_id' => '88', 'tracking_code' => 'TC88']);
        $p = ['consignment_id' => '88', 'status' => 'delivered', 'notification_type' => 'delivery_status', 'invoice' => 'AB3'];
        $this->postJson('/api/functions/courier-webhook/steadfast', $p, ['Authorization' => 'Bearer bad'])->assertStatus(401);
        $this->postJson('/api/functions/courier-webhook/steadfast', $p, ['Authorization' => 'Bearer whs'])->assertOk()->assertJson(['new_status' => 'delivered']);
        $this->postJson('/api/functions/courier-webhook/steadfast', $p, ['Authorization' => 'Bearer whs'])->assertOk()->assertJson(['duplicate' => true]);
        $this->assertSame('delivered', DB::table('orders')->where('id', $oid)->value('status'));
        $this->assertSame('paid', DB::table('orders')->where('id', $oid)->value('payment_status'));
    }

    public function test_uddoktapay_webhook_is_verified_with_gateway(): void
    {
        $oid = (string) Str::uuid();
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'payment_gateway', 'value' => json_encode(['is_enabled' => true, 'uddoktapay_api_key' => 'k', 'uddoktapay_api_url' => 'https://pay.test/api'])]);
        DB::table('orders')->insert(['id' => $oid, 'customer_id' => $this->cust(), 'order_number' => 'AB4', 'customer_name' => 'X', 'customer_phone' => '01700000000', 'customer_address' => 'D', 'status' => 'pending', 'total' => 500, 'subtotal' => 500]);
        DB::table('payments')->insert(['id' => (string) Str::uuid(), 'order_id' => $oid, 'amount' => 100, 'method' => 'uddoktapay', 'transaction_id' => 'INV1', 'status' => 'pending']);
        $hook = ['status' => 'COMPLETED', 'invoice_id' => 'INV1', 'metadata' => ['order_id' => $oid]];
        Http::fake(['pay.test/*' => Http::sequence()->push(['status' => 'PENDING'])->push(['status' => 'COMPLETED'])]);
        $this->postJson('/api/functions/uddoktapay/webhook', $hook)->assertOk();
        $this->assertSame('pending', DB::table('orders')->where('id', $oid)->value('status'));
        $this->postJson('/api/functions/uddoktapay/webhook', $hook)->assertOk();
        $this->assertSame('confirmed', DB::table('orders')->where('id', $oid)->value('status'));
        $this->assertSame('paid', DB::table('orders')->where('id', $oid)->value('advance_payment_status'));
    }

    private function approvedReseller(string $email, string $phone): array
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => $email, 'password' => 'rpass12', 'full_name' => 'R', 'phone' => $phone, 'business_name' => 'B'])->assertOk();
        $rid = DB::table('resellers')->where('email', $email)->value('id');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'R', 'phone' => $phone, 'business_name' => 'B', 'status' => 'approved'], $this->admin())->assertOk();
        $rh = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'rpass12'])->json('data.session.access_token')];
        return [$rid, $rh];
    }

    public function test_reseller_topup_create_then_verify_credits_prepaid_balance_once(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'payment_gateway', 'value' => json_encode(['is_enabled' => true, 'uddoktapay_api_key' => 'k', 'uddoktapay_api_url' => 'https://pay.test/api'])]);
        [$rid, $rh] = $this->approvedReseller('topup@example.com', '01712345690');

        Http::fake(['pay.test/*' => Http::sequence()
            ->push(['status' => true, 'payment_url' => 'https://pay.test/checkout/INV9', 'invoice_id' => 'INV9']) // reseller_topup_create -> checkout-v2
            ->push(['status' => 'COMPLETED']) // verify #1 -> verify-payment
            ->push(['status' => 'COMPLETED']), // verify #2 (idempotency check) -> verify-payment
        ]);
        $r = $this->postJson('/api/functions/uddoktapay', ['action' => 'reseller_topup_create', 'amount' => 250], $rh)->assertOk();
        $this->assertSame('https://pay.test/checkout/INV9', $r->json('payment_url'));
        $this->assertSame('INV9', $r->json('invoice_id'));
        $topup = DB::table('reseller_topups')->where('invoice_id', 'INV9')->first();
        $this->assertNotNull($topup);
        $this->assertSame($rid, $topup->reseller_id);
        $this->assertSame('pending', $topup->status);
        $this->assertEquals(0, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));

        // Only an approved reseller can top up.
        $this->postJson('/api/functions/uddoktapay', ['action' => 'reseller_topup_create', 'amount' => 100])->assertStatus(401);

        $v = $this->postJson('/api/functions/uddoktapay', ['action' => 'verify', 'invoice_id' => 'INV9'], $rh)->assertOk();
        $this->assertTrue($v->json('success'));
        $this->assertSame('reseller_topup', $v->json('type'));
        $this->assertEquals(250, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
        $this->assertSame('completed', DB::table('reseller_topups')->where('invoice_id', 'INV9')->value('status'));

        // Re-verifying (e.g. the gateway's webhook also fires) must not double-credit.
        $this->postJson('/api/functions/uddoktapay', ['action' => 'verify', 'invoice_id' => 'INV9'], $rh)->assertOk();
        $this->assertEquals(250, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
    }

    public function test_reseller_topup_webhook_is_verified_with_gateway_and_is_idempotent(): void
    {
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'payment_gateway', 'value' => json_encode(['is_enabled' => true, 'uddoktapay_api_key' => 'k', 'uddoktapay_api_url' => 'https://pay.test/api'])]);
        [$rid, $rh] = $this->approvedReseller('topupwh@example.com', '01712345691');
        $topupId = (string) Str::uuid();
        DB::table('reseller_topups')->insert(['id' => $topupId, 'reseller_id' => $rid, 'amount' => 120, 'invoice_id' => 'INV10', 'status' => 'pending', 'gateway' => 'uddoktapay', 'created_at' => now(), 'updated_at' => now()]);

        $hook = ['status' => 'COMPLETED', 'invoice_id' => 'INV10', 'metadata' => ['type' => 'reseller_topup', 'reseller_topup_id' => $topupId]];
        Http::fake(['pay.test/*' => Http::sequence()->push(['status' => 'PENDING'])->push(['status' => 'COMPLETED'])->push(['status' => 'COMPLETED'])]);
        $this->postJson('/api/functions/uddoktapay/webhook', $hook)->assertOk();
        $this->assertEquals(0, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // gateway said PENDING first time
        $this->postJson('/api/functions/uddoktapay/webhook', $hook)->assertOk();
        $this->assertEquals(120, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
        $this->assertSame('completed', DB::table('reseller_topups')->where('id', $topupId)->value('status'));

        // A repeat webhook delivery (gateway retries) must not double-credit.
        $this->postJson('/api/functions/uddoktapay/webhook', $hook)->assertOk();
        $this->assertEquals(120, DB::table('resellers')->where('id', $rid)->value('prepaid_balance'));
    }
}
