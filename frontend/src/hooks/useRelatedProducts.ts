import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ProductWithDetails, Category } from '@/types/database';

export const useRelatedProducts = (currentProductId: string, categoryIds: string[], limit: number = 4) => {
  return useQuery({
    queryKey: ['related-products', currentProductId, categoryIds],
    queryFn: async (): Promise<ProductWithDetails[]> => {
      if (!categoryIds.length) return [];
      
      // Get products that share categories with the current product
      const { data: productCategoryData, error: pcError } = await supabase
        .from('product_categories')
        .select('product_id')
        .in('category_id', categoryIds)
        .neq('product_id', currentProductId);
      
      if (pcError) throw pcError;
      if (!productCategoryData?.length) return [];
      
      // Get unique product IDs
      const productIds = [...new Set(productCategoryData.map(pc => pc.product_id))];
      
      // Fetch the products with their details including variants
      const { data: products, error } = await supabase
        .from('products')
        .select(`
          *,
          product_images (*),
          product_variants (
            *,
            size:sizes(*),
            color:colors(*)
          ),
          product_categories (
            category_id,
            categories (*)
          )
        `)
        .in('id', productIds)
        .eq('is_active', true)
        .limit(limit * 2);
      
      if (error) throw error;
      if (!products) return [];
      
      const transformedProducts: ProductWithDetails[] = products.map((product) => ({
        ...product,
        images: product.product_images || [],
        variants: product.product_variants || [],
        categories: (product.product_categories || [])
          .map((pc: { category_id: string; categories: Category | null }) => pc.categories)
          .filter((c): c is Category => c !== null),
      }));
      
      // Shuffle and limit results
      const shuffled = transformedProducts.sort(() => Math.random() - 0.5);
      return shuffled.slice(0, limit);
    },
    enabled: !!currentProductId && categoryIds.length > 0,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
};
