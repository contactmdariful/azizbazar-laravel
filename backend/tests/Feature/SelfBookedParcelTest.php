<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\FinanceReport;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** A reseller books the parcel with their own courier and sends it over the API: we pack it and hand it over. */
class SelfBookedParcelTest extends TestCase
{
    use RefreshDatabase;

    private string $admin;
    private string $rs;
    private string $rid;
    private string $key;
    private string $p;
    private string $v;

    protected function setUp(): void
    {
        parent::setUp();
        $u = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $this->admin = $this->token('boss@example.com', 'boss-pass-1');
        $ru = User::create(['email' => 'rs@example.com', 'password' => 'rs-pass-12']);
        $this->rid = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->rid, 'user_id' => $ru->id, 'full_name' => 'Rafi', 'phone' => '01822222222', 'email' => 'rs@example.com',
            'business_name' => 'Rafi Mart', 'status' => 'approved', 'wallet_balance' => 0, 'pending_balance' => 0, 'total_withdrawn' => 0, 'prepaid_balance' => 2000, 'credit_limit' => 5000]);
        $this->rs = $this->token('rs@example.com', 'rs-pass-12');
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10, 'min_withdraw_amount' => 500]);
        $this->p = (string) Str::uuid(); $this->v = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->p, 'name_en' => 'Shirt', 'slug' => 'shirt', 'price' => 800, 'is_active' => 1]);
        DB::table('product_variants')->insert(['id' => $this->v, 'product_id' => $this->p, 'stock' => 20]);
        DB::table('product_reseller_prices')->insert(['product_id' => $this->p, 'reseller_price' => 500]);
        $plan = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'admin_assign', 'reseller_id' => $this->rid, 'plan_id' => $plan], ['Authorization' => 'Bearer ' . $this->admin])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->key = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], ['Authorization' => 'Bearer ' . $this->rs])->json('api_key');
    }

    private function token(string $email, string $pw): string
    {
        return $this->postJson('/api/auth/login', ['email' => $email, 'password' => $pw])->json('data.session.access_token');
    }

    private function api(string $method, string $path, array $body = [])
    {
        $this->app['auth']->forgetGuards();
        return $this->json($method, '/api/reseller/v1' . $path, $body, ['Authorization' => 'Bearer ' . $this->key]);
    }

    private function staff(string $fn, array $args)
    {
        $this->app['auth']->forgetGuards();
        return $this->postJson('/api/rpc', ['fn' => $fn, 'args' => $args], ['Authorization' => 'Bearer ' . $this->admin]);
    }

    private function body(string $ext, string $cid, array $over = []): array
    {
        return array_replace(['external_id' => $ext, 'customer' => ['name' => 'Karim', 'phone' => '01712345678', 'address' => 'House 5, Mirpur, Dhaka'], 'shipping_zone' => 'outside_dhaka',
            'items' => [['product_id' => $this->p, 'variant_id' => $this->v, 'quantity' => 2]], 'customer_total' => 1600,
            'courier' => ['provider' => 'Steadfast', 'consignment_id' => $cid, 'tracking_code' => 'TRK' . $cid]], $over);
    }

    private function money(): array
    {
        $r = DB::table('resellers')->where('id', $this->rid)->first();
        return [(float) $r->prepaid_balance, (float) $r->pending_balance, (float) $r->wallet_balance];
    }

    private function confirm(string $id): void
    {
        \App\Domain\Ctx::begin(new \App\Gateway\Access(null));
        \App\Domain\Writer::update('orders', ['id' => $id], ['status' => 'confirmed']);
    }

    public function test_product_cost_and_packaging_only_and_no_profit_is_paid_out(): void
    {
        $q = $this->api('POST', '/orders/preview', $this->body('A-1', 'C100'))->assertOk()->json('data');
        $this->assertEquals([0, 1010, 1600, true], [$q['money']['delivery'], $q['money']['prepaid_reserved'], $q['money']['courier_collects'], $q['can_place']]);

        $o = $this->api('POST', '/orders', $this->body('A-1', 'C100'))->assertStatus(201)->json('data');
        $this->assertSame(['you', 'steadfast', 'C100', 'TRKC100'], [$o['courier']['booked_by'], $o['courier']['name'], $o['courier']['consignment_id'], $o['courier']['tracking_code']]);
        $this->assertEquals([0, 1010, 590], [$o['money']['delivery'], $o['money']['prepaid_reserved'], $o['money']['your_profit']]);
        $this->assertEquals([990, 0, 0], $this->money());

        // Same parcel id again, on a different order: refused, nothing taken.
        $this->api('POST', '/orders', $this->body('A-2', 'C100'))->assertStatus(422)->assertJsonPath('error.code', 'duplicate_parcel');
        // Not enough real balance: credit is not used for self-booked parcels.
        $this->api('POST', '/orders', $this->body('A-3', 'C101'))->assertStatus(422)->assertJsonPath('error.code', 'insufficient_balance');
        $this->assertEquals([990, 0, 0], $this->money());
        $this->api('POST', '/orders/' . $o['id'] . '/courier-status', ['status' => 'delivered'])->assertStatus(422)->assertJsonPath('error.code', 'not_handed_over');

        $this->confirm($o['id']);
        $row = DB::table('orders')->where('id', $o['id'])->first();
        $this->assertSame(['confirmed', 'label_created', 'requested'], [$row->status, $row->fulfillment_status, $row->pickup_status]);
        $this->assertSame('Packed — waiting to be handed to your courier', $this->api('GET', '/orders/' . $o['id'])->json('data.next_step'));
        $this->assertFalse((bool) $this->app->make('db')->table('orders')->where('id', $o['id'])->value('courier_id'));

        $this->staff('order_fulfillment_action', ['_order_id' => $o['id'], '_action' => 'confirm_pickup'])->assertOk();
        $row = DB::table('orders')->where('id', $o['id'])->first();
        $this->assertSame(['shipped', 'picked_up', null], [$row->status, $row->pickup_status, $row->courier_id]);

        // Our money is earned at handover.
        $rows = FinanceReport::rows(fn ($q) => $q->where('o.id', $o['id']));
        $this->assertSame(['earned', 1010.0, 0.0], [$rows[0]['kind'], $rows[0]['sales'], $rows[0]['reseller_share']]);

        $this->api('POST', '/orders/' . $o['id'] . '/courier-status', ['status' => 'delivered'])->assertOk()->assertJsonPath('data.status', 'delivered');
        $this->assertEquals([990, 0, 0], $this->money());
    }

    public function test_cancel_before_handover_gives_everything_back_and_after_handover_nothing(): void
    {
        $a = $this->api('POST', '/orders', $this->body('B-1', 'C200', ['items' => [['product_id' => $this->p, 'variant_id' => $this->v, 'quantity' => 1]]]))->assertStatus(201)->json('data');
        $this->assertEquals(1490, $this->money()[0]);
        $this->confirm($a['id']); // packed and waiting: still ours, so still refundable
        \App\Domain\Ctx::begin(new \App\Gateway\Access(null));
        \App\Domain\Writer::update('orders', ['id' => $a['id']], ['status' => 'cancelled']);
        $this->assertEquals([2000, 0, 0], $this->money());
        $this->assertEquals(20, DB::table('product_variants')->where('id', $this->v)->value('stock'));

        $b = $this->api('POST', '/orders', $this->body('B-2', 'C201'))->assertStatus(201)->json('data');
        $this->confirm($b['id']);
        $this->staff('order_fulfillment_action', ['_order_id' => $b['id'], '_action' => 'confirm_pickup'])->assertOk();
        $this->api('POST', '/orders/' . $b['id'] . '/courier-status', ['status' => 'returned'])->assertOk()->assertJsonPath('data.status', 'returned');
        $this->assertEquals([990, 0, 0], $this->money());
        $this->assertSame('none', DB::table('orders')->where('id', $b['id'])->value('return_status'));

        // A brand new, unconfirmed parcel is cancelled at once by the website.
        $c = $this->api('POST', '/orders', $this->body('B-3', 'C202', ['items' => [['product_id' => $this->p, 'variant_id' => $this->v, 'quantity' => 1]]]))->assertStatus(201)->json('data');
        $this->api('POST', '/orders/' . $c['id'] . '/cancel')->assertOk()->assertJsonPath('meta.result', 'cancelled');
        $this->assertEquals(990, $this->money()[0]);
    }

    public function test_courier_details_are_validated(): void
    {
        $this->api('POST', '/orders', $this->body('C-1', 'x', ['courier' => ['provider' => '', 'consignment_id' => '']]))->assertStatus(422)->assertJsonPath('error.code', 'validation_failed');
    }
}
