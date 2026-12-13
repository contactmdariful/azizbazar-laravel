import { describe, it, expect } from 'vitest';
import { computeOrderPnl, summarizePnl } from '@/lib/profitLoss';

const item = { id: 'i1', quantity: 1, product_price: 690, cost_price: 400 };

describe('profit & loss rules', () => {
  it('free delivery deducts the full courier charge', () => {
    const p = computeOrderPnl({ status: 'delivered', shipping_cost: 0, courier_delivery_charge: 60, order_items: [item] });
    expect(p.freeDeliveryCost).toBe(60);
    expect(p.netProfit).toBe(230);
  });
  it('customer-paid delivery is not counted as profit', () => {
    const p = computeOrderPnl({ status: 'delivered', shipping_cost: 60, courier_delivery_charge: 60, order_items: [item] });
    expect(p.netProfit).toBe(290);
  });
  it('orders not yet delivered add no realised profit', () => {
    const s = summarizePnl([{ status: 'shipped', shipping_cost: 60, courier_delivery_charge: 60, order_items: [item] }]);
    expect(s.netOrderProfit).toBe(0);
    expect(s.pendingProfit).toBe(290);
  });
  it('refused return loses delivery + return charge', () => {
    const p = computeOrderPnl({ status: 'cancelled', courier_status: 'return_initiated', shipping_cost: 60,
      courier_delivery_charge: 60, courier_return_charge: 60, order_items: [item] });
    expect(p.netProfit).toBe(-120);
  });
  it('delivery fee paid on a partial-delivery return offsets courier charges', () => {
    const p = computeOrderPnl({ status: 'returned', courier_status: 'partial_delivered', shipping_cost: 100,
      courier_delivery_charge: 60, courier_return_charge: 60, order_items: [item] });
    expect(p.netProfit).toBe(-20);
  });
  it('damaged returned item loses its cost price', () => {
    const p = computeOrderPnl({ status: 'returned', courier_delivery_charge: 60, courier_return_charge: 60,
      order_items: [item], order_returns: [{ order_return_items: [{ order_item_id: 'i1', damaged_qty: 1 }] }] });
    expect(p.netProfit).toBe(-520);
  });
  it('cancelled before pickup costs nothing', () => {
    expect(computeOrderPnl({ status: 'cancelled', order_items: [item] }).netProfit).toBe(0);
  });
});

describe('cost price fallback', () => {
  it('uses product cost when the order line saved 0', () => {
    const p = computeOrderPnl({ status: 'delivered', shipping_cost: 60, courier_delivery_charge: 60,
      order_items: [{ id: 'x', quantity: 2, product_price: 500, cost_price: 0, products: { cost_price: 300 } }] });
    expect(p.costOfGoods).toBe(600);
    expect(p.netProfit).toBe(400);
  });
});
