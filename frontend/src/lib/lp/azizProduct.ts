/**
 * Aziz Bazar pages can carry several products with a combo price; Zabely's landing engine expects one product
 * (name, price, compare price, photos). This turns a page's products into that one product, so every widget
 * (price, price tiles, {img0} photo slots, {price}/{off} text) shows the page's real offer.
 */
export interface AzizLpProduct {
  id: string; name_en: string; slug?: string | null; price: number; compare_price?: number | null;
  quantity: number; display_price?: number | null; effective_price?: number;
  image_url?: string | null; images?: string[];
  variants?: { id: string; color: string | null; color_hex: string | null; size: string | null; stock: number }[];
}

export interface ShippingRates { inside_dhaka: number; outside_dhaka: number }
export const DEFAULT_RATES: ShippingRates = { inside_dhaka: 60, outside_dhaka: 120 };

/** Price of one set of the page's products (combo price wins). */
export function pagePrice(products: AzizLpProduct[], comboPrice?: number | null): number {
  if (comboPrice != null) return Number(comboPrice);
  return products.reduce((a, p) => a + Number(p.effective_price ?? p.display_price ?? p.price) * (p.quantity || 1), 0);
}

/** "Regular" price of one set: the products' compare prices (or their own prices) before the offer. */
export function pageComparePrice(products: AzizLpProduct[], comboPrice?: number | null): number | null {
  if (!products.length) return null;
  const regular = products.reduce((a, p) => {
    const own = Number(p.price);
    const cmp = p.compare_price != null && Number(p.compare_price) > own ? Number(p.compare_price) : own;
    return a + cmp * (p.quantity || 1);
  }, 0);
  return regular > pagePrice(products, comboPrice) ? regular : null;
}

export function toEngineProduct(products: AzizLpProduct[] | undefined, comboPrice?: number | null): any | null {
  const list = products || [];
  if (!list.length) return null;
  const images = list.flatMap((p) => (p.images?.length ? p.images : p.image_url ? [p.image_url] : [])).map((image_url) => ({ image_url }));
  const name = list.length === 1 ? list[0].name_en : list.map((p) => p.name_en).join(' + ');
  return {
    id: list[0].id, slug: list[0].slug ?? null, name_en: name,
    price: pagePrice(list, comboPrice), compare_price: pageComparePrice(list, comboPrice),
    quantity_tiers: [], images, free_shipping: false,
  };
}
