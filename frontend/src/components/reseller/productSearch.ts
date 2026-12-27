import type { ResellerCategory, ResellerProduct } from './useResellerProducts';

const catsOf = (p: ResellerProduct) => (Array.isArray(p.categories) ? p.categories : []);

/** Lower-case, accent-free, single-spaced text for matching. Bangla letters are kept as they are. */
export const normText = (s: string | null | undefined) =>
  (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/**
 * How well a product matches what the reseller typed (0 = not a match). Every typed word must appear
 * in the name or SKU; names that start with the text come first, then names with a word starting with it.
 */
export const searchScore = (p: ResellerProduct, query: string): number => {
  const q = normText(query);
  if (!q) return 1;
  const name = normText(p.name_en);
  const hay = `${name} ${normText(p.sku)} ${catsOf(p).map((c) => normText(c.name)).join(' ')}`;
  const words = q.split(' ');
  if (!words.every((w) => hay.includes(w))) return 0;
  let score = 10;
  if (name.startsWith(q)) score += 100;
  else if (name.includes(q)) score += 60;
  if (name.split(' ').some((w) => w.startsWith(words[0]))) score += 30;
  if (words.every((w) => name.includes(w))) score += 20;
  if (normText(p.sku) === q) score += 120;
  if (p.total_stock > 0) score += 5;
  if (p.is_featured) score += 2;
  return score;
};

/** Products matching the query, best first. */
export const searchProducts = (products: ResellerProduct[], query: string, limit?: number) => {
  const out = products
    .map((p) => ({ p, s: searchScore(p, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.p.name_en.localeCompare(b.p.name_en))
    .map((x) => x.p);
  return limit ? out.slice(0, limit) : out;
};

/** The price a reseller is advised to sell at (suggested price, else the shop price). */
export const sellPrice = (p: ResellerProduct) => p.suggested_selling_price ?? p.price;
export const profitOf = (p: ResellerProduct) => Math.max(0, sellPrice(p) - p.reseller_price);

export type CategoryFilter = { id: string; name: string; count: number; children: { id: string; name: string; count: number }[] };

/**
 * Top-level categories (with their sub-categories) that hold at least one reseller product,
 * with product counts. A product in a sub-category also counts for its parent.
 */
export const buildCategoryFilters = (products: ResellerProduct[], shopCategories: ResellerCategory[] = []) => {
  const byId = new Map<string, ResellerCategory>();
  for (const c of Array.isArray(shopCategories) ? shopCategories : []) byId.set(c.id, c);
  for (const p of products) for (const c of catsOf(p)) if (!byId.has(c.id)) byId.set(c.id, c);
  const rootOf = (id: string): string => {
    let cur = byId.get(id); const seen = new Set<string>();
    while (cur?.parent_id && byId.has(cur.parent_id) && !seen.has(cur.id)) { seen.add(cur.id); cur = byId.get(cur.parent_id); }
    return cur?.id || id;
  };
  const roots = new Map<string, Set<string>>();
  const subs = new Map<string, Set<string>>();
  let uncategorised = 0;
  for (const p of products) {
    if (!catsOf(p).length) { uncategorised++; continue; }
    for (const c of catsOf(p)) {
      const r = rootOf(c.id);
      if (!roots.has(r)) roots.set(r, new Set());
      roots.get(r)!.add(p.id);
      if (r !== c.id) { if (!subs.has(c.id)) subs.set(c.id, new Set()); subs.get(c.id)!.add(p.id); }
    }
  }
  const order = (a: { id: string; name: string }, b: { id: string; name: string }) =>
    (byId.get(a.id)?.sort_order ?? 0) - (byId.get(b.id)?.sort_order ?? 0) || a.name.localeCompare(b.name);
  const list: CategoryFilter[] = [...roots.entries()].map(([id, ids]) => ({
    id, name: byId.get(id)?.name || 'Category', count: ids.size,
    children: [...subs.entries()].filter(([sid]) => rootOf(sid) === id)
      .map(([sid, sids]) => ({ id: sid, name: byId.get(sid)?.name || 'Category', count: sids.size })).sort(order),
  })).sort(order);
  return { list, uncategorised, rootOf };
};

export const UNCATEGORISED = '__none__';

/** Is the product in this category (or one of its sub-categories)? */
export const inCategory = (p: ResellerProduct, catId: string, rootOf: (id: string) => string) => {
  if (catId === UNCATEGORISED) return catsOf(p).length === 0;
  return catsOf(p).some((c) => c.id === catId || rootOf(c.id) === catId || c.parent_id === catId);
};

/** Other products a reseller could sell alongside this one: same category first, then same parent, in stock first. */
export const relatedProducts = (p: ResellerProduct, products: ResellerProduct[], rootOf: (id: string) => string, limit = 8) => {
  const ids = new Set(catsOf(p).map((c) => c.id));
  const rootIds = new Set(catsOf(p).map((c) => rootOf(c.id)));
  return products
    .filter((x) => x.id !== p.id)
    .map((x) => {
      let s = 0;
      for (const c of catsOf(x)) { if (ids.has(c.id)) s += 10; else if (rootIds.has(rootOf(c.id))) s += 4; }
      if (x.total_stock > 0) s += 2;
      s -= Math.min(2, Math.abs(x.reseller_price - p.reseller_price) / Math.max(1, p.reseller_price));
      return { x, s };
    })
    .filter((r) => r.s > 2)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.x);
};

export type SortKey = 'recommended' | 'newest' | 'price_low' | 'price_high' | 'profit' | 'stock';
export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recommended', label: 'Recommended' },
  { key: 'newest', label: 'Newest first' },
  { key: 'price_low', label: 'Price: low to high' },
  { key: 'price_high', label: 'Price: high to low' },
  { key: 'profit', label: 'Highest profit' },
  { key: 'stock', label: 'Most stock' },
];

export const sortProducts = (list: ResellerProduct[], key: SortKey) => {
  const a = [...list];
  const byName = (x: ResellerProduct, y: ResellerProduct) => x.name_en.localeCompare(y.name_en);
  switch (key) {
    case 'newest': return a.sort((x, y) => (y.created_at || '').localeCompare(x.created_at || '') || byName(x, y));
    case 'price_low': return a.sort((x, y) => x.reseller_price - y.reseller_price || byName(x, y));
    case 'price_high': return a.sort((x, y) => y.reseller_price - x.reseller_price || byName(x, y));
    case 'profit': return a.sort((x, y) => profitOf(y) - profitOf(x) || byName(x, y));
    case 'stock': return a.sort((x, y) => y.total_stock - x.total_stock || byName(x, y));
    default: return a.sort((x, y) => Number(y.total_stock > 0) - Number(x.total_stock > 0) || Number(y.is_featured) - Number(x.is_featured) || byName(x, y));
  }
};
