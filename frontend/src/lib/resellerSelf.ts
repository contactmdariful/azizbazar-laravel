import { rr } from '@/lib/resellerAdmin';
import type { ResellerSection } from '@/components/reseller/reseller-utils';

export { rr };
export type Go = (s: ResellerSection) => void;

/** Balances and money settings for the signed-in reseller (backend ResellerSelfRpc::money). */
export interface Money {
  prepaid: number; pending: number; wallet: number; withdrawn: number;
  credit_limit: number; credit_used: number; credit_available: number; credit_due_at: string | null; credit_overdue: boolean;
  per_order: number; orders_covered: number; low_balance_alert: number | null;
  min_withdraw: number; packaging: number; delivery_inside: number; delivery_outside: number;
  withdraw_processing: string; credit_repay_days: number; pending_withdrawal: number | string | null; own_courier: boolean;
}

export interface Home {
  name: string; business_name: string; money: Money;
  month: { sales: number; prev_sales: number; profit: number; prev_profit: number; orders: number; delivered: number; finished: number };
  return_rate_90: number | null; finished_90: number;
  series: { day: string; sales: number }[];
  returned_month: number; profit_reversed_month: number;
  plan: { name: string; premium: boolean; ends: string | null; auto_renew: boolean; price: number; days_left: number | null; premium_active: boolean };
  support_reply: { id: string; number: number; subject: string } | null;
  rules_need_accept: boolean; phone_verified: boolean; email_verified: boolean;
  recent_orders: { order_number: string; customer_name: string; status: string; sale: number; profit: number; reserved: number; created_at: string }[];
}

export interface Tx { id: string; bucket: string; type: string; amount: number; balance_after: number; order_number: string | null; note: string | null; created_at: string }

export const tk = (v: number | string | null | undefined) => {
  const n = Number(v || 0);
  return `${n < 0 ? '−' : ''}৳${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
export const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

export function shortDate(ts: string | null | undefined, withTime = false): string {
  if (!ts) return '—';
  const t = new Date(ts.includes('T') || ts.endsWith('Z') ? ts : ts.replace(' ', 'T') + 'Z');
  if (Number.isNaN(t.getTime())) return '—';
  return t.toLocaleString('en-GB', { day: 'numeric', month: 'short', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }), timeZone: 'Asia/Dhaka' });
}

export const TX_LABEL: Record<string, string> = {
  order_pending: 'Order placed — profit pending', order_credit: 'Order delivered — profit', order_void: 'Order cancelled/returned', order_clawback: 'Return — profit reversed',
  order_change: 'Order changed', prepaid_reserve: 'Held for an order', prepaid_refund: 'Held amount returned', prepaid_topup: 'Top up',
  withdrawal_request: 'Withdrawal requested', withdrawal_paid: 'Withdrawal paid', withdrawal_rejected: 'Withdrawal rejected — returned',
  credit_use: 'Credit used', credit_repay: 'Credit repaid', plan_payment: 'Plan payment', transfer_to_prepaid: 'Moved profit to prepaid', adjustment: 'Adjustment by Aziz Bazar', other: 'Other',
};
export const BUCKET_LABEL: Record<string, string> = { wallet: 'Profit', pending: 'Pending', prepaid: 'Prepaid', withdrawn: 'Withdrawn', credit: 'Credit' };
export const BUCKET_TONE: Record<string, string> = {
  wallet: 'bg-emerald-50 text-emerald-800', pending: 'bg-amber-50 text-amber-800', prepaid: 'bg-blue-50 text-blue-800', withdrawn: 'bg-slate-100 text-slate-700', credit: 'bg-violet-50 text-violet-800',
};
export const ORDER_TONE: Record<string, string> = {
  pending: 'bg-slate-100 text-slate-700', confirmed: 'bg-blue-50 text-blue-800', packaging: 'bg-sky-50 text-sky-800', shipped: 'bg-indigo-50 text-indigo-800',
  delivered: 'bg-emerald-50 text-emerald-800', returned: 'bg-red-50 text-red-800', cancelled: 'bg-red-50 text-red-800',
};
