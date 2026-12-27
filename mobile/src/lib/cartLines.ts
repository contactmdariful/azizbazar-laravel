import type { Product, Variant } from './catalog.ts';

export interface CartLine { key: string; product_id: string; variant_id: string | null; quantity: number }

export const variantLabel = (v: Variant) => [v.sizes?.name, v.colors?.name].filter(Boolean).join(' / ') || 'Default';

/** Add a product (merging with the same variant) without going past its stock. */
export function addToLines(lines: CartLine[], p: Product, variantId?: string | null, quantity = 1): CartLine[] {
  const variant = variantId ? p.variants.find((v) => v.id === variantId) : p.variants.find((v) => v.stock > 0) || p.variants[0];
  const id = variant?.id ?? null;
  const max = variant ? variant.stock : 999;
  if (max <= 0) return lines;
  const found = lines.find((l) => l.product_id === p.id && l.variant_id === id);
  if (found) return lines.map((l) => (l === found ? { ...l, quantity: Math.min(max, l.quantity + quantity) } : l));
  return [...lines, { key: `${p.id}:${id ?? ''}`, product_id: p.id, variant_id: id, quantity: Math.min(max, Math.max(1, quantity)) }];
}

export interface PricedLine extends CartLine { product: Product; variant: Variant | undefined; max: number }
/** Cart lines with today's prices and stock; products no longer sold are dropped. */
export function priceLines(lines: CartLine[], products: Product[]): PricedLine[] {
  return lines.flatMap((l) => {
    const product = products.find((p) => p.id === l.product_id);
    if (!product) return [];
    const variant = product.variants.find((v) => v.id === l.variant_id);
    if (l.variant_id && !variant) return [];
    return [{ ...l, product, variant, max: variant ? variant.stock : 999 }];
  });
}

export function orderTotals(lines: PricedLine[], sale: number, packaging: number, delivery: number) {
  const cost = lines.reduce((s, l) => s + l.product.reseller_price * l.quantity, 0);
  const suggested = lines.reduce((s, l) => s + (l.product.suggested_selling_price ?? l.product.price) * l.quantity, 0);
  return { cost, suggested, minSale: cost + packaging, profit: sale - cost - packaging, collect: sale + delivery };
}
