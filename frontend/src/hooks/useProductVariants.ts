import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Size } from './useSizes';
import { Color } from './useColors';
import { planVariantSync } from '@/lib/variantSync';

export interface ProductVariant {
  id: string;
  product_id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
  sku_suffix: string | null;
  created_at: string;
  // Joined data
  size?: Size;
  color?: Color;
}

export interface ProductVariantWithDetails extends ProductVariant {
  size: Size | null;
  color: Color | null;
}

export const useProductVariants = (productId: string) => {
  return useQuery({
    queryKey: ['product-variants', productId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select(`
          *,
          size:sizes(*),
          color:colors(*)
        `)
        .eq('product_id', productId);
      if (error) throw error;
      return data as ProductVariantWithDetails[];
    },
    enabled: !!productId,
  });
};

export const useSaveProductVariants = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ 
      productId, 
      variants 
    }: { 
      productId: string; 
      variants: Array<{ size_id: string | null; color_id: string | null; stock: number }> 
    }) => {
      // Sync variants in place: existing rows keep their IDs because stock history,
      // returns and adjustments reference them (deleting them violates foreign keys).
      const { data: existing, error: loadError } = await supabase
        .from('product_variants')
        .select('id, size_id, color_id, stock')
        .eq('product_id', productId);
      if (loadError) throw loadError;

      const plan = planVariantSync(existing || [], variants);

      for (const u of plan.updates) {
        const { error } = await supabase.from('product_variants').update({ stock: u.stock }).eq('id', u.id);
        if (error) throw error;
      }

      if (plan.inserts.length > 0) {
        const { error } = await supabase
          .from('product_variants')
          .insert(plan.inserts.map(v => ({ product_id: productId, ...v })));
        if (error) throw error;
      }

      // Remove variants no longer offered; ones with history are kept at zero stock instead.
      for (const id of plan.obsolete) {
        const { error } = await supabase.from('product_variants').delete().eq('id', id);
        if (error) {
          if (error.code !== '23503') throw error;
          const { error: zeroError } = await supabase.from('product_variants').update({ stock: 0 }).eq('id', id);
          if (zeroError) throw zeroError;
        }
      }
    },
    onSuccess: (_, { productId }) => {
      queryClient.invalidateQueries({ queryKey: ['product-variants', productId] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
    },
  });
};

// Get stock for a specific size-color combination
export const getVariantStock = (
  variants: ProductVariantWithDetails[],
  sizeName: string | null,
  colorName: string | null
): number => {
  const variant = variants.find(v => {
    const sizeMatch = sizeName === null 
      ? v.size_id === null 
      : v.size?.name === sizeName;
    const colorMatch = colorName === null 
      ? v.color_id === null 
      : v.color?.name === colorName;
    return sizeMatch && colorMatch;
  });
  return variant?.stock || 0;
};
