import { describe, expect, it } from 'vitest';
import { getCategoryBranchIds, groupHomepageProducts } from '@/lib/category-products';
import type { Category, ProductWithDetails } from '@/types/database';

const category = (id: string, parent_id: string | null = null, is_active = true): Category => ({
  id, parent_id, is_active, name_en: id, slug: id, type: 'product_type',
  sort_order: 0, image_url: null, created_at: '', updated_at: '',
});
const product = (id: string, categories: Category[], is_active = true): ProductWithDetails => ({
  id, name_en: id, slug: id, categories, is_active, images: [], variants: [],
  price: 100, cost_price: null, compare_price: null, description_en: null,
  sku: null, video_url: null, is_featured: false, brand_id: null, created_at: '', updated_at: '',
});

describe('Homepage category collections', () => {
  it('includes active descendants at every depth, but not inactive branches', () => {
    const categories = [category('root'), category('child', 'root'), category('grandchild', 'child'), category('hidden', 'root', false)];
    expect([...getCategoryBranchIds(categories, 'root')]).toEqual(['root', 'child', 'grandchild']);
    expect(groupHomepageProducts(categories, [product('p', [categories[2]])])[0].total).toBe(1);
  });

  it('caps previews at ten while keeping the full count', () => {
    const root = category('root');
    const groups = groupHomepageProducts([root], Array.from({ length: 27 }, (_, i) => product(`p${i}`, [root])));
    expect(groups[0].products).toHaveLength(10);
    expect(groups[0].total).toBe(27);
  });

  it('hides empty/inactive roots and inactive products; deduplicates parent-child membership', () => {
    const root = category('root');
    const child = category('child', 'root');
    const p = product('p', [root, child]);
    const groups = groupHomepageProducts([root, child, category('empty'), category('hidden', null, false)], [p, p, product('inactive', [root], false)]);
    expect(groups).toHaveLength(1);
    expect(groups[0].products).toHaveLength(1);
  });
});