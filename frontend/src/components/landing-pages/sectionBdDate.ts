// Minimal Bangladesh-time (Asia/Dhaka, fixed UTC+6, no DST) helpers for the Section-model
// countdown widget, ported in spirit from Zabely's `frontend/src/lib/bdDate.ts` (read-only
// reference repo) -- just the two functions that widget needs, without pulling in a date-fns
// re-export wrapper for a single call site.
const BD_OFFSET_MIN = 6 * 60;
type D = Date | number | string;
const asDate = (d: D) => (d instanceof Date ? d : new Date(d));

/** Instant -> a Date whose local clock fields read Bangladesh wall-clock time. */
export const toBdWall = (d: D) => { const x = asDate(d); return new Date(x.getTime() + (BD_OFFSET_MIN + x.getTimezoneOffset()) * 60_000); };
/** Bangladesh wall-clock Date -> the real instant. */
export const fromBdWall = (w: Date) => new Date(w.getTime() - (BD_OFFSET_MIN + w.getTimezoneOffset()) * 60_000);

/** The instant that is 23:59:59.999 Bangladesh time on the same Bangladesh calendar day as `d`. */
export function endOfDayBd(d: D): Date {
  const w = toBdWall(d);
  const end = new Date(w.getFullYear(), w.getMonth(), w.getDate(), 23, 59, 59, 999);
  return fromBdWall(end);
}
