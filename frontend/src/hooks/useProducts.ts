import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ProductWithDetails } from '@/types/database';
import { sortProductImages } from '@/lib/productImages';

export const useProducts = (filters?: {
  categorySlug?: string;
  featured?: boolean;
  limit?: number;
}) => {
  return useQuery({
    queryKey: ['products', filters],
    queryFn: async () => {
      const buildQuery = () => {
      let query = supabase
        .from('products')
        // Lists skip long descriptions/specs (they made this ~2 MB); detail page loads them.
        .select(`
          id, name_en, slug, price, compare_price, cost_price, sku, video_url,
          is_active, is_featured, brand_id, created_at, updated_at, free_delivery, bogo_enabled, bogo_free_product_id, bogo_ends_at,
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
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true });

      if (filters?.featured) {
        query = query.eq('is_featured', true);
      }

      return query;
      };

      const data = [];
      const pageSize = 500;
      const fetchLimit = filters?.categorySlug ? undefined : filters?.limit;
      let offset = 0;
      while (true) {
        const size = fetchLimit ? Math.min(pageSize, fetchLimit - data.length) : pageSize;
        if (size <= 0) break;
        const { data: page, error } = await buildQuery().range(offset, offset + size - 1);
        if (error) throw error;
        data.push(...(page ?? []));
        if (!page || page.length < size) break;
        offset += size;
      }

      // Transform data to include categories properly
      const products: ProductWithDetails[] = (data || []).map((product: any) => ({
        ...product,
        images: sortProductImages(product.product_images || []),
        variants: product.product_variants || [],
        categories: product.product_categories?.map((pc: any) => pc.categories).filter(Boolean) || [],
        description_en: null,
        specifications: [],
      }));

      // Filter by category if specified
      if (filters?.categorySlug) {
        const matching = products.filter(p => 
          p.categories.some(c => c.slug === filters.categorySlug)
        );
        return filters.limit ? matching.slice(0, filters.limit) : matching;
      }

      return products;
    },
  });
};

export const useProduct = (slug: string) => {
  return useQuery({
    queryKey: ['product', slug],
    queryFn: async () => {
      const { data, error } = await supabase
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
          ),
          product_specifications (*)
        `)
        .eq('slug', slug)
        .eq('is_active', true)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      const product: ProductWithDetails = {
        ...data,
        images: sortProductImages(data.product_images || []),
        variants: data.product_variants || [],
        categories: data.product_categories?.map((pc: any) => pc.categories).filter(Boolean) || [],
        specifications: data.product_specifications || [],
      };

      return product;
    },
    enabled: !!slug,
  });
};
