<?php

namespace Tests\Feature;

use App\Domain\Ctx;
use App\Domain\DomainException;
use App\Domain\Writer;
use App\Gateway\Access;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class OrderDomainTest extends TestCase
{
    use RefreshDatabase;

    private string $cust;
    private string $staff;
    private string $resellerId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->staff = User::create(['email' => 's@example.com', 'password' => 'x'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $this->staff, 'role' => 'super_admin']);
        $ru = User::create(['email' => 'r@example.com', 'password' => 'x'])->id;
        $this->resellerId = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->resellerId, 'user_id' => $ru, 'full_name' => 'R', 'phone' => '1', 'business_name' => 'B', 'status' => 'approved']);
        $this->cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->cust, 'name' => 'C', 'phone' => '019']);
        Ctx::begin(new Access($this->staff));
    }

    private function newOrder(array $extra = []): array
    {
        return Writer::insert('orders', array_merge([
            'order_number' => 'T-' . Str::random(6), 'customer_id' => $this->cust, 'customer_name' => 'C', 'customer_phone' => '019',
            'customer_address' => 'Dhaka', 'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 500, 'total' => 500,
            'created_at' => now()->format('Y-m-d H:i:s.u'), 'updated_at' => now()->format('Y-m-d H:i:s.u'),
        ], $extra));
    }

    private function reseller(): object
    {
        return DB::table('resellers')->where('id', $this->resellerId)->first();
    }

    public function test_transition_rules_and_event_log(): void
    {
        $o = $this->newOrder();
        $this->assertSame(1, DB::table('order_events')->where('order_id', $o['id'])->where('event_type', 'order_created')->count());
        Writer::update('orders', ['id' => $o['id']], ['status' => 'confirmed']);
        $this->assertSame(1, DB::table('order_events')->where('order_id', $o['id'])->where('event_type', 'status_changed')->count());
        $this->expectException(DomainException::class);
        Writer::update('orders', ['id' => $o['id']], ['status' => 'delivered']); // confirmed -> delivered only for system
    }

    public function test_system_may_deliver_confirmed_and_forces_pickup(): void
    {
        $o = $this->newOrder(['status' => 'confirmed']);
        Ctx::begin(new Access(null));
        $n = Writer::update('orders', ['id' => $o['id']], ['status' => 'delivered']);
        $this->assertSame('picked_up', $n['pickup_status']);
        $this->assertSame('delivery', $n['pickup_source']);
    }

    public function test_status_change_needs_permission(): void
    {
        $o = $this->newOrder();
        $plain = User::create(['email' => 'p@example.com', 'password' => 'x'])->id;
        Ctx::begin(new Access($plain));
        try {
            Writer::update('orders', ['id' => $o['id']], ['status' => 'confirmed']);
            $this->fail('expected permission error');
        } catch (DomainException $e) {
            $this->assertSame('42501', $e->pgCode);
        }
    }

    public function test_reseller_wallet_lifecycle(): void
    {
        $o = $this->newOrder(['reseller_id' => $this->resellerId, 'reseller_profit' => 120]);
        $this->assertSame('pending', $o['reseller_profit_state']);
        $this->assertEquals(120, $this->reseller()->pending_balance);
        Writer::update('orders', ['id' => $o['id']], ['status' => 'confirmed']);
        Writer::update('orders', ['id' => $o['id']], ['status' => 'shipped', 'pickup_status' => 'picked_up', 'pickup_source' => 'staff']);
        $d = Writer::update('orders', ['id' => $o['id']], ['status' => 'delivered']);
        $this->assertSame('credited', $d['reseller_profit_state']);
        $this->assertEquals(0, $this->reseller()->pending_balance);
        $this->assertEquals(120, $this->reseller()->wallet_balance);
        $r = Writer::update('orders', ['id' => $o['id']], ['status' => 'returned']);
        $this->assertSame('void', $r['reseller_profit_state']);
        $this->assertEquals(0, $this->reseller()->wallet_balance);
        $this->assertSame('expected', $r['return_status']);
    }

    public function test_cancel_pending_voids_and_reopen_restores(): void
    {
        $o = $this->newOrder(['reseller_id' => $this->resellerId, 'reseller_profit' => 80]);
        $c = Writer::update('orders', ['id' => $o['id']], ['status' => 'cancelled']);
        $this->assertSame('void', $c['reseller_profit_state']);
        $this->assertEquals(0, $this->reseller()->pending_balance);
        $p = Writer::update('orders', ['id' => $o['id']], ['status' => 'pending']);
        $this->assertSame('pending', $p['reseller_profit_state']);
        $this->assertEquals(80, $this->reseller()->pending_balance);
    }

    public function test_hold_cleared_when_leaving_pending(): void
    {
        $o = $this->newOrder(['is_on_hold' => 1, 'hold_reason' => 'x']);
        $n = Writer::update('orders', ['id' => $o['id']], ['status' => 'confirmed']);
        $this->assertEquals(0, $n['is_on_hold']);
        $this->assertNull($n['hold_reason']);
    }

    public function test_invalid_lifecycle_value_rejected(): void
    {
        $o = $this->newOrder();
        $this->expectException(DomainException::class);
        Writer::update('orders', ['id' => $o['id']], ['pickup_status' => 'banana']);
    }

    public function test_history_tables_are_append_only(): void
    {
        $o = $this->newOrder();
        $ev = DB::table('order_events')->where('order_id', $o['id'])->first();
        $this->expectException(DomainException::class);
        Writer::update('order_events', ['id' => $ev->id], ['note' => 'tamper']);
    }

    public function test_hard_delete_rules(): void
    {
        $o = $this->newOrder();
        try {
            Writer::delete('orders', ['id' => $o['id']]);
            $this->fail('must be in trash first');
        } catch (DomainException $e) {
            $this->assertSame('42501', $e->pgCode);
        }
        Writer::update('orders', ['id' => $o['id']], ['is_deleted' => 1]);
        Writer::delete('orders', ['id' => $o['id']]);
        $this->assertSame(0, DB::table('orders')->where('id', $o['id'])->count());
        $this->assertSame(0, DB::table('order_events')->where('order_id', $o['id'])->count());
    }

    public function test_variant_stock_change_is_logged(): void
    {
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'P', 'slug' => 'p', 'price' => 10]);
        $v = Writer::insert('product_variants', ['product_id' => $p, 'stock' => 10]);
        Writer::update('product_variants', ['id' => $v['id']], ['stock' => 7]);
        $m = DB::table('inventory_movements')->where('variant_id', $v['id'])->first();
        $this->assertEquals(-3, $m->quantity);
        $this->assertEquals(10, $m->stock_before);
        $this->assertEquals(7, $m->stock_after);
    }
}
