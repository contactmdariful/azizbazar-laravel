import type { Category, ProductWithDetails } from '@/types/database';

export const getCategoryBranchIds = (categories: Category[], rootId: string): Set<string> => {
  const ids = new Set([rootId]);
  const pending = [rootId];
  while (pending.length > 0) {
    const parentId = pending.pop();
    for (const category of categories) {
      if (category.is_active && category.parent_id === parentId && !ids.has(category.id)) {
        ids.add(category.id);
        pending.push(category.id);
      }
    }
  }
  return ids;
};

export const groupHomepageProducts = (categories: Category[], products: ProductWithDetails[]) => {
  const activeProducts = products.filter(product => product.is_active);
  return categories
    .filter(category => category.is_active && !category.parent_id)
    .sort((a, b) => a.sort_order - b.sort_order || a.name_en.localeCompare(b.name_en))
    .map(category => {
      const ids = getCategoryBranchIds(categories, category.id);
      const seen = new Set<string>();
      const matching = activeProducts.filter(product => {
        if (seen.has(product.id) || !product.categories.some(item => ids.has(item.id))) return false;
        seen.add(product.id);
        return true;
      });
      return { category, products: matching.slice(0, 10), total: matching.length };
    })
    .filter(group => group.total > 0);
};