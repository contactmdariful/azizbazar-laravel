import { describe, it, expect } from 'vitest';
import { buildShippingLabelHtml, codAmount } from '@/lib/shippingLabel';

const base = {
  orderNumber: 'ORD-1', customerName: 'A', customerPhone: '017', customerAddress: 'Dhaka',
  items: [{ name: 'X', quantity: 1 }], subtotal: 100, total: 160, storeName: 'Aziz Bazar',
};

describe('shipping label', () => {
  it('COD subtracts paid advance', () => expect(codAmount(2370, 200)).toBe(2170));
  it('COD never negative', () => expect(codAmount(100, 500)).toBe(0));
  it('page size is 2in x 2.2in', () => expect(buildShippingLabelHtml(base)).toContain('size: 2in 2.2in'));
  it('uses logo instead of store name when logo exists', () => {
    const html = buildShippingLabelHtml({ ...base, logoUrl: 'https://x/l.png' });
    expect(html).not.toContain('class="brand"');
    expect(html).toContain('class="logo"');
  });
  it('shows store name when no logo', () => expect(buildShippingLabelHtml(base)).toContain('<div class="brand">Aziz Bazar</div>'));
});
