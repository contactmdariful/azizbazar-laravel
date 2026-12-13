import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Category } from '@/types/database';

export interface CategoryTreeNode extends Category {
  children: CategoryTreeNode[];
}

export const useCategoryTree = () => {
  return useQuery({
    queryKey: ['category-tree'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (error) throw error;

      const categories = data as Category[];
      const parentCategories = categories.filter(c => !c.parent_id);

      return parentCategories.map(parent => ({
        ...parent,
        children: categories.filter(c => c.parent_id === parent.id),
      })) as CategoryTreeNode[];
    },
  });
};
