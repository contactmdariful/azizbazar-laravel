import { describe, expect, it } from 'vitest';
import { pageComparePrice, pagePrice, toEngineProduct } from '@/lib/lp/azizProduct';

const a = { id: 'a', name_en: 'Perfume', price: 600, compare_price: 800, quantity: 1, images: ['a1', 'a2'] };
const b = { id: 'b', name_en: 'Soap', price: 150, quantity: 2, display_price: 120, effective_price: 120 };

describe('page products as one engine product', () => {
  it('uses the combo price when set, otherwise adds up the page prices', () => {
    expect(pagePrice([a, b], 650)).toBe(650);
    expect(pagePrice([a, b])).toBe(600 + 240);
  });
  it('regular price is the compare prices, only when it is above the offer', () => {
    expect(pageComparePrice([a, b], 650)).toBe(800 + 300);
    expect(pageComparePrice([{ ...a, compare_price: null }], null)).toBeNull();
  });
  it('joins names and photos so {img0}/{name}/{price} show the real offer', () => {
    const p = toEngineProduct([a, b], 650);
    expect(p).toMatchObject({ name_en: 'Perfume + Soap', price: 650, compare_price: 1100 });
    expect(p.images.map((i: any) => i.image_url)).toEqual(['a1', 'a2']);
    expect(toEngineProduct([], null)).toBeNull();
  });
});
