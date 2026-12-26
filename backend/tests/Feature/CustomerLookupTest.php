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

class CustomerLookupTest extends TestCase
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

    public function test_stats_and_lookup_join_every_way_a_phone_is_written(): void
    {
        $this->order('C1', 'delivered', ['customer_phone' => '01711111111']);
        $this->order('C2', 'returned', ['customer_phone' => '8801711111111']);
        $this->order('C3', 'pending', ['customer_phone' => '01822222222']);
        $s = $this->fn('customer-lookup', ['action' => 'stats'])->assertOk()->json('stats');
        $this->assertSame(2, $s['1711111111']['orders']);
        $this->assertSame(1, $s['1711111111']['delivered']);
        $this->assertSame(1, $s['1711111111']['failed']);
        $this->assertEquals(560, $s['1711111111']['spent']);
        $l = $this->fn('customer-lookup', ['action' => 'lookup', 'phone' => '+880 1711-111111'])->assertOk()->json();
        $this->assertTrue($l['found']);
        $this->assertCount(2, $l['recent']);
        $this->fn('customer-lookup', ['action' => 'lookup', 'phone' => '123'])->assertStatus(400);
        $this->fn('customer-lookup', ['action' => 'stats'], false)->assertStatus(401);
    }
}
