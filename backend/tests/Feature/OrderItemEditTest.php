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

class OrderItemEditTest extends TestCase
{
    use RefreshDatabase;

    private string $token;
    private string $variant;

    private function setUpOrder(array $extra = []): array
    {
        $uid = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'super_admin']);
        $this->token = $this->postJson('/api/auth/login', ['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->json('data.session.access_token');
        Ctx::begin(new Access($uid));
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 200, 'is_active' => 1]);
        $this->variant = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $this->variant, 'product_id' => $p, 'stock' => 5]);
        $c = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $c, 'name' => 'C', 'phone' => '017']);
        $o = Writer::insert('orders', array_merge(['order_number' => 'Q-1', 'customer_id' => $c, 'customer_name' => 'C', 'customer_phone' => '017', 'customer_address' => 'Dhaka',
            'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 400, 'shipping_cost' => 60, 'total' => 460], $extra));
        $items = [];
        foreach ([2, 1] as $q) {
            $id = (string) Str::uuid();
            DB::table('order_items')->insert(['id' => $id, 'order_id' => $o['id'], 'product_id' => $p, 'product_name' => 'Mug', 'quantity' => $q, 'product_price' => 200, 'total' => 200 * $q]);
            $items[] = $id;
        }
        return [$o['id'], $items];
    }

    private function rpc(string $fn, array $args)
    {
        return $this->postJson('/api/rpc', ['fn' => $fn, 'args' => $args], ['Authorization' => 'Bearer '.$this->token]);
    }

    public function test_quantity_price_and_remove_keep_stock_and_totals_right(): void
    {
        [$order, [$a, $b]] = $this->setUpOrder();
        $this->rpc('admin_update_order_item_quantity', ['_order_id' => $order, '_item_key' => $a, '_quantity' => 4])->assertOk()->assertJsonPath('data.total', 1060);
        $this->assertSame(3, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock')); // 2 more taken
        $this->rpc('admin_update_order_item_price', ['_order_id' => $order, '_item_id' => $b, '_price' => 150])->assertOk()->assertJsonPath('data.subtotal', 950);
        $this->rpc('admin_remove_order_item', ['_order_id' => $order, '_item_id' => $b])->assertOk()->assertJsonPath('data.total', 860);
        $this->assertSame(4, (int) DB::table('product_variants')->where('id', $this->variant)->value('stock')); // 1 back
        $this->rpc('admin_remove_order_item', ['_order_id' => $order, '_item_id' => $a])->assertStatus(400); // last item stays
        $this->rpc('admin_update_order_item_quantity', ['_order_id' => $order, '_item_key' => $a, '_quantity' => 99])->assertStatus(400); // not enough stock
    }

    public function test_reseller_and_booked_orders_cannot_be_changed_here(): void
    {
        $ru = User::create(['email' => 'r@example.com', 'password' => 'x'])->id;
        $r = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $r, 'user_id' => $ru, 'full_name' => 'R', 'business_name' => 'RB', 'phone' => '018', 'status' => 'approved']);
        [$order, [$a]] = $this->setUpOrder(['reseller_id' => $r, 'reseller_profit' => 50]);
        $this->rpc('admin_update_order_item_quantity', ['_order_id' => $order, '_item_key' => $a, '_quantity' => 3])->assertStatus(400)
            ->assertJsonPath('error.message', 'Reseller orders keep the items the reseller ordered');
    }
}
