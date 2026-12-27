import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProductSearchBox from '@/components/reseller/ProductSearchBox';
import { buildCategoryFilters, inCategory, relatedProducts, searchProducts, sortProducts } from '@/components/reseller/productSearch';
import type { ResellerProduct } from '@/components/reseller/useResellerProducts';

const cat = (id: string, name: string, parent_id: string | null = null) => ({ id, name, slug: id, parent_id, sort_order: 0 });
const mk = (id: string, name: string, o: Partial<ResellerProduct> = {}): ResellerProduct => ({
  id, name_en: name, sku: null, is_featured: false, created_at: '2026-01-01', categories: [], description_en: null, price: 500,
  reseller_price: 300, suggested_selling_price: null, images: [`/${id}.jpg`], variants: [], total_stock: 5, ...o,
});
const fashion = cat('fashion', 'Fashion'); const shirts = cat('shirts', 'Shirts', 'fashion'); const kitchen = cat('kitchen', 'Kitchen');
const products = [
  mk('a', 'Blue Cotton Shirt', { categories: [shirts], reseller_price: 400, suggested_selling_price: 700 }),
  mk('b', 'Drain Cleaner Spring Pipe', { categories: [kitchen], reseller_price: 180, sku: 'DCP-1' }),
  mk('c', 'Shoe rack 5 layer', { total_stock: 0, created_at: '2026-06-01' }),
  mk('d', 'Polo Shirt', { categories: [shirts], reseller_price: 450 }),
];

afterEach(cleanup);

describe('reseller product search helpers', () => {
  it('ranks names that start with the text first and matches SKU and category', () => {
    expect(searchProducts(products, 'sh').map((p) => p.id)[0]).toBe('c');
    expect(searchProducts(products, 'shirt').map((p) => p.id)).toEqual(['a', 'd']);
    expect(searchProducts(products, 'dcp-1').map((p) => p.id)).toEqual(['b']);
    expect(searchProducts(products, 'kitchen').map((p) => p.id)).toEqual(['b']);
    expect(searchProducts(products, 'zzz')).toEqual([]);
  });

  it('builds parent categories with sub-categories and counts', () => {
    const { list, uncategorised, rootOf } = buildCategoryFilters(products, [fashion, shirts, kitchen]);
    expect(list.map((c) => [c.name, c.count])).toEqual([['Fashion', 2], ['Kitchen', 1]]);
    expect(list[0].children).toEqual([{ id: 'shirts', name: 'Shirts', count: 2 }]);
    expect(uncategorised).toBe(1);
    expect(products.filter((p) => inCategory(p, 'fashion', rootOf)).map((p) => p.id)).toEqual(['a', 'd']);
    expect(relatedProducts(products[0], products, rootOf).map((p) => p.id)).toEqual(['d']);
  });

  it('sorts by price, profit, newest and puts sold-out last by default', () => {
    expect(sortProducts(products, 'price_low').map((p) => p.id)[0]).toBe('b');
    expect(sortProducts(products, 'profit').map((p) => p.id).slice(0, 2)).toEqual(['b', 'a']);
    expect(sortProducts(products, 'newest')[0].id).toBe('c');
    expect(sortProducts(products, 'recommended').at(-1)!.id).toBe('c');
  });
});

describe('ProductSearchBox', () => {
  it('suggests products with photos from the first letters and opens one with the keyboard', () => {
    const onPick = vi.fn();
    const Wrap = () => { const [v, setV] = (require('react') as typeof import('react')).useState(''); return <ProductSearchBox value={v} onChange={setV} products={products} onPick={onPick} />; };
    render(<Wrap />);
    const box = screen.getByRole('combobox', { name: 'Search products' });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: 'po' } });
    expect(screen.getByRole('listbox', { name: 'Product suggestions' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Polo Shirt' })).toHaveAttribute('src', '/d.jpg');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith(products[3]);
  });
});
