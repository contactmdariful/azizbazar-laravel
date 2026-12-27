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
export interface Note { id: string; mine: boolean; for_rider: boolean; text: string; created_at: string }
export interface Order {
  id: string; order_number: string; created_at: string; status: string;
  customer_name: string; customer_phone: string; customer_address: string; zone: string | null;
  history: { delivered: number; returned: number; orders: number };
  items: { name: string; qty: number; size: string | null; color: string | null; image: string | null }[];
  money: { customer_pays: number; items: number; delivery: number; cost: number; packaging: number; profit: number; profit_state: string | null; held: number; customer_paid?: number; courier_collects?: number; profit_on_delivery?: number };
  source?: { type: string | null; site: string | null; number: string | null; external_id: string | null };
  next: { bucket: string; text: string; tone: string };
  courier: { name: string | null; consignment_id: string | null; tracking_code: string | null; status: string | null; updated_at: string | null; rider_note: string | null };
  return_reason: string | null; notes: Note[]; can_rider_note: boolean;
}
export interface Orders { counts: Record<string, number>; rows: Order[]; total: number; page: number; page_size: number }
