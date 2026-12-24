<?php

namespace Tests\Feature;

use App\Services\OrderFinance;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * DB-touching paths of OrderFinance: config() reading the admin-configurable
 * 'order_finance_config' site_settings row, and attach() batching the per-order
 * goods-cost sum across order_items in a single grouped query rather than per-row.
 */
class OrderFinanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_config_falls_back_to_defaults_when_no_site_settings_row_exists(): void
    {
        $this->assertSame(OrderFinance::DEFAULTS, OrderFinance::config());
    }

    public function test_config_reads_an_admin_saved_override(): void
    {
        DB::table('site_settings')->insert([
            'id' => (string) Str::uuid(),
            'key' => OrderFinance::CONFIG_KEY,
            'value' => json_encode(['cod_fee_percent' => 1.5, 'estimate_inside_dhaka' => 130, 'estimate_outside_dhaka' => 160]),
            'updated_at' => now(),
        ]);

        $cfg = OrderFinance::config();
        $this->assertSame(1.5, $cfg['cod_fee_percent']);
        $this->assertSame(130.0, $cfg['estimate_inside_dhaka']);
        $this->assertSame(160.0, $cfg['estimate_outside_dhaka']);
    }

    public function test_config_ignores_negative_or_non_numeric_overrides_and_keeps_the_default(): void
    {
        DB::table('site_settings')->insert([
            'id' => (string) Str::uuid(),
            'key' => OrderFinance::CONFIG_KEY,
            'value' => json_encode(['cod_fee_percent' => -5, 'estimate_inside_dhaka' => 'not-a-number']),
            'updated_at' => now(),
        ]);

        $cfg = OrderFinance::config();
        $this->assertSame(OrderFinance::DEFAULTS['cod_fee_percent'], $cfg['cod_fee_percent']);
        $this->assertSame(OrderFinance::DEFAULTS['estimate_inside_dhaka'], $cfg['estimate_inside_dhaka']);
    }

    /** order_items.order_id and orders.customer_id both carry real FKs — seed the minimal parent rows. */
    private function seedOrder(string $orderId, array $overrides = []): void
    {
        $customerId = (string) Str::uuid();
        DB::table('customers')->insert([
            'id' => $customerId, 'name' => 'Test Customer', 'phone' => '01700000000',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('orders')->insert(array_merge([
            'id' => $orderId, 'order_number' => 'TEST-' . substr($orderId, 0, 8), 'customer_id' => $customerId,
            'status' => 'confirmed', 'shipping_zone' => 'inside_dhaka', 'shipping_cost' => 0, 'subtotal' => 0, 'total' => 0,
            'customer_name' => 'Test Customer', 'customer_phone' => '01700000000', 'customer_address' => 'Dhaka',
            'created_at' => now(), 'updated_at' => now(),
        ], $overrides));
    }

    public function test_attach_sums_order_items_cost_price_times_quantity_per_order_in_one_batched_query(): void
    {
        $orderIdA = (string) Str::uuid();
        $orderIdB = (string) Str::uuid();
        $this->seedOrder($orderIdA, ['total' => 1000]);
        $this->seedOrder($orderIdB, ['total' => 500]);

        foreach ([
            ['order_id' => $orderIdA, 'cost_price' => 100, 'quantity' => 2], // 200
            ['order_id' => $orderIdA, 'cost_price' => 50, 'quantity' => 1],  // 50  -> order A total 250
            ['order_id' => $orderIdB, 'cost_price' => 30, 'quantity' => 3],  // 90  -> order B total 90
        ] as $it) {
            DB::table('order_items')->insert([
                'id' => (string) Str::uuid(),
                'order_id' => $it['order_id'],
                'product_name' => 'Test product',
                'quantity' => $it['quantity'],
                'cost_price' => $it['cost_price'],
                'created_at' => now(),
            ]);
        }

        $rows = [
            ['id' => $orderIdA, 'status' => 'confirmed', 'shipping_cost' => 0, 'total' => 1000, 'shipping_zone' => 'inside_dhaka', 'courier_delivery_charge' => null, 'courier_return_charge' => null, 'advance_payment_status' => 'not_required', 'advance_payment_amount' => 0],
            ['id' => $orderIdB, 'status' => 'confirmed', 'shipping_cost' => 0, 'total' => 500, 'shipping_zone' => 'inside_dhaka', 'courier_delivery_charge' => null, 'courier_return_charge' => null, 'advance_payment_status' => 'not_required', 'advance_payment_amount' => 0],
        ];

        $out = OrderFinance::attach($rows);

        $this->assertSame(250.0, $out[0]['money']['cost']);
        $this->assertSame(90.0, $out[1]['money']['cost']);
    }

    public function test_attach_treats_an_order_with_no_order_items_as_zero_goods_cost(): void
    {
        $orderId = (string) Str::uuid();
        $this->seedOrder($orderId, ['total' => 500]);

        $rows = [[
            'id' => $orderId, 'status' => 'confirmed', 'shipping_cost' => 0, 'total' => 500,
            'shipping_zone' => 'inside_dhaka', 'courier_delivery_charge' => null, 'courier_return_charge' => null,
            'advance_payment_status' => 'not_required', 'advance_payment_amount' => 0,
        ]];

        $out = OrderFinance::attach($rows);
        $this->assertSame(0.0, $out[0]['money']['cost']);
    }

    public function test_attach_on_an_empty_list_returns_an_empty_list(): void
    {
        $this->assertSame([], OrderFinance::attach([]));
    }
}
