export interface BogoProduct {
  id: string;
  bogo_enabled?: boolean | null;
  bogo_free_product_id?: string | null;
  bogo_ends_at?: string | null;
}

export interface BogoFreeInfo {
  id: string;
  name_en: string;
  price: number;
  cost_price?: number | null;
  is_active?: boolean | null;
}

/** BOGO is active when switched on, a free product is set and the end date (if any) hasn't passed. */
export function isBogoActive(p: BogoProduct | null | undefined, now: Date = new Date()): boolean {
  if (!p?.bogo_enabled || !p.bogo_free_product_id) return false;
  if (p.bogo_ends_at && new Date(p.bogo_ends_at).getTime() <= now.getTime()) return false;
  return true;
}

/** Comparison values for "both together" vs what the customer pays. */
export function bogoSavings(paidPrice: number, freePrice: number, quantity = 1) {
  const combined = (paidPrice + freePrice) * quantity;
  const pay = paidPrice * quantity;
  return { combined, pay, saving: combined - pay };
}

interface CartLike { productId: string; quantity: number; }

/** Free ৳0 order rows: one per paid line with an active offer and an active free product; qty = paid qty. */
export function buildBogoRows<T extends CartLike>(
  items: T[],
  products: Map<string, BogoProduct>,
  freeProducts: Map<string, BogoFreeInfo>,
  now: Date = new Date(),
) {
  const rows: { forProductId: string; product_id: string; product_name: string; quantity: number; cost_price: number }[] = [];
  for (const item of items) {
    const p = products.get(item.productId);
    if (!isBogoActive(p, now)) continue;
    const free = freeProducts.get(p!.bogo_free_product_id!);
    if (!free || free.is_active === false) continue;
    rows.push({
      forProductId: item.productId,
      product_id: free.id,
      product_name: `${free.name_en} (ফ্রি)`,
      quantity: item.quantity,
      cost_price: Number(free.cost_price) || 0,
    });
  }
  return rows;
}
