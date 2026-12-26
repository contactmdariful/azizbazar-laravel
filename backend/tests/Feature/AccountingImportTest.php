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

class AccountingImportTest extends TestCase
{
    use RefreshDatabase;

    private string $token;
    private string $staff;
    private string $customer;
    private string $product;

    protected function setUp(): void
    {
        parent::setUp();
        $this->staff = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $this->staff, 'role' => 'super_admin']);
        $this->token = $this->postJson('/api/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        $this->customer = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->customer, 'name' => 'C', 'phone' => '01700000000']);
        $this->product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 500, 'is_active' => 1]);
        Ctx::begin(new Access($this->staff));
        DB::table('site_settings')->insert(['id' => Str::uuid(), 'key' => 'order_finance_config',
            'value' => json_encode(['cod_fee_percent' => 1, 'estimate_inside_dhaka' => 60, 'estimate_outside_dhaka' => 120])]);
    }

    private function rpc(string $fn, array $args = [], ?string $token = null)
    {
        $this->app['auth']->forgetGuards(); // each call signs in with its own token
        return $this->postJson('/api/rpc', ['fn' => $fn, 'args' => $args], ['Authorization' => 'Bearer '.($token ?? $this->token)]);
    }

    private function order(string $number, string $status, array $extra = [], int $qty = 1): string
    {
        $o = Writer::insert('orders', array_merge(['order_number' => $number, 'customer_id' => $this->customer, 'customer_name' => 'C', 'customer_phone' => '01700000000',
            'customer_address' => 'Dhaka', 'status' => 'pending', 'payment_status' => 'pending', 'shipping_zone' => 'inside_dhaka',
            'shipping_cost' => 60, 'subtotal' => 500 * $qty, 'total' => 500 * $qty + 60], $extra));
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $o['id'], 'product_id' => $this->product, 'product_name' => 'Mug',
            'quantity' => $qty, 'product_price' => 500, 'total' => 500 * $qty, 'cost_price' => 300]);
        foreach (['pending' => [], 'confirmed' => ['confirmed'], 'shipped' => ['confirmed', 'shipped'], 'delivered' => ['confirmed', 'shipped', 'delivered'],
            'returned' => ['confirmed', 'shipped', 'returned']][$status] as $step) {
            Writer::update('orders', ['id' => $o['id']], ['status' => $step]);
        }
        return $o['id'];
    }

    private function fn(string $name, array $body, ?string $token = null)
    {
        $this->app['auth']->forgetGuards();
        $h = $token === false ? [] : ['Authorization' => 'Bearer '.($token ?? $this->token)];
        return $this->postJson("/api/functions/$name", $body, $h);
    }

    public function test_statement_preview_then_apply_stores_real_charges(): void
    {
        $a = $this->order('S1', 'delivered', ['consignment_id' => '9001']);
        $b = $this->order('S2', 'returned', ['consignment_id' => '9002']);
        $own = $this->order('S3', 'delivered', ['consignment_id' => '9003', 'courier_source' => 'reseller']);
        $csv = "Order ID,Invoice,Delivery Status,COD Amount,Shipping Charge,COD Charge,Payment Status\n"
            ."9001,S1,Delivered,560,70,5.6,Paid\n9002,S2,Cancelled,0,40,0,Paid\n9003,S3,Delivered,560,70,5,Paid\n7777,X9,Delivered,100,60,1,Paid\n";
        $body = ['action' => 'preview', 'file_name' => 'SFC-123.csv', 'file_base64' => base64_encode($csv)];

        $p = $this->fn('courier-statement', $body)->assertOk()->json();
        $this->assertSame(4, $p['rows']);
        $this->assertSame(2, $p['matched']); // the reseller's own-courier order is never matched
        $this->assertCount(2, $p['unmatched']);
        $this->assertSame('SFC-123', $p['payment_ref']);
        $this->assertNull(DB::table('orders')->where('id', $a)->value('courier_delivery_charge'), 'preview writes nothing');

        $this->fn('courier-statement', ['action' => 'apply'] + $body)->assertOk()->assertJsonPath('applied', 2);
        $oa = DB::table('orders')->where('id', $a)->first();
        $this->assertEquals(70, $oa->courier_delivery_charge);
        $this->assertEquals(5.6, $oa->cod_charge);
        $this->assertEquals(560, $oa->cod_collected);
        $this->assertSame('statement', $oa->courier_charge_source);
        $this->assertSame('SFC-123', $oa->courier_payment_ref);
        $this->assertNotNull($oa->courier_paid_at);
        $this->assertSame('delivered', $oa->status, 'status never changes');
        $this->assertEquals(40, DB::table('orders')->where('id', $b)->value('courier_return_charge'));
        $this->assertNull(DB::table('orders')->where('id', $own)->value('courier_delivery_charge'));
        $this->assertSame(1, DB::table('order_events')->where('order_id', $a)->where('event_type', 'courier_statement')->count());
    }

    public function test_statement_needs_accounting_access_and_a_readable_file(): void
    {
        $this->fn('courier-statement', ['action' => 'preview', 'file_base64' => base64_encode("a,b\n1,2\n")], false)->assertStatus(401);
        $this->fn('courier-statement', ['action' => 'preview', 'file_name' => 'x.csv', 'file_base64' => base64_encode("a,b\n1,2\n")])->assertStatus(400);
        $this->fn('courier-statement', ['action' => 'preview', 'file_name' => 'x.csv', 'file_base64' => ''])->assertStatus(400);
    }

    public function test_payout_spreads_charges_and_keeps_exact_ones(): void
    {
        $a = $this->order('P1', 'delivered', ['consignment_id' => '8001']);
        $b = $this->order('P2', 'delivered', ['consignment_id' => '8002', 'courier_delivery_charge' => 80, 'courier_charge_source' => 'manual']);
        $res = \App\Services\Courier\SteadfastPayments::apply(['payment_id' => 'PAY-1', 'status_label' => 'paid', 'paid_at' => '2026-12-20 10:00:00',
            'due_bills' => 140, 'charges' => 10, 'amount' => 980, 'total' => 1120,
            'consignments' => [['consignment_id' => '8001', 'status' => 'delivered', 'cod_amount' => 560], ['consignment_id' => '8002', 'status' => 'delivered', 'cod_amount' => 560], ['consignment_id' => '1', 'status' => 'delivered', 'cod_amount' => 1]]]);
        $this->assertSame(['parcels' => 3, 'updated' => 2, 'unmatched' => 1], $res);
        $oa = DB::table('orders')->where('id', $a)->first();
        $this->assertEquals(20, $oa->courier_delivery_charge); // 140 - exact 80 = 60, shared by zone with the unmatched (outside Dhaka) parcel
        $this->assertSame('payment', $oa->courier_charge_source);
        $this->assertNotNull($oa->courier_paid_at);
        $this->assertEquals(80, DB::table('orders')->where('id', $b)->value('courier_delivery_charge'));
        $this->assertSame('manual', DB::table('orders')->where('id', $b)->value('courier_charge_source'));
        $this->assertSame(1, DB::table('courier_payments')->where('payment_id', 'PAY-1')->count());
        $this->assertCount(1, $this->rpc('admin_courier_payments')->assertOk()->json('data'));
    }

    public function test_courier_payments_sync_without_key_reports_it(): void
    {
        $this->fn('courier-payments', [])->assertOk()->assertJsonPath('errors.0', 'Steadfast API key is not set');
        $this->fn('courier-payments', [], false)->assertStatus(401);
    }

    public function test_ad_report_contact_clicks_and_admin_only_data(): void
    {
        $this->fn('ad-report', ['action' => 'contact', 'channel' => 'whatsapp', 'page' => '/product/mug', 'source' => ['utm_source' => 'facebook', 'ad_id' => '120200000001']], false)->assertOk();
        $this->fn('ad-report', ['action' => 'contact', 'channel' => 'whatsapp', 'page' => '/product/mug', 'source' => ['utm_source' => 'facebook', 'ad_id' => '120200000001']], false)->assertOk();
        $this->fn('ad-report', ['action' => 'contact', 'channel' => 'whatsapp', 'page' => '/admin/orders'], false)->assertOk();
        $this->fn('ad-report', ['action' => 'contact', 'channel' => 'sms'], false)->assertStatus(400);
        $this->assertSame(1, DB::table('contact_clicks')->count());
        $this->assertSame(2, (int) DB::table('contact_clicks')->value('clicks'));
        $this->assertSame('120200000001', DB::table('contact_clicks')->value('ad_key'));

        $this->fn('ad-report', ['action' => 'data'], false)->assertStatus(401);
        $d = $this->fn('ad-report', ['action' => 'data', 'from' => '2000-01-01', 'to' => '2100-01-01'])->assertOk()->json();
        $this->assertSame(2, $d['clicks'][0]['clicks']);
        $this->fn('ad-report', ['action' => 'settings_save', 'account_id' => 'act_abc'])->assertStatus(422);
        $s = $this->fn('ad-report', ['action' => 'settings_save', 'account_id' => 'act_1234567', 'token' => str_repeat('E', 60), 'fx_rate' => 122])->assertOk()->json('settings');
        $this->assertTrue($s['has_token']);
        $this->assertSame('1234567', $s['account_id']);
        $this->assertArrayNotHasKey('token', $s);
        $this->assertStringNotContainsString(str_repeat('E', 60), (string) DB::table('ad_report_settings')->where('key', 'token_enc')->value('value'));
    }
}
