import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { qualifiesForFreeDelivery } from '@/lib/product-delivery';

// Read current product settings, never delivery flags from persisted cart data.
export function useProductDelivery(items: Array<{ productId: string }>, enabled = true) {
  const ids = [...new Set(items.map(item => item.productId))].sort();
  const query = useQuery({
    queryKey: ['product-delivery', ids],
    enabled: enabled && ids.length > 0,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('products')
        .select('id, free_delivery').in('id', ids).eq('is_active', true);
      if (error) throw error;
      if (!data || data.length !== ids.length) throw new Error('One or more products are unavailable');
      return data;
    },
  });
  const products = query.data ?? [];
  return {
    ...query,
    freeDelivery: qualifiesForFreeDelivery(ids, products),
    freeProductIds: new Set(products.filter(product => product.free_delivery).map(product => product.id)),
  };
}