/**
 * Small helpers the Zabely landing engine (Render, Inspector, fields) relies on, kept in one place so the ported
 * files stay identical to Zabely's apart from their import lines.
 */
import { endOfDay as dfEndOfDay } from 'date-fns';

/** Price as "৳2,999" (English digits, same as Zabely). */
export function bnTaka(n: number): string {
  const whole = Math.round(Number.isFinite(n) ? n : 0);
  return `৳${whole.toLocaleString('en-US')}`;
}
/** Price with English digits, e.g. ৳4,500 (used by the price tiles). */
export function enTaka(n: number): string {
  return '৳' + Math.round(Number(n) || 0).toLocaleString('en-US');
}

// Bangladesh time (fixed UTC+6) whatever time zone the visitor's device uses, so countdowns end at a Bangladesh moment.
const BD_OFFSET_MIN = 6 * 60;
const toBdWall = (d: Date) => new Date(d.getTime() + (BD_OFFSET_MIN + d.getTimezoneOffset()) * 60_000);
/** Bangladesh wall-clock Date -> the real instant. */
export const fromBdWall = (w: Date) => new Date(w.getTime() - (BD_OFFSET_MIN + w.getTimezoneOffset()) * 60_000);
/** Last moment of today in Bangladesh. */
export const endOfDay = (d: Date) => fromBdWall(dfEndOfDay(toBdWall(d)));

/** Aziz Bazar has no per-product free-delivery flag, so this only reflects a product that says so itself. */
export const useFreeDelivery = (productFreeShipping: boolean | null | undefined) => !!productFreeShipping;

/** Timestamped public upload paths are never overwritten with a different image. */
export const PUBLIC_IMAGE_CACHE_CONTROL = '31536000';
