import { supabase } from '@/integrations/supabase/client';

/** Calls one of the reseller admin / support RPCs (backend ResellerAdminRpc, ResellerSupportRpc); throws the server's message. */
export async function rr<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error((error as { message?: string }).message || 'Something went wrong');
  return data as T;
}

const BN = '০১২৩৪৫৬৭৮৯';
export const bn = (v: string | number) => String(v).replace(/\d/g, (d) => BN[Number(d)]);
export const taka = (v: number | string | null | undefined) => {
  const n = Number(v || 0);
  const s = Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return `${n < 0 ? '−' : ''}৳${bn(s)}`;
};
export const signedTaka = (v: number) => `${v > 0 ? '+' : ''}${taka(v)}`;

/** "২ ঘণ্টা আগে" style for a UTC timestamp from the server. */
export function ago(ts: string | null | undefined, now = Date.now()): string {
  if (!ts) return '—';
  const t = Date.parse(ts.includes('T') || ts.endsWith('Z') ? ts : ts.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(t)) return '—';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return 'এইমাত্র';
  if (m < 60) return `${bn(m)} মিনিট আগে`;
  const h = Math.round(m / 60);
  if (h < 24) return `${bn(h)} ঘণ্টা আগে`;
  const d = Math.round(h / 24);
  if (d === 1) return 'গতকাল';
  return `${bn(d)} দিন আগে`;
}

export function bdDate(ts: string | null | undefined, withTime = false): string {
  if (!ts) return '—';
  const t = new Date(ts.includes('T') || ts.endsWith('Z') ? ts : ts.replace(' ', 'T') + 'Z');
  if (Number.isNaN(t.getTime())) return '—';
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) };
  return t.toLocaleString('en-GB', opts);
}

export const STATUS_LABEL: Record<string, string> = { pending: 'অপেক্ষায়', approved: 'সক্রিয়', suspended: 'সাসপেন্ড', rejected: 'বাতিল' };
export const STATUS_TONE: Record<string, string> = {
  pending: 'bg-orange-50 text-orange-700', approved: 'bg-emerald-50 text-emerald-700', suspended: 'bg-muted text-foreground', rejected: 'bg-red-50 text-red-700',
};

export const LEDGER_LABEL: Record<string, string> = {
  order_pending: 'অর্ডারের লাভ (পেন্ডিং)', order_credit: 'অর্ডার ডেলিভার', order_void: 'অর্ডার বাতিল/রিটার্ন', order_clawback: 'রিটার্ন কাটা', order_change: 'অর্ডার বদলেছে',
  withdrawal_request: 'উইথড্র অনুরোধ', withdrawal_paid: 'উইথড্র পরিশোধিত', withdrawal_rejected: 'উইথড্র বাতিল — ফেরত',
  prepaid_topup: 'প্রিপেইড জমা', prepaid_reserve: 'প্রিপেইড থেকে রাখা', prepaid_refund: 'প্রিপেইড ফেরত', adjustment: 'হাতে সমন্বয়', other: 'অন্যান্য',
};
export const BUCKET_LABEL: Record<string, string> = { wallet: 'তোলা যায়', pending: 'পেন্ডিং', prepaid: 'প্রিপেইড', withdrawn: 'মোট তোলা' };

export const TICKET_CATEGORY: Record<string, string> = { payment: 'পেমেন্ট', order: 'অর্ডার', courier: 'কুরিয়ার', account: 'অ্যাকাউন্ট', subscription: 'সাবস্ক্রিপশন', other: 'অন্যান্য' };
export const TICKET_STATUS: Record<string, string> = { open: 'খোলা', waiting: 'রিসেলারের উত্তরের অপেক্ষায়', resolved: 'সমাধান হয়েছে' };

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
