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
}
