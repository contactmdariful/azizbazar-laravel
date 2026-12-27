export interface WalletMoney {
  prepaid: number; pending: number; wallet: number; withdrawn: number;
  credit_limit: number; credit_used: number; credit_due_at: string | null; credit_overdue: boolean;
  per_order: number; orders_covered: number; low_balance_alert: number | null;
  min_withdraw: number; packaging: number; delivery_inside: number; delivery_outside: number;
  withdraw_processing: string; pending_withdrawal: number | string | null; own_courier: boolean;
}
export interface Tx { id: string; bucket: string; type: string; amount: number; balance_after: number; order_number: string | null; note: string | null; created_at: string }
export interface PayoutAccount { id: string; method: 'bkash' | 'nagad' | 'rocket' | 'bank'; account_number: string; account_name: string | null; bank_name: string | null; branch_name: string | null; routing_number: string | null; allow_edit: boolean | number }
export interface Withdrawal { id: string; amount: number; method: string; account_number: string; status: string; transaction_ref: string | null; admin_note: string | null; created_at: string }

export const METHOD: Record<string, string> = { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', bank: 'Bank account', other: 'Bank' };
export const payoutText = (a: PayoutAccount) => (a.method === 'bank' ? `${a.bank_name} · A/C ${a.account_number}` : `${METHOD[a.method]} · ${a.account_number}`);
export const TX_LABEL: Record<string, string> = {
  order_pending: 'Order placed — profit pending', order_credit: 'Order delivered — profit', order_void: 'Order cancelled/returned', order_clawback: 'Return — profit reversed',
  order_change: 'Order changed', prepaid_reserve: 'Held for an order', prepaid_refund: 'Held amount returned', prepaid_topup: 'Top up',
  withdrawal_request: 'Withdrawal requested', withdrawal_paid: 'Withdrawal paid', withdrawal_rejected: 'Withdrawal rejected — returned',
  credit_use: 'Credit used', credit_repay: 'Credit repaid', plan_payment: 'Plan payment', transfer_to_prepaid: 'Moved profit to prepaid', adjustment: 'Adjustment by Aziz Bazar', other: 'Other',
};
