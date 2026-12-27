export type ResellerSection = 'overview' | 'products' | 'new-order' | 'orders' | 'wallet' | 'subscription' | 'store-settings' | 'landing-pages' | 'reports' | 'fraud-checker' | 'api-access' | 'tutorials' | 'support' | 'account' | 'courier' | 'rules' | 'website-orders';

export type ResellerOrder = {
  id: string;
  order_number: string;
  status: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  shipping_cost: number;
  total: number;
  reseller_sale_amount: number;
  reseller_profit: number;
  reseller_profit_state: string;
  tracking_code: string | null;
  order_items?: Array<{ product_name: string; quantity: number; size?: string | null; color?: string | null }>;
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: 'Pending', confirmed: 'Confirmed', packaging: 'Packaging', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned',
};

export const money = (value: unknown) => `৳${Number(value || 0).toLocaleString('en-BD', { maximumFractionDigits: 0 })}`;

export const isProfileComplete = (reseller: any) => Boolean(
  reseller?.avatar_url && reseller?.address?.trim(),
);

export const hasUnverifiedContacts = (reseller: any) => Boolean(
  reseller && (!reseller.phone_verified_at || !reseller.email_verified_at),
);

export const getRangeStart = (range: string, customFrom?: string) => {
  if (range === 'all') return null;
  if (range === 'custom') return customFrom ? new Date(`${customFrom}T00:00:00`).toISOString() : null;
  const days = range === 'today' ? 0 : range === '7d' ? 6 : 29;
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return date.toISOString();
};

export const getRangeEnd = (range: string, customTo?: string) => {
  if (range !== 'custom' || !customTo) return null;
  const date = new Date(`${customTo}T23:59:59.999`);
  return date.toISOString();
};
