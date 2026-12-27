import { supabase } from '@/integrations/supabase/client';

/** Calls one of the reseller admin / support RPCs (backend ResellerAdminRpc, ResellerSupportRpc); throws the server's message. */
export async function rr<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error((error as { message?: string }).message || 'Something went wrong');
  return data as T;
}

/** Number for display (kept as a helper so every count goes through one place). */
export const bn = (v: string | number) => (typeof v === 'number' ? v.toLocaleString('en-IN') : String(v));
/** "1 order" / "3 orders". */
export const plural = (n: number, one: string, many = `${one}s`) => `${bn(n)} ${n === 1 ? one : many}`;
export const taka = (v: number | string | null | undefined) => {
  const n = Number(v || 0);
  const s = Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return `${n < 0 ? '−' : ''}৳${bn(s)}`;
};
export const signedTaka = (v: number) => `${v > 0 ? '+' : ''}${taka(v)}`;

/** "2 hours ago" style for a UTC timestamp from the server. */
export function ago(ts: string | null | undefined, now = Date.now()): string {
  if (!ts) return '—';
  const t = Date.parse(ts.includes('T') || ts.endsWith('Z') ? ts : ts.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(t)) return '—';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${bn(m)} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${bn(h)} h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return 'yesterday';
  return `${bn(d)} days ago`;
}

export function bdDate(ts: string | null | undefined, withTime = false): string {
  if (!ts) return '—';
  const t = new Date(ts.includes('T') || ts.endsWith('Z') ? ts : ts.replace(' ', 'T') + 'Z');
  if (Number.isNaN(t.getTime())) return '—';
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) };
  return t.toLocaleString('en-GB', opts);
}

export const STATUS_LABEL: Record<string, string> = { pending: 'Pending', approved: 'Active', suspended: 'Suspended', rejected: 'Rejected' };
export const STATUS_TONE: Record<string, string> = {
  pending: 'bg-orange-50 text-orange-700', approved: 'bg-emerald-50 text-emerald-700', suspended: 'bg-muted text-foreground', rejected: 'bg-red-50 text-red-700',
};

export const LEDGER_LABEL: Record<string, string> = {
  order_pending: 'Order profit (pending)', order_credit: 'Order delivered', order_void: 'Order cancelled/returned', order_clawback: 'Return deduction', order_change: 'Order changed',
  withdrawal_request: 'Withdrawal request', withdrawal_paid: 'Withdrawal paid', withdrawal_rejected: 'Withdrawal rejected — refunded',
  prepaid_topup: 'Prepaid top-up', prepaid_reserve: 'Held from prepaid', prepaid_refund: 'Prepaid refund', adjustment: 'Manual adjustment', credit_use: 'Credit used', credit_repay: 'Credit repaid', plan_payment: 'Plan payment', transfer_to_prepaid: 'Moved profit to prepaid', other: 'Other',
};
export const BUCKET_LABEL: Record<string, string> = { wallet: 'Withdrawable', pending: 'Pending', prepaid: 'Prepaid', withdrawn: 'Total withdrawn', credit: 'Credit' };

export const TICKET_CATEGORY: Record<string, string> = { payment: 'Payment', order: 'Orders', courier: 'Courier', account: 'Account', subscription: 'Subscription', other: 'Other' };
export const TICKET_STATUS: Record<string, string> = { open: 'Open', waiting: 'Waiting for reseller', resolved: 'Resolved' };

export const METHOD_NAME: Record<string, string> = { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', bank: 'Bank', other: 'Bank' };

export interface ResellerRow {
  id: string; full_name: string; business_name: string; phone: string; email: string | null; status: string; avatar_url: string | null;
  wallet_balance: number; pending_balance: number; prepaid_balance: number; own_courier: boolean; created_at: string;
  month_sales: number; month_orders: number; total_orders: number; delivered_rate: number | null; return_rate: number | null;
  last_order_at: string | null; plan: string; premium: boolean; risk: string | null;
}

export interface ResellerSummary {
  total: number; new_this_month: number; pending: number; active_this_month: number; wallet_owed: number; pending_owed: number;
  withdrawals_pending: number; withdrawals_pending_amount: number; status_counts: Record<string, number>; open_tickets: number;
}

/** Withdrawals as one CSV (number, name, amount) for a bKash / bank bulk upload. */
export function withdrawalsCsv(rows: { business_name: string; account_name: string | null; account_number: string; method: string; amount: number }[]): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return ['Reseller,Account name,Account number,Method,Amount', ...rows.map((r) => [r.business_name, r.account_name, r.account_number, METHOD_NAME[r.method] || r.method, r.amount].map(esc).join(','))].join('\n');
}

export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
