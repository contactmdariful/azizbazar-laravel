export interface ResellerOverview {
  reseller: {
    id: string; user_id: string; full_name: string; business_name: string; phone: string; email: string | null; status: string; avatar_url: string | null;
    address: string | null; nid_number: string | null; page_url: string | null; admin_note: string | null; created_at: string; approved_at: string | null;
    phone_verified: boolean; email_verified: boolean; nid_verified: boolean; own_courier: boolean; store_name: string | null; own_courier_code: string | null;
  };
  plan: { name: string; premium: boolean; ends: string | null };
  kpis: {
    month_sales: number; prev_month_sales: number; month_orders: number; total_orders: number; delivered_rate: number | null; return_rate: number | null;
    wallet: number; pending: number; prepaid: number; withdrawn: number; last_paid_at: string | null;
  };
  series: { day: string; orders: number; delivered: number }[];
  recent_orders: { id: string; order_number: string; customer_name: string; customer_address: string; status: string; sale: number; profit: number; created_at: string }[];
  attention: { kind: 'withdrawal' | 'ticket' | 'nid' | 'approval' | 'high_return'; id?: string; amount?: number; method?: string; since?: string; number?: number; subject?: string; rate?: number }[];
  notes: { id: string; details: string; actor_name: string | null; created_at: string }[];
  open_tickets: number;
}

export interface LedgerRow {
  id: string; bucket: string; type: string; amount: number; balance_after: number; order_id: string | null; order_number: string | null;
  withdrawal_id: string | null; note: string | null; actor_name: string | null; created_at: string;
}

export interface WithdrawalRow {
  id: string; reseller_id: string; business_name: string; full_name: string; phone: string; amount: number; method: string; account_number: string;
  account_name: string | null; note: string | null; status: string; transaction_ref: string | null; admin_note: string | null; created_at: string;
  processed_at: string | null; wallet_left: number; account_verified: boolean; account_new: boolean; delivered_rate: number | null; return_rate: number | null; risk: string | null;
}

export interface TicketListRow {
  id: string; number: number; subject: string; category: string; priority: string; status: string; needs_reply: boolean; last_message_at: string;
  created_at: string; reseller_id: string; business_name: string; full_name: string;
}

export interface TicketDetail {
  id: string; number: number; subject: string; category: string; priority: string; status: string; needs_reply: boolean; created_at: string; order_number: string | null;
  assigned_to?: string | null;
  messages: { id: string; author_type: string; author_name: string | null; body: string; is_internal: boolean; created_at: string }[];
  reseller?: { id: string; business_name: string; full_name: string; phone: string; wallet_balance: number; status: string };
  pending_withdrawal?: { id: string; amount: number; method: string; created_at: string } | null;
  past_tickets?: { id: string; number: number; subject: string; status: string }[];
}

export const ORDER_STATUS_BN: Record<string, string> = {
  pending: 'New', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', returned: 'Returned', cancelled: 'Rejected',
};
export const ORDER_STATUS_TONE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800', confirmed: 'bg-sky-50 text-sky-800', shipped: 'bg-blue-50 text-blue-800', delivered: 'bg-emerald-50 text-emerald-700',
  returned: 'bg-red-50 text-red-700', cancelled: 'bg-muted text-foreground',
};
