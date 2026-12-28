import { describe, it, expect } from 'vitest';
import { mergeStockHistory } from './stockHistory';

const move = (over: object) => ({ id: 'm', quantity: -1, action: 'order_take', stock_bucket: 'saleable', stock_before: 5, stock_after: 4, source_order_id: 'o1', note: null, created_at: '2026-01-02', ...over });

describe('mergeStockHistory', () => {
  it('adds order movements to typed adjustments, newest first, without repeating the typed ones', () => {
    const typed = { id: 'a', size: 'No Size', previous_stock: 0, new_stock: 5, adjustment: 5, reason: 'Restock', notes: null, created_at: '2026-01-01' };
    const out = mergeStockHistory([typed], [move({}), move({ id: 'manual', source_order_id: null }), move({ id: 'damaged', stock_bucket: 'damaged' })]);
    expect(out.map((e) => e.id)).toEqual(['m', 'a']);
    expect(out[0]).toMatchObject({ reason: 'Order', adjustment: -1, previous_stock: 5, new_stock: 4 });
  });
});
