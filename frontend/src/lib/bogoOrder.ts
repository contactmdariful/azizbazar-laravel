import { supabase } from '@/integrations/supabase/client';
import { buildBogoRows, type BogoFreeInfo, type BogoProduct } from './bogo';

/** Reads current offer settings from the database (never the cart) and returns ৳0 free order_items rows. */
export async function fetchBogoOrderRows(orderId: string, items: { productId: string; quantity: number }[]) {
  const ids = [...new Set(items.map((i) => i.productId))];
  if (!ids.length) return [];
  const { data: prods } = await supabase.from('products')
    .select('id, bogo_enabled, bogo_free_product_id, bogo_ends_at').in('id', ids);
  const pMap = new Map<string, BogoProduct>((prods ?? []).map((p: any) => [p.id, p]));
  const freeIds = [...new Set((prods ?? []).map((p: any) => p.bogo_free_product_id).filter(Boolean))];
  if (!freeIds.length) return [];
  const { data: frees } = await supabase.from('products')
    .select('id, name_en, price, cost_price, is_active').in('id', freeIds);
  const fMap = new Map<string, BogoFreeInfo>((frees ?? []).map((f: any) => [f.id, f]));
  return buildBogoRows(items, pMap, fMap).map((r) => ({
    order_id: orderId, product_id: r.product_id, product_name: r.product_name,
    product_price: 0, quantity: r.quantity, size: null, color: null, total: 0,
    cost_price: r.cost_price, is_free_gift: true,
  }));
}
