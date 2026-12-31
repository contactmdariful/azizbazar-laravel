/** The shop's money rules, the same as the website's (frontend/src/lib) so both work out the same totals. */
export type Zone = 'inside_dhaka' | 'outside_dhaka';
export interface Tier { qty: number; price: number }

export function tiersOf(raw: unknown): Tier[] {
  if (!Array.isArray(raw)) return [];
  const byQty = new Map<number, Tier>();
  for (const t of raw) {
    const qty = Math.trunc(Number((t as Tier)?.qty));
    const price = Math.round(Number((t as Tier)?.price) * 100) / 100;
    if (qty >= 2 && qty <= 100 && price > 0) byQty.set(qty, { qty, price });
  }
  return [...byQty.values()].sort((a, b) => a.qty - b.qty);
}
export function unitPrice(base: number, tiers: unknown, qty: number): number {
  let unit = base;
  for (const t of tiersOf(tiers)) if (qty >= t.qty && t.price < unit) unit = t.price;
  return unit;
}
export function isBogoActive(p: { bogo_enabled?: boolean | null; bogo_free_product_id?: string | null; bogo_ends_at?: string | null } | null | undefined, now = new Date()): boolean {
  if (!p?.bogo_enabled || !p.bogo_free_product_id) return false;
  return !(p.bogo_ends_at && new Date(p.bogo_ends_at).getTime() <= now.getTime());
}
/** Free only when every product in the cart is marked free delivery. */
export function allFreeDelivery(ids: string[], products: { id: string; free_delivery?: boolean | null }[]): boolean {
  const flags = new Map(products.map((p) => [p.id, !!p.free_delivery]));
  return ids.length > 0 && ids.every((id) => flags.get(id) === true);
}
export function deliveryCost(zone: Zone | null, rates: Partial<Record<Zone, number>> | undefined, free: boolean): number {
  if (!zone || free) return 0;
  return rates?.[zone] ?? (zone === 'inside_dhaka' ? 60 : 120);
}
export const PHONE = /^(?:\+?880|0)?1[3-9]\d{8}$/;
/** 8801XXXXXXXXX, as orders store it. */
export function fullPhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  return d.startsWith('880') ? d : d.startsWith('0') ? `880${d.slice(1)}` : `880${d}`;
}
/** The login name the website uses for a customer: the digits as typed. */
export const loginEmail = (phone: string) => `${phone.replace(/\D/g, '')}@customer.local`;

export interface AdvanceRule { is_enabled?: boolean; threshold_percentage?: number; payment_type?: 'shipping' | 'full' }
export function advanceDue(
  rule: AdvanceRule | undefined, gatewayOn: boolean, rating: { rating: number; totalDeliveries: number } | null, shipping: number, total: number,
): number {
  if (!rule?.is_enabled || !gatewayOn || !rating || rating.totalDeliveries === 0) return 0;
  if (rule.payment_type !== 'full' && shipping <= 0) return 0;
  if (rating.rating >= (rule.threshold_percentage || 60)) return 0;
  return rule.payment_type === 'full' ? total : shipping;
}

export interface Category { id: string; name_en: string; slug: string; parent_id?: string | null; image_url?: string | null; sort_order?: number; type?: string }
/** A category and everything under it. */
export function branchIds(categories: Category[], rootId: string): Set<string> {
  const ids = new Set([rootId]);
  const pending = [rootId];
  while (pending.length) {
    const parent = pending.pop();
    for (const c of categories) if (c.parent_id === parent && !ids.has(c.id)) { ids.add(c.id); pending.push(c.id); }
  }
  return ids;
}
