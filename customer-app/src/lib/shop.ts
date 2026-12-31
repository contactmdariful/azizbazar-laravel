/** Everything the shop screens read. */
import { useQuery } from '@tanstack/react-query';
import { db } from './api';
import type { AdvanceRule, Category, Zone } from './rules';

export interface Variant { id: string; stock: number; color?: { name: string; hex_code?: string | null } | null }
export interface Product {
  id: string; name_en: string; slug: string; price: number; compare_price?: number | null; video_url?: string | null;
  is_featured?: boolean; created_at: string; free_delivery?: boolean; quantity_tiers?: unknown; bogo_enabled?: boolean; bogo_free_product_id?: string | null; bogo_ends_at?: string | null;
  images: string[]; variants: Variant[]; categoryIds: string[];
}
export interface ProductFull extends Product {
  description: string; specs: { spec_key: string; spec_value: string }[];
  short_description?: string | null; highlights?: string[] | null; offer_ends_at?: string | null;
  warranty_text?: string | null; warranty_terms?: string | null; faqs?: { q: string; a: string }[] | null; cross_sell_ids?: string[] | null;
}

const LIST = 'id, name_en, slug, price, compare_price, video_url, is_featured, created_at, free_delivery, quantity_tiers, bogo_enabled, bogo_free_product_id, bogo_ends_at, product_images (*), product_variants (*, color:colors(*)), product_categories (category_id)';

const shape = (p: any): Product => ({
  ...p, price: Number(p.price), compare_price: p.compare_price ? Number(p.compare_price) : null,
  images: [...(p.product_images ?? [])].sort((a: any, b: any) => a.sort_order - b.sort_order).map((i: any) => i.image_url),
  variants: (p.product_variants ?? []).map((v: any) => ({ id: v.id, stock: Number(v.stock) || 0, color: v.color })),
  categoryIds: (p.product_categories ?? []).map((c: any) => c.category_id),
});

/** Stock comes only from inventory variants, the same rule as the website. */
export const stockOf = (p: Product, color?: string) => p.variants.filter((v) => !color || v.color?.name === color).reduce((n, v) => n + v.stock, 0);
export const colorsOf = (p: Product) => {
  const seen = new Map<string, string | undefined>();
  for (const v of p.variants) if (v.color?.name) seen.set(v.color.name, v.color.hex_code ?? undefined);
  return [...seen].map(([name, hex]) => ({ name, hex }));
};

export const useProducts = () => useQuery({
  queryKey: ['products'],
  queryFn: async () => {
    const all: any[] = [];
    for (let from = 0; ; from += 500) {
      const page = await db<any[]>({ table: 'products', select: LIST, eq: { is_active: true }, order: [['created_at', false], ['id', true]], range: [from, from + 499] });
      all.push(...(page ?? []));
      if (!page || page.length < 500) break;
    }
    return all.map(shape);
  },
});

export const useProduct = (slug: string) => useQuery({
  queryKey: ['product', slug],
  queryFn: async (): Promise<ProductFull | null> => {
    const d = await db<any>({ table: 'products', select: '*, product_images (*), product_variants (*, color:colors(*)), product_categories (category_id), product_specifications (*)', eq: { slug, is_active: true }, single: true });
    if (!d) return null;
    return { ...shape(d), description: d.description_html || d.description_en || '', specs: d.product_specifications ?? [] };
  },
});

export const useCategories = () => useQuery({
  queryKey: ['categories'],
  queryFn: () => db<Category[]>({ table: 'categories', eq: { is_active: true }, order: [['sort_order', true]] }),
});

export const useBanners = () => useQuery({
  queryKey: ['banners'],
  queryFn: () => db<{ id: string; image_url: string; link_url?: string | null; title_en?: string | null }[]>({ table: 'banners', eq: { is_active: true }, order: [['sort_order', true]] }),
});

export interface Settings {
  shipping_rates?: Record<Zone, number>;
  site_info?: { name_en?: string; phone?: string; email?: string; address?: string };
  advance_payment_config?: AdvanceRule;
  payment_gateway?: { is_enabled?: boolean };
  announcement_bar?: { text?: string; is_active?: boolean };
  purchase_info?: { cash_on_delivery?: boolean; check_before_pay?: boolean; delivery_days_dhaka?: string; delivery_days_outside?: string; return_policy?: string };
}
export const useSettings = () => useQuery({
  queryKey: ['settings'],
  queryFn: async () => {
    const rows = await db<{ key: string; value: any }[]>({ table: 'site_settings', in: { key: ['shipping_rates', 'site_info', 'advance_payment_config', 'payment_gateway', 'announcement_bar', 'purchase_info'] } });
    return Object.fromEntries((rows ?? []).map((r) => [r.key, r.value])) as Settings;
  },
});

export const useContact = () => useQuery({
  queryKey: ['contact'],
  queryFn: async () => (await db<{ contact_phone?: string; contact_email?: string; contact_address?: string; whatsapp_number?: string }[]>({ table: 'footer_settings', limit: 1 }))?.[0] ?? null,
});

export interface Review { id: string; customer_name: string; rating: number; review_text?: string | null; created_at: string }
export const useReviews = (productId?: string) => useQuery({
  queryKey: ['reviews', productId], enabled: !!productId,
  queryFn: () => db<Review[]>({ table: 'product_reviews', select: 'id, customer_name, rating, review_text, created_at', eq: { product_id: productId, is_approved: true }, order: [['created_at', false]] }),
});

export interface OrderItem { id: string; product_name: string; quantity: number; product_price: number; total: number; color?: string | null; size?: string | null; image_url?: string | null }
export interface Order {
  id: string; order_number: string; status: string; created_at: string; subtotal: number; shipping_cost: number; total: number; discount_amount?: number | null;
  customer_name: string; customer_phone: string; customer_address: string; advance_payment_status?: string; advance_payment_amount?: number; items: OrderItem[];
}
