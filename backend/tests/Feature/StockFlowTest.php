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

class StockFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_inventory_shows_units_waiting_for_pickup_in_transit_and_coming_back(): void
    {
        $staff = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $staff, 'role' => 'super_admin']);
        Ctx::begin(new Access($staff));
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Shirt', 'slug' => 'shirt', 'price' => 500, 'is_active' => 1]);
        $size = (string) Str::uuid();
        DB::table('sizes')->insert(['id' => $size, 'name' => 'M']);
        $v = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'size_id' => $size, 'stock' => 10]);
        $c = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $c, 'name' => 'C', 'phone' => '017']);
        $make = function (string $num, array $path, int $qty) use ($p, $c) {
            $o = Writer::insert('orders', ['order_number' => $num, 'customer_id' => $c, 'customer_name' => 'C', 'customer_phone' => '017', 'customer_address' => 'Dhaka',
                'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 500, 'total' => 500]);
            DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $o['id'], 'product_id' => $p, 'product_name' => 'Shirt', 'size' => 'M',
                'quantity' => $qty, 'product_price' => 500, 'total' => 500 * $qty]);
            foreach ($path as $s) { Writer::update('orders', ['id' => $o['id']], ['status' => $s]); }
        };
        $make('A', [], 2);
        $make('B', ['confirmed'], 1);
        $make('C', ['confirmed', 'shipped'], 1);
        $make('D', ['confirmed', 'shipped', 'returned'], 1);
        $make('E', ['cancelled'], 4);
        $token = $this->postJson('/api/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        $h = ['Authorization' => 'Bearer '.$token];
        $flow = $this->postJson('/api/rpc', ['fn' => 'admin_stock_flow', 'args' => []], $h)->assertOk()->json('data.0');
        $this->assertSame(['variant_id' => $v, 'held' => 3, 'held_pending' => 2, 'held_confirmed' => 1, 'in_transit' => 1, 'awaiting_return' => 1], $flow);
        $held = $this->postJson('/api/rpc', ['fn' => 'admin_stock_orders', 'args' => ['_variant_id' => $v, '_kind' => 'held']], $h)->assertOk()->json('data');
        $this->assertEqualsCanonicalizing(['A', 'B'], array_column($held, 'order_number'));
    }
}
