<?php

namespace Tests\Unit;

use App\Services\OrderFinance;
use Tests\TestCase;

/**
 * Pure unit tests for OrderFinance::compute() — the Money & profit breakdown used by the
 * admin Orders list (Dec 2026 Zabely-UI-parity pass). No DB needed: compute() takes an
 * already-loaded order row + a pre-summed goods cost + config, so these run fast and
 * pin down every status branch (delivered/pipeline/returned/cancelled) plus the
 * known-vs-estimated courier charge and the Dhaka/outside-Dhaka estimate split.
 */
class OrderFinanceTest extends TestCase
{
    private array $cfg = ['cod_fee_percent' => 1.0, 'estimate_inside_dhaka' => 120.0, 'estimate_outside_dhaka' => 150.0];

    private function order(array $overrides = []): array
    {
        return array_merge([
            'status' => 'confirmed',
            'shipping_cost' => 70.0,
            'total' => 1070.0,
            'shipping_zone' => 'inside_dhaka',
            'courier_delivery_charge' => null,
            'courier_return_charge' => null,
            'advance_payment_status' => 'not_required',
            'advance_payment_amount' => 0,
        ], $overrides);
    }

    public function test_pipeline_order_uses_full_profit_formula_and_is_marked_expected(): void
    {
        $m = OrderFinance::compute($this->order(), 300.0, $this->cfg);

        $this->assertSame(1000.0, $m['items']); // total(1070) - shipping(70)
        $this->assertSame(70.0, $m['delivery']);
        $this->assertSame(300.0, $m['cost']);
        $this->assertSame(120.0, $m['courier']); // inside-Dhaka estimate, no real charge recorded yet
        $this->assertTrue($m['courier_estimated']);
        // cod_fee = 1% of (cash - courier) = 1% of (1070 - 120) = 9.50
        $this->assertSame(9.5, $m['cod_fee']);
        // profit = items + delivery - cost - courier - cod_fee = 1000 + 70 - 300 - 120 - 9.5
        $this->assertSame(640.5, $m['profit']);
        $this->assertTrue($m['expected']);
    }

    public function test_delivered_order_uses_the_real_recorded_courier_charge_not_the_estimate(): void
    {
        $m = OrderFinance::compute($this->order(['status' => 'delivered', 'courier_delivery_charge' => 90.0]), 300.0, $this->cfg);

        $this->assertFalse($m['courier_estimated']);
        $this->assertSame(90.0, $m['courier']);
        $this->assertFalse($m['expected']);
        // cod_fee = 1% of (1070 - 90) = 9.80
        $this->assertSame(9.8, $m['cod_fee']);
        $this->assertSame(1000.0 + 70.0 - 300.0 - 90.0 - 9.8, $m['profit']);
    }

    public function test_outside_dhaka_pipeline_order_uses_the_outside_dhaka_estimate(): void
    {
        $m = OrderFinance::compute($this->order(['shipping_zone' => 'outside_dhaka']), 300.0, $this->cfg);

        $this->assertSame(150.0, $m['courier']);
        $this->assertTrue($m['courier_estimated']);
    }

    public function test_returned_order_profit_is_just_the_negative_courier_charge(): void
    {
        $m = OrderFinance::compute($this->order(['status' => 'returned', 'courier_return_charge' => 150.0]), 300.0, $this->cfg);

        $this->assertFalse($m['courier_estimated']); // real return charge was recorded
        $this->assertSame(150.0, $m['courier']);
        $this->assertSame(0.0, $m['cod_fee']); // nothing was collected on a return
        $this->assertSame(-150.0, $m['profit']);
        $this->assertFalse($m['expected']);
    }

    public function test_returned_order_without_a_recorded_return_charge_falls_back_to_the_zone_estimate(): void
    {
        $m = OrderFinance::compute($this->order(['status' => 'returned']), 300.0, $this->cfg);

        $this->assertTrue($m['courier_estimated']);
        $this->assertSame(120.0, $m['courier']); // inside-Dhaka estimate
        $this->assertSame(-120.0, $m['profit']);
    }

    public function test_cancelled_and_abandoned_orders_have_no_profit_no_courier_and_no_cod_fee(): void
    {
        foreach (['cancelled', 'abandoned'] as $status) {
            $m = OrderFinance::compute($this->order(['status' => $status]), 300.0, $this->cfg);

            $this->assertNull($m['profit'], "profit should be null for {$status}");
            $this->assertSame(0.0, $m['courier']);
            $this->assertSame(0.0, $m['cod_fee']);
            $this->assertFalse($m['courier_estimated']);
            $this->assertFalse($m['expected']);
        }
    }

    public function test_a_paid_advance_reduces_the_cash_collected_on_delivery_and_so_the_cod_fee(): void
    {
        $withoutAdvance = OrderFinance::compute($this->order(['status' => 'delivered', 'courier_delivery_charge' => 90.0]), 300.0, $this->cfg);
        $withAdvance = OrderFinance::compute($this->order([
            'status' => 'delivered', 'courier_delivery_charge' => 90.0,
            'advance_payment_status' => 'paid', 'advance_payment_amount' => 500.0,
        ]), 300.0, $this->cfg);

        // cash = total - advance = 1070 - 500 = 570; cod_fee = 1% of (570 - 90) = 4.80
        $this->assertSame(4.8, $withAdvance['cod_fee']);
        $this->assertLessThan($withoutAdvance['cod_fee'], $withAdvance['cod_fee']);
        // Profit itself is unaffected by who paid what — only the COD-fee estimate shrinks.
        $this->assertSame($withoutAdvance['profit'] + ($withoutAdvance['cod_fee'] - $withAdvance['cod_fee']), $withAdvance['profit']);
    }

    public function test_custom_config_values_are_honored(): void
    {
        $cfg = ['cod_fee_percent' => 2.0, 'estimate_inside_dhaka' => 100.0, 'estimate_outside_dhaka' => 200.0];
        $m = OrderFinance::compute($this->order(), 300.0, $cfg);

        $this->assertSame(100.0, $m['courier']);
        // cod_fee = 2% of (1070 - 100) = 19.40
        $this->assertSame(19.4, $m['cod_fee']);
    }
}
