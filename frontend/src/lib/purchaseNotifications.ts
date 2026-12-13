// Shared rules for storefront purchase notifications (pure, unit-tested).

export interface PurchaseNotice {
  key: string;
  product_name: string;
  slug: string;
  image: string | null;
  buyer: string;
  location: string | null;
  purchased_at: string | null;
  demo: boolean;
}

export interface NoticeConfig {
  position: 'bottom-left' | 'bottom-right';
  display: number;
  delay: number;
  interval: number;
  max: number;
  pages: string[];
}

/** Pages where notifications must never appear, regardless of admin targeting. */
const BLOCKED_PREFIXES = ['/admin', '/cart', '/checkout', '/payment', '/order-success', '/login', '/account', '/reseller', '/track-order', '/invoice', '/auth'];

export const isBlockedPath = (path: string) =>
  BLOCKED_PREFIXES.some((p) => path.startsWith(p));

/** Empty target list means every allowed page; otherwise exact path or a sub-path. */
export const isTargetedPath = (path: string, targets: string[]) => {
  if (isBlockedPath(path)) return false;
  if (!targets.length) return true;
  return targets.some((t) => (t === '/' ? path === '/' : path === t || path.startsWith(t.endsWith('/') ? t : t + '/')));
};

/** Bengali relative time; null for demo/unknown times (never invent a time). */
export const relativeTimeBn = (iso: string | null, now = Date.now()): string | null => {
  if (!iso) return null;
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  const bn = (n: number) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  if (mins < 60) return 'এক ঘণ্টার মধ্যে';
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${bn(hours)} ঘণ্টা আগে`;
  return `${bn(Math.floor(hours / 24))} দিন আগে`;
};

/** Next item that wasn't shown recently; null when nothing is left to show. */
export const pickNext = (items: PurchaseNotice[], shown: string[], minGap = 3): PurchaseNotice | null => {
  if (!items.length) return null;
  const gap = Math.min(minGap, Math.max(0, items.length - 1));
  const recent = new Set(gap ? shown.slice(-gap) : []);
  const unseen = items.filter((i) => !shown.includes(i.key));
  const pool = unseen.length ? unseen : items.filter((i) => !recent.has(i.key));
  return pool[0] ?? null;
};
