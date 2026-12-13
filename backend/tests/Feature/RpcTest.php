<?php

namespace Tests\Feature;

use App\Domain\Ctx;
use App\Domain\Rpc\Rpc;
use App\Domain\Writer;
use App\Gateway\Access;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class RpcTest extends TestCase
{
    use RefreshDatabase;

    private string $staff;
    private string $cust;

    protected function setUp(): void
    {
        parent::setUp();
        $this->staff = User::create(['email' => 's@example.com', 'password' => 'x'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $this->staff, 'role' => 'super_admin']);
        $this->cust = (string) Str::uuid();
        DB::table('customers')->insert(['id' => $this->cust, 'name' => 'C', 'phone' => '019']);
    }

    private function rpc(string $fn, array $args, ?string $uid = null): array
    {
        return Rpc::call($fn, $args, new Access($uid ?? $this->staff));
    }

    private function order(array $x = []): string
    {
        Ctx::begin(new Access($this->staff));
        return Writer::insert('orders', array_merge(['order_number' => 'R-' . Str::random(5), 'customer_id' => $this->cust, 'customer_name' => 'C', 'customer_phone' => '019',
            'customer_address' => 'House 1, Dhaka', 'status' => 'pending', 'payment_status' => 'pending', 'subtotal' => 100, 'total' => 100], $x))['id'];
    }

    public function test_anonymous_cannot_call_admin_rpc(): void
    {
        $r = Rpc::call('order_lifecycle_counts', [], new Access(null));
        $this->assertSame(403, $r['status']);
        $this->assertSame('42501', $r['body']['error']['code']);
    }

    public function test_hold_and_release(): void
    {
        $id = $this->order();
        $this->assertSame(200, $this->rpc('set_order_hold', ['_order_id' => $id, '_hold' => true, '_reason' => 'call first'])['status']);
        $this->assertEquals(1, DB::table('orders')->where('id', $id)->value('is_on_hold'));
        $this->rpc('set_order_hold', ['_order_id' => $id, '_hold' => false]);
        $this->assertEquals(0, DB::table('orders')->where('id', $id)->value('is_on_hold'));
        $this->assertSame(2, DB::table('order_events')->where('order_id', $id)->whereIn('event_type', ['order_held', 'order_hold_released'])->count());
        $this->assertSame(400, $this->rpc('set_order_hold', ['_order_id' => $id, '_hold' => true, '_reason' => str_repeat('x', 501)])['status']);
    }

    public function test_fulfilment_flow_and_pickup_batch(): void
    {
        $courier = (string) Str::uuid();
        DB::table('couriers')->insert(['id' => $courier, 'name' => 'Steadfast', 'code' => 'steadfast']);
        $id = $this->order(['status' => 'confirmed']);
        $this->assertSame(200, $this->rpc('order_fulfillment_action', ['_order_id' => $id, '_action' => 'ready_to_ship'])['status']);
        $this->assertSame(200, $this->rpc('order_fulfillment_action', ['_order_id' => $id, '_action' => 'record_label', '_data' => ['tracking_code' => 'TRK123', 'courier_id' => $courier]])['status']);
        $b = $this->rpc('create_pickup_batch', ['_order_ids' => [$id], '_pickup_date' => '2026-12-20', '_courier_id' => $courier, '_rider_name' => 'Rafi']);
        $this->assertSame(200, $b['status'], json_encode($b));
        $bid = $b['body']['data'];
        $this->assertSame('requested', DB::table('orders')->where('id', $id)->value('pickup_status'));
        $h = $this->rpc('record_pickup_handover', ['_batch_id' => $bid, '_handed_order_ids' => [$id]]);
        $this->assertSame(200, $h['status'], json_encode($h));
        $o = DB::table('orders')->where('id', $id)->first();
        $this->assertSame('shipped', $o->status);
        $this->assertSame('picked_up', $o->pickup_status);
        $this->assertSame('handed_over', DB::table('pickup_batches')->where('id', $bid)->value('status'));
        $this->assertSame(0, count($this->rpc('pickup_reconciliation', [])['body']['data']));
    }

    public function test_courier_events_dedupe_and_order_of_events(): void
    {
        $id = $this->order(['status' => 'shipped', 'pickup_status' => 'picked_up', 'pickup_source' => 'staff', 'fulfillment_status' => 'label_created', 'consignment_id' => 'C1']);
        $call = fn ($raw, $norm, $at, $key) => $this->rpc('record_courier_event', ['_order_id' => $id, '_provider' => 'steadfast', '_raw_status' => $raw, '_normalized' => $norm, '_event_at' => $at, '_source' => 'webhook', '_dedupe_key' => $key, '_payload' => ['a' => 1], '_message' => 'msg']);
        $this->assertTrue($call('delivered', 'delivered', '2026-12-14T10:00:00Z', 'k1')['body']['data']);
        $this->assertFalse($call('delivered', 'delivered', '2026-12-14T10:00:00Z', 'k1')['body']['data']);
        $call('in_transit', 'in_transit', '2026-12-14T11:00:00Z', 'k2'); // must not overwrite delivered
        $this->assertSame('delivered', DB::table('orders')->where('id', $id)->value('courier_status'));
        $this->assertSame(2, DB::table('courier_tracking_events')->where('order_id', $id)->count());
        $this->assertSame(2, DB::table('order_courier_notes')->where('order_id', $id)->count());
        $this->assertSame(400, $this->rpc('record_courier_event', ['_order_id' => $id, '_provider' => 'x', '_raw_status' => 'a', '_normalized' => 'a', '_source' => 'manual', '_dedupe_key' => 'z'])['status']);
    }

    public function test_return_receive_inspect_and_settle_restocks_stock(): void
    {
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'P', 'slug' => 'p', 'price' => 10]);
        $v = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $p, 'stock' => 5]);
        $id = $this->order(['status' => 'shipped', 'pickup_status' => 'picked_up', 'pickup_source' => 'staff', 'return_status' => 'in_transit']);
        $oi = (string) Str::uuid();
        DB::table('order_items')->insert(['id' => $oi, 'order_id' => $id, 'product_id' => $p, 'product_name' => 'P', 'quantity' => 2, 'product_price' => 10, 'total' => 20]);
        $r = $this->rpc('receive_selected_order_return', ['_order_id' => $id, '_packaging_condition' => 'intact', '_note' => 'ok', '_items' => [['order_item_id' => $oi, 'quantity' => 2]]]);
        $this->assertSame(200, $r['status'], json_encode($r));
        $rid = $r['body']['data'];
        $this->assertSame('returned', DB::table('orders')->where('id', $id)->value('status'));
        $item = DB::table('order_return_items')->where('return_id', $rid)->first();
        $bad = $this->rpc('inspect_return_item', ['_item_id' => $item->id, '_data' => ['restock_qty' => 1, 'product_condition' => 'good', 'packaging_condition' => 'intact']]);
        $this->assertSame(400, $bad['status']); // quantities must add up to 2
        $ok = $this->rpc('inspect_return_item', ['_item_id' => $item->id, '_data' => ['restock_qty' => 1, 'damaged_qty' => 1, 'product_condition' => 'good', 'packaging_condition' => 'intact', 'damage_details' => 'torn', 'variant_id' => $v]]);
        $this->assertSame(200, $ok['status'], json_encode($ok));
        $this->assertSame('inspected', DB::table('orders')->where('id', $id)->value('return_status'));
        $d = $this->rpc('apply_return_disposition', ['_return_id' => $rid]);
        $this->assertSame(200, $d['status'], json_encode($d));
        $this->assertSame(1, $d['body']['data']['restocked']);
        $this->assertSame(6, (int) DB::table('product_variants')->where('id', $v)->value('stock'));
        $this->assertSame('damaged', DB::table('orders')->where('id', $id)->value('return_status'));
        $this->assertSame(2, DB::table('inventory_movements')->where('return_id', $rid)->count()); // restock + damaged, no duplicate stock_change row
        $again = $this->rpc('apply_return_disposition', ['_return_id' => $rid]);
        $this->assertTrue($again['body']['data']['already_applied']);
        $this->assertSame(6, (int) DB::table('product_variants')->where('id', $v)->value('stock'));
    }

    public function test_reseller_withdrawal_roundtrip(): void
    {
        $ru = User::create(['email' => 'r@example.com', 'password' => 'x'])->id;
        $rid = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $rid, 'user_id' => $ru, 'full_name' => 'R', 'phone' => '1', 'business_name' => 'B', 'status' => 'approved', 'wallet_balance' => 1000]);
        $acc = (string) Str::uuid();
        DB::table('reseller_payout_accounts')->insert(['id' => $acc, 'reseller_id' => $rid, 'method' => 'bkash', 'account_number' => '0171', 'account_name' => 'R']);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'min_withdraw_amount' => 200]);
        $this->assertSame(400, $this->rpc('request_reseller_withdrawal', ['_amount' => 100, '_account_id' => $acc], $ru)['status']);
        $w = $this->rpc('request_reseller_withdrawal', ['_amount' => 600, '_account_id' => $acc], $ru);
        $this->assertSame(200, $w['status'], json_encode($w));
        $this->assertEquals(400, DB::table('resellers')->where('id', $rid)->value('wallet_balance'));
        $this->assertSame(400, $this->rpc('request_reseller_withdrawal', ['_amount' => 300, '_account_id' => $acc], $ru)['status']); // pending exists
        $this->assertSame('Not allowed', $this->rpc('process_reseller_withdrawal', ['_id' => $w['body']['data'], '_action' => 'paid'], $ru)['body']['error']['message']);
        $this->assertSame(200, $this->rpc('process_reseller_withdrawal', ['_id' => $w['body']['data'], '_action' => 'rejected', '_admin_note' => 'bad number'])['status']);
        $this->assertEquals(1000, DB::table('resellers')->where('id', $rid)->value('wallet_balance'));
    }

    public function test_lists_counts_and_reports(): void
    {
        $this->order();
        $this->order(['is_on_hold' => 1]);
        $this->order(['status' => 'delivered', 'pickup_status' => 'picked_up', 'pickup_source' => 'delivery']);
        $c = $this->rpc('order_lifecycle_counts', [])['body']['data'];
        $this->assertSame(3, $c['all']);
        $this->assertSame(1, $c['pending_confirmation']);
        $this->assertSame(1, $c['on_hold']);
        $this->assertSame(1, $c['delivered']);
        $pg = $this->rpc('admin_orders_page', ['_bucket' => 'all', '_limit' => 2, '_offset' => 0])['body']['data'];
        $this->assertSame(3, $pg['total']);
        $this->assertCount(2, $pg['rows']);
        $this->assertArrayHasKey('item_quantity', $pg['rows'][0]);
        $rep = $this->rpc('courier_outcomes_report', ['_from' => '2020-01-01T00:00:00Z', '_to' => '2030-01-01T00:00:00Z']);
        $this->assertSame(200, $rep['status'], json_encode($rep));
        $this->assertSame(3, $rep['body']['data']['summary']['total']);
        $lg = $this->rpc('logistics_report', ['_from' => '2020-01-01T00:00:00Z', '_to' => '2030-01-01T00:00:00Z']);
        $this->assertSame(200, $lg['status'], json_encode($lg));
        $this->assertSame(1, $lg['body']['data']['delivered']);
    }

    public function test_public_purchase_notifications_and_district(): void
    {
        DB::table('purchase_notification_settings')->insert(['id' => true, 'enabled' => 1, 'mode' => 'real', 'position' => 'bottom-left', 'display_seconds' => 5, 'initial_delay_seconds' => 3, 'interval_seconds' => 20,
            'max_per_session' => 5, 'real_lookback_days' => 7, 'real_statuses' => json_encode(['confirmed']), 'page_targets' => json_encode(['/shop']), 'show_location' => 1]);
        $p = (string) Str::uuid();
        DB::table('products')->insert(['id' => $p, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 10, 'is_active' => 1]);
        $id = $this->order(['status' => 'confirmed']);
        DB::table('order_items')->insert(['id' => Str::uuid(), 'order_id' => $id, 'product_id' => $p, 'product_name' => 'Mug', 'quantity' => 1, 'product_price' => 10, 'total' => 10]);
        $r = Rpc::call('get_purchase_notifications', [], new Access(null));
        $this->assertSame(200, $r['status'], json_encode($r));
        $d = $r['body']['data'];
        $this->assertTrue($d['enabled']);
        $this->assertCount(1, $d['items']);
        $this->assertSame('Dhaka', $d['items'][0]['location']);
        $this->assertSame('একজন ক্রেতা', $d['items'][0]['buyer']);
    }
}
