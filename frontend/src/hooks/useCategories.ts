import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Category, CategoryType } from '@/types/database';

export const useCategories = (type?: CategoryType) => {
  return useQuery({
    queryKey: ['categories', type],
    queryFn: async () => {
      let query = supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (type) {
        query = query.eq('type', type);
      }

      const { data, error } = await query;

      if (error) throw error;
      return data as Category[];
    },
  });
};

export const useCategoriesByType = () => {
  return useQuery({
    queryKey: ['categories-grouped'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (error) throw error;

      const grouped = {
        gender: [] as Category[],
        product_type: [] as Category[],
        season: [] as Category[],
        occasion: [] as Category[],
      };

      (data as Category[]).forEach((category) => {
        if (grouped[category.type]) {
          grouped[category.type].push(category);
        }
      });

      return grouped;
    },
  });
};
