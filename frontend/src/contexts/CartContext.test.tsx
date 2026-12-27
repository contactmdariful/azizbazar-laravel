import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('@/lib/metaPixel', () => ({ trackMetaEvent: vi.fn() }));
vi.mock('@/lib/trackingHub', () => ({ trackAd: vi.fn() }));
import { CartProvider, useCart } from './CartContext';

const wrapper = ({ children }: { children: ReactNode }) => <CartProvider>{children}</CartProvider>;

describe('quantity offer in the cart', () => {
  it('the price per piece follows the line quantity and never goes above the normal price', () => {
    localStorage.clear();
    const { result } = renderHook(() => useCart(), { wrapper });
    const tiers = [{ qty: 2, price: 450 }, { qty: 3, price: 400 }];
    act(() => result.current.addItem({ productId: 'p1', productName: 'Mug', price: 500, basePrice: 500, quantity: 1, tiers }));
    expect(result.current.items[0].price).toBe(500);
    act(() => result.current.addItem({ productId: 'p1', productName: 'Mug', price: 500, basePrice: 500, quantity: 1, tiers }));
    expect(result.current.items[0]).toMatchObject({ quantity: 2, price: 450 });
    act(() => result.current.updateQuantity('p1', undefined, 4));
    expect(result.current.items[0].price).toBe(400);
    expect(result.current.getCartTotal()).toBe(1600);
    act(() => result.current.updateQuantity('p1', undefined, 1));
    expect(result.current.items[0].price).toBe(500);
  });
  it('items without tiers keep their price', () => {
    localStorage.clear();
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => result.current.addItem({ productId: 'p2', productName: 'Cup', price: 300, quantity: 5 }));
    expect(result.current.getCartTotal()).toBe(1500);
  });
});
