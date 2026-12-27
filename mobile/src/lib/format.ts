/** Money, dates and phone numbers, the same way the website shows them (Bangladesh time). */
export const tk = (v: number | string | null | undefined) => {
  const n = Number(v || 0);
  const [i, d] = Math.abs(n).toFixed(2).split('.');
  const head = i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + i.slice(-3) : i;
  return `${n < 0 ? '−' : ''}৳${head}${d === '00' ? '' : '.' + d}`;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function toDate(ts: string | null | undefined): Date | null {
  if (!ts) return null;
  const s = ts.includes('T') || ts.endsWith('Z') ? ts : ts.replace(' ', 'T') + 'Z';
  const t = new Date(s);
  return Number.isNaN(t.getTime()) ? null : t;
}
/** Bangladesh is UTC+6 all year, so no timezone database is needed. */
const dhaka = (d: Date) => new Date(d.getTime() + 6 * 3600_000);
export function shortDate(ts: string | null | undefined, withTime = false): string {
  const t = toDate(ts);
  if (!t) return '—';
  const d = dhaka(t);
  const day = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  if (!withTime) return `${day} ${d.getUTCFullYear()}`;
  const h = d.getUTCHours();
  return `${day}, ${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
export const dhakaHour = (now = new Date()) => dhaka(now).getUTCHours();
export const isoDay = (d: Date) => dhaka(d).toISOString().slice(0, 10);

export function localPhone(p: string | null | undefined): string {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 10 ? `0${d.slice(-10)}` : String(p || '');
}
/** Digits typed into a phone box; accepts Bangla digits and a pasted +880 number. */
export function cleanPhone(input: string): string {
  let d = input.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6)).replace(/\D/g, '');
  if (d.startsWith('880')) d = d.slice(2);
  return d.slice(0, 11);
}
export const cleanNumber = (input: string) => input.replace(/[০-৯]/g, (c) => String(c.charCodeAt(0) - 0x09e6)).replace(/[^\d.]/g, '');
export const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
export const stripHtml = (s: string | null | undefined) => String(s || '').replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();

/** Server times are UTC, written with or without a zone. */
export const parseDay = (ts: string) => new Date(/[TZ]/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z');
