<?php

namespace Tests\Feature;

use App\Domain\Ctx;
use App\Domain\Writer;
use App\Gateway\Access;
use App\Gateway\Gateway;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class OrderStockTest extends TestCase
{
    use RefreshDatabase;

    private string $product;
    private string $variant;
    private string $staff;

    protected function setUp(): void
    {
        parent::setUp();
        $this->product = (string) Str::uuid();
        DB::table('products')->insert(['id' => $this->product, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 500, 'is_active' => 1]);
        $color = (string) Str::uuid();
        DB::table('colors')->insert(['id' => $color, 'name' => 'Red', 'hex_code' => '#f00']);
        $this->variant = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $this->variant, 'product_id' => $this->product, 'color_id' => $color, 'stock' => 10]);
        $this->staff = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $this->staff, 'role' => 'super_admin']);
    }

    private function stock(): int
    {
        return (int) DB::table('product_variants')->where('id', $this->variant)->value('stock');
    }

    /** A shop order placed by a visitor through the API, like the checkout does. */
    private function shopOrder(int $qty = 3): string
    {
        $cid = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $cid, 'name' => 'C', 'phone' => '01700000000']);
        $gw = new Gateway(new Access(null));
        Ctx::begin(new Access(null));
        $id = (string) Str::uuid(); // the shop makes the id itself (it cannot read orders back)
        $o = $gw->run(['table' => 'orders', 'action' => 'insert', 'values' => [['id' => $id, 'order_number' => 'S-'.Str::random(5), 'customer_id' => $cid, 'customer_name' => 'C',
            'customer_phone' => '01700000000', 'customer_address' => 'Dhaka', 'status' => 'pending', 'payment_status' => 'pending', 'shipping_zone' => 'inside_dhaka',
            'shipping_cost' => 60, 'subtotal' => 500 * $qty, 'total' => 500 * $qty + 60]]]);
        $this->assertNull($o['error'], json_encode($o['error']));
        $r = $gw->run(['table' => 'order_items', 'action' => 'insert', 'values' => [['order_id' => $id, 'product_id' => $this->product, 'product_name' => 'Mug',
            'product_price' => 500, 'quantity' => $qty, 'color' => 'Red', 'total' => 500 * $qty, 'stock_taken_qty' => 99]]]);
        $this->assertNotNull($r['error'], 'the shop cannot set what a line took');
        $r = $gw->run(['table' => 'order_items', 'action' => 'insert', 'values' => [['order_id' => $id, 'product_id' => $this->product, 'product_name' => 'Mug',
            'product_price' => 500, 'quantity' => $qty, 'color' => 'Red', 'total' => 500 * $qty]]]);
        $this->assertNull($r['error'], json_encode($r['error']));
        Ctx::begin(new Access($this->staff));
        return $id;
    }

    public function test_a_shop_order_takes_stock_and_a_cancel_before_pickup_gives_it_back(): void
    {
        $id = $this->shopOrder(3);
        $this->assertSame(7, $this->stock());
        Writer::update('orders', ['id' => $id], ['status' => 'cancelled']);
        $this->assertSame(10, $this->stock());
        $this->assertNotNull(DB::table('orders')->where('id', $id)->value('stock_released_at'));
        Writer::update('orders', ['id' => $id], ['status' => 'pending']);
        $this->assertSame(7, $this->stock(), 'reopening takes it again');
        $this->assertNull(DB::table('orders')->where('id', $id)->value('stock_released_at'));
        $this->assertSame(3, DB::table('inventory_movements')->where('source_order_id', $id)->count());
    }

    public function test_trash_gives_stock_back_and_restore_takes_it(): void
    {
        $id = $this->shopOrder(2);
        Writer::update('orders', ['id' => $id], ['is_deleted' => true]);
        $this->assertSame(10, $this->stock());
        Writer::update('orders', ['id' => $id], ['is_deleted' => false]);
        $this->assertSame(8, $this->stock());
    }

    public function test_no_stock_back_after_pickup_or_for_old_orders(): void
    {
        $id = $this->shopOrder(2);
        DB::table('orders')->where('id', $id)->update(['pickup_status' => 'picked_up']);
        Writer::update('orders', ['id' => $id], ['status' => 'cancelled']);
        $this->assertSame(8, $this->stock(), 'the parcel left: stock comes back only through return inspection');

        $old = Writer::insert('orders', ['order_number' => 'OLD-1', 'customer_id' => DB::table('customers')->value('id'), 'customer_name' => 'C', 'customer_phone' => '01700000000', 'customer_address' => 'Dhaka',
            'status' => 'pending', 'payment_status' => 'pending', 'shipping_zone' => 'inside_dhaka', 'shipping_cost' => 60, 'subtotal' => 500, 'total' => 560]);
        DB::table('order_items')->insert(['id' => (string) Str::uuid(), 'order_id' => $old['id'], 'product_id' => $this->product, 'product_name' => 'Mug',
            'product_price' => 500, 'quantity' => 1, 'color' => 'Red', 'total' => 500]); // saved before this existed: stock_taken_qty null
        Writer::update('orders', ['id' => $old['id']], ['status' => 'cancelled']);
        $this->assertSame(8, $this->stock());
    }

    public function test_never_below_zero_and_only_what_was_taken_comes_back(): void
    {
        DB::table('product_variants')->where('id', $this->variant)->update(['stock' => 1]);
        $id = $this->shopOrder(3);
        $this->assertSame(0, $this->stock());
        $this->assertSame(1, (int) DB::table('order_items')->where('order_id', $id)->value('stock_taken_qty'));
        Writer::update('orders', ['id' => $id], ['status' => 'cancelled']);
        $this->assertSame(1, $this->stock());
    }

    public function test_staff_quantity_change_moves_what_the_line_holds(): void
    {
        $id = $this->shopOrder(3);
        $item = DB::table('order_items')->where('order_id', $id)->first();
        Writer::update('product_variants', ['id' => $this->variant], ['stock' => 5]); // staff screen moved 2 more off the shelf
        Writer::update('order_items', ['id' => $item->id], ['quantity' => 5, 'total' => 2500]);
        $this->assertSame(5, (int) DB::table('order_items')->where('id', $item->id)->value('stock_taken_qty'));
        Writer::update('orders', ['id' => $id], ['status' => 'cancelled']);
        $this->assertSame(10, $this->stock());
    }
}
