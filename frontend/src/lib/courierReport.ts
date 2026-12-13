export type OutcomeCounts = {
  total: number; picked_up: number; awaiting_pickup: number; delivered: number;
  partial_delivered: number; cancelled: number; cancelled_before_pickup: number;
  cancelled_after_pickup: number; returns: number; received_returns: number;
  settled_returns: number; problem_orders: number;
};
export type CourierOutcomesReport = {
  summary: OutcomeCounts;
  couriers: (OutcomeCounts & { courier_id: string | null; courier_name: string })[];
  stages: { kind: 'courier' | 'pickup' | 'return'; status: string; orders: number }[];
  reasons: { reason: string; orders: number }[];
};
export const reportRate = (count: number, total: number) => total > 0 ? `${(count * 100 / total).toFixed(1)}%` : '—';
export function reportDateRange(from: string, to: string): { _from: string; _to: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return null;
  const start = new Date(`${from}T00:00:00+06:00`);
  const end = new Date(`${to}T23:59:59.999+06:00`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null;
  return { _from: start.toISOString(), _to: end.toISOString() };
}