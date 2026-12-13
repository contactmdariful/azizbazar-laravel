import { describe, it, expect } from 'vitest';
import { buildBogoRows, bogoSavings, isBogoActive } from '@/lib/bogo';

const p = { id: 'a', bogo_enabled: true, bogo_free_product_id: 'f', bogo_ends_at: null };
const free = { id: 'f', name_en: 'Gift', price: 300, cost_price: 120, is_active: true };

describe('BOGO', () => {
  it('free row quantity matches paid quantity', () => {
    const rows = buildBogoRows([{ productId: 'a', quantity: 2 }], new Map([['a', p]]), new Map([['f', free]]));
    expect(rows[0].quantity).toBe(2);
    expect(rows[0].cost_price).toBe(120);
  });
  it('expired offer is inactive', () => {
    expect(isBogoActive({ ...p, bogo_ends_at: '2020-01-01T00:00:00Z' })).toBe(false);
  });
  it('inactive free product gives no row', () => {
    const rows = buildBogoRows([{ productId: 'a', quantity: 1 }], new Map([['a', p]]), new Map([['f', { ...free, is_active: false }]]));
    expect(rows).toHaveLength(0);
  });
  it('savings math', () => {
    expect(bogoSavings(699, 300)).toEqual({ combined: 999, pay: 699, saving: 300 });
  });
});
