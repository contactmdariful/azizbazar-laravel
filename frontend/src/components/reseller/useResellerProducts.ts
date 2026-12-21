import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type ResellerVariant = { id: string; stock: number; sizes: { name: string } | null; colors: { name: string } | null };

export type ResellerProduct = {
  id: string;
  name_en: string;
  description_en: string | null;
  price: number;
  reseller_price: number;
  suggested_selling_price: number | null;
  images: string[];
  variants: ResellerVariant[];
  total_stock: number;
};

export const variantLabel = (v: ResellerVariant) => [v.sizes?.name, v.colors?.name].filter(Boolean).join(' / ') || 'Default';

/**
 * Single source of truth for "what can a reseller sell, and at what price" — used by
 * the Catalog grid, the New Order product picker, and the shared cart. One query,
 * cached under one key, so both screens see the same data and don't double-fetch.
 */
export const useResellerProducts = () =>
  useQuery({
    queryKey: ['reseller-order-products'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('product_reseller_prices')
        .select('reseller_price, suggested_selling_price, products(id, name_en, description_en, price, is_active, product_images(image_url, sort_order), product_variants(id, stock, sizes(name), colors(name)))');
      if (error) throw error;
      return (data || [])
        .filter((r: any) => r.products?.is_active)
        .map((r: any): ResellerProduct => {
          const images = [...(r.products.product_images || [])].sort((a: any, b: any) => a.sort_order - b.sort_order).map((i: any) => i.image_url);
          const variants: ResellerVariant[] = r.products.product_variants || [];
          return {
            id: r.products.id,
            name_en: r.products.name_en,
            description_en: r.products.description_en,
            price: Number(r.products.price),
            reseller_price: Number(r.reseller_price),
            suggested_selling_price: r.suggested_selling_price != null ? Number(r.suggested_selling_price) : null,
            images,
            variants,
            total_stock: variants.reduce((sum, v) => sum + Number(v.stock || 0), 0),
          };
        })
        .sort((a: ResellerProduct, b: ResellerProduct) => a.name_en.localeCompare(b.name_en));
    },
  });
