import { describe, it, expect } from 'vitest';
import { isTargetedPath, pickNext, relativeTimeBn, type PurchaseNotice } from '@/lib/purchaseNotifications';

const item = (key: string): PurchaseNotice => ({ key, product_name: key, slug: key, image: null, buyer: 'একজন ক্রেতা', location: null, purchased_at: null, demo: false });

describe('purchase notification page targeting', () => {
  it('never shows on checkout, cart, payment, admin, reseller or account pages', () => {
    for (const p of ['/cart', '/checkout', '/payment-success', '/order-success', '/admin/orders', '/reseller', '/track-order', '/account']) {
      expect(isTargetedPath(p, [])).toBe(false);
    }
    expect(isTargetedPath('/cart', ['/cart'])).toBe(false);
  });
  it('shows everywhere else when no targets, and only on targeted paths otherwise', () => {
    expect(isTargetedPath('/', [])).toBe(true);
    expect(isTargetedPath('/product/abc', ['/product'])).toBe(true);
    expect(isTargetedPath('/shop', ['/product'])).toBe(false);
    expect(isTargetedPath('/shop', ['/'])).toBe(false);
  });
});

describe('purchase notification rotation', () => {
  it('shows unseen items first and never repeats the last shown item', () => {
    const items = [item('a'), item('b'), item('c')];
    expect(pickNext(items, [])?.key).toBe('a');
    expect(pickNext(items, ['a'])?.key).toBe('b');
    expect(pickNext(items, ['a', 'b', 'c'])?.key).toBe('a'); // oldest, never the last two shown
    expect(pickNext([item('a')], ['a'])?.key).toBe('a');
  });
});

describe('relative time', () => {
  it('never invents a time for demo/unknown entries', () => {
    expect(relativeTimeBn(null)).toBeNull();
  });
  it('formats verified times in Bengali', () => {
    const now = Date.parse('2026-11-03T12:00:00Z');
    expect(relativeTimeBn('2026-11-03T09:00:00Z', now)).toBe('৩ ঘণ্টা আগে');
    expect(relativeTimeBn('2026-11-01T12:00:00Z', now)).toBe('২ দিন আগে');
  });
});
