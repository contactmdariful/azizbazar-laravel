import { describe, expect, it } from 'vitest';
import { deliveryCost, qualifiesForFreeDelivery } from '@/lib/product-delivery';

describe('Product delivery', () => {
  const products = [{ id: 'free', free_delivery: true }, { id: 'paid', free_delivery: false }];
  it('waives delivery only when every product qualifies', () => {
    expect(qualifiesForFreeDelivery(['free', 'free'], products)).toBe(true);
    expect(qualifiesForFreeDelivery(['free', 'paid'], products)).toBe(false);
    expect(qualifiesForFreeDelivery([], products)).toBe(false);
    expect(qualifiesForFreeDelivery(['missing'], products)).toBe(false);
    expect(qualifiesForFreeDelivery(['free'], [{ id: 'free', free_delivery: false }])).toBe(false);
  });
  it('waives both zones and preserves configured zero rates and defaults', () => {
    expect(deliveryCost('inside_dhaka', undefined, true)).toBe(0);
    expect(deliveryCost('outside_dhaka', undefined, true)).toBe(0);
    expect(deliveryCost('outside_dhaka', undefined, false)).toBe(120);
    expect(deliveryCost('inside_dhaka', { inside_dhaka: 80 }, false)).toBe(80);
    expect(deliveryCost('inside_dhaka', { inside_dhaka: 0 }, false)).toBe(0);
    expect(deliveryCost(null, undefined, false)).toBe(0);
  });
});