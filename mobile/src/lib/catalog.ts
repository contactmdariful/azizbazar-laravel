/** What a reseller can sell and at what price — the same query and sorting as the website's Products page. */
export interface Variant { id: string; stock: number; sizes: { name: string } | null; colors: { name: string } | null }
export interface Category { id: string; name: string; parent_id: string | null; sort_order: number }
export interface Product {
  id: string; name_en: string; sku: string | null; is_featured: boolean; created_at: string; categories: Category[]; description_en: string | null;
  price: number; reseller_price: number; suggested_selling_price: number | null; images: string[]; variants: Variant[]; total_stock: number;
}

export const PRODUCT_SELECT = 'reseller_price, suggested_selling_price, products(id, name_en, sku, is_featured, created_at, description_en, price, is_active, product_categories(categories(id, name_en, slug, parent_id, sort_order, is_active)), product_images(image_url, sort_order), product_variants(id, stock, sizes(name), colors(name)))';

export function toProducts(rows: any[]): Product[] {
  return (rows || [])
    .filter((r) => r.products?.is_active)
    .map((r): Product => {
      const variants: Variant[] = (r.products.product_variants || []).map((v: any) => ({ ...v, stock: Number(v.stock || 0) }));
      return {
        id: r.products.id, name_en: r.products.name_en, sku: r.products.sku ?? null, is_featured: !!r.products.is_featured, created_at: r.products.created_at || '',
        categories: (r.products.product_categories || []).map((pc: any) => pc?.categories).filter((c: any) => c && c.is_active !== false && c.is_active !== 0)
          .map((c: any): Category => ({ id: c.id, name: c.name_en, parent_id: c.parent_id ?? null, sort_order: Number(c.sort_order || 0) })),
        description_en: r.products.description_en, price: Number(r.products.price), reseller_price: Number(r.reseller_price),
        suggested_selling_price: r.suggested_selling_price != null ? Number(r.suggested_selling_price) : null,
        images: [...(r.products.product_images || [])].sort((a: any, b: any) => a.sort_order - b.sort_order).map((i: any) => i.image_url),
        variants, total_stock: variants.reduce((s, v) => s + v.stock, 0),
      };
    })
    .sort((a, b) => a.name_en.localeCompare(b.name_en));
}

export const profitOf = (p: Product) => (p.suggested_selling_price ?? p.price) - p.reseller_price;

export type SortKey = 'recommended' | 'new' | 'price_low' | 'price_high' | 'profit';
export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recommended', label: 'Recommended' }, { key: 'new', label: 'Newest' }, { key: 'profit', label: 'Most profit' },
  { key: 'price_low', label: 'Price: low to high' }, { key: 'price_high', label: 'Price: high to low' },
];
export function sortProducts(list: Product[], key: SortKey): Product[] {
  const stocked = (p: Product) => (p.total_stock > 0 ? 0 : 1);
  return [...list].sort((a, b) => {
    if (stocked(a) !== stocked(b)) return stocked(a) - stocked(b);
    if (key === 'new') return b.created_at.localeCompare(a.created_at);
    if (key === 'price_low') return a.reseller_price - b.reseller_price;
    if (key === 'price_high') return b.reseller_price - a.reseller_price;
    if (key === 'profit') return profitOf(b) - profitOf(a);
    return Number(b.is_featured) - Number(a.is_featured) || b.created_at.localeCompare(a.created_at);
  });
}

/** Every typed word must appear in the name, code or category; matches at the start of the name come first. */
export function searchProducts(list: Product[], text: string): Product[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const score = (p: Product) => {
    const name = p.name_en.toLowerCase();
    const all = `${name} ${(p.sku || '').toLowerCase()} ${p.categories.map((c) => c.name.toLowerCase()).join(' ')}`;
    if (!words.every((w) => all.includes(w))) return -1;
    return words.reduce((s, w) => s + (name.startsWith(w) ? 3 : name.includes(w) ? 2 : 1), 0);
  };
  return list.map((p) => [score(p), p] as const).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]).map(([, p]) => p);
}

export function categoriesOf(list: Product[]): { id: string; name: string; count: number }[] {
  const map = new Map<string, { id: string; name: string; count: number; sort: number }>();
  for (const p of list) for (const c of p.categories) {
    const x = map.get(c.id) ?? { id: c.id, name: c.name, count: 0, sort: c.sort_order };
    x.count++; map.set(c.id, x);
  }
  return [...map.values()].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
}

export function related(p: Product, all: Product[], limit = 8): Product[] {
  const mine = new Set(p.categories.map((c) => c.id));
  return sortProducts(all.filter((x) => x.id !== p.id && x.total_stock > 0 && x.categories.some((c) => mine.has(c.id))), 'recommended').slice(0, limit);
}
