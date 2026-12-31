/** Places an order with exactly the calls the website's checkout makes, so admin sees it like any other order. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db, fn, SITE } from './api';
import type { Line } from './cart';
import { fullPhone, isBogoActive, type Zone } from './rules';

export const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0;
  return (c === 'x' ? r : (r & 3) | 8).toString(16);
});

/** One id per installed app: the order limit and the block list use it. */
export async function deviceId(): Promise<string> {
  const saved = await AsyncStorage.getItem('ab_shop_device').catch(() => null);
  if (saved) return saved;
  const id = uuid();
  await AsyncStorage.setItem('ab_shop_device', id).catch(() => {});
  return id;
}

export interface Draft { name: string; phone: string; address: string; zone: Zone | null }
export const loadDraft = async (): Promise<Draft | null> => { try { return JSON.parse((await AsyncStorage.getItem('ab_shop_draft')) || 'null'); } catch { return null; } };
export const saveDraft = (d: Draft) => AsyncStorage.setItem('ab_shop_draft', JSON.stringify(d)).catch(() => {});

export interface OrderInput {
  lines: Line[]; name: string; phone: string; address: string; zone: Zone; shipping: number; subtotal: number; total: number;
  coupon?: { coupon_id: string; discount: number } | null; advance: number; risk: number;
}
export interface Placed { id: string; number: string; total: number }

export async function placeOrder(o: OrderInput): Promise<Placed> {
  const phone = fullPhone(o.phone);
  const device = await deviceId();
  let customer: any;
  try {
    customer = await fn('check-courier-history', { phone, action: 'upsert', name: o.name, address: o.address, device_id: device });
  } catch (e: any) {
    const code = e?.body?.error_code;
    if (code === 'ORDER_COOLDOWN') throw new Error('আপনার অর্ডারের সীমা পূর্ণ হয়েছে। পরে আবার চেষ্টা করুন।');
    if (code === 'CUSTOMER_BLOCKED') throw new Error('এই নম্বর থেকে অর্ডার করা যাচ্ছে না। আমাদের সাথে যোগাযোগ করুন।');
    throw e;
  }
  if (!customer?.customerId) throw new Error(customer?.message || 'গ্রাহকের তথ্য সংরক্ষণ করা যায়নি');

  const ids = [...new Set(o.lines.map((l) => l.productId))];
  const offers = await db<any[]>({ table: 'products', select: 'id, bogo_enabled, bogo_free_product_id, bogo_ends_at', in: { id: ids } });
  const freeIds = (offers ?? []).filter((p) => isBogoActive(p)).map((p) => p.bogo_free_product_id);
  const frees = freeIds.length ? await db<any[]>({ table: 'products', select: 'id, name_en, is_active', in: { id: freeIds } }) : [];

  const id = uuid();
  const number = `ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`;
  await db({ table: 'orders', action: 'insert', values: [{
    id, order_number: number, customer_id: customer.customerId, shipping_zone: o.zone, shipping_cost: o.shipping, subtotal: o.subtotal, total: o.total,
    ...(o.coupon ? { coupon_id: o.coupon.coupon_id, discount_amount: o.coupon.discount } : {}),
    customer_name: o.name, customer_phone: phone, customer_address: o.address, notes: null,
    requires_advance_payment: o.advance > 0, advance_payment_amount: o.advance, advance_payment_status: o.advance > 0 ? 'pending' : 'not_required',
    risk_score: o.risk, is_flagged: o.advance > 0, device_id: device, utm_source: 'android_app',
  }] });
  // The server fills in cost prices and takes the stock.
  const rows: Record<string, unknown>[] = o.lines.map((l) => ({ order_id: id, product_id: l.productId, product_name: l.name, product_price: l.price, quantity: l.qty, size: null, color: l.color || null, total: l.price * l.qty }));
  await db({ table: 'order_items', action: 'insert', values: rows });
  const gifts: Record<string, unknown>[] = [];
  for (const l of o.lines) {
    const offer = (offers ?? []).find((p) => p.id === l.productId);
    const free = isBogoActive(offer) ? (frees ?? []).find((f) => f.id === offer.bogo_free_product_id) : null;
    if (free && free.is_active !== false) gifts.push({ order_id: id, product_id: free.id, product_name: `${free.name_en} (ফ্রি)`, product_price: 0, quantity: l.qty, size: null, color: null, total: 0, is_free_gift: true });
  }
  if (gifts.length) await db({ table: 'order_items', action: 'insert', values: gifts }).catch(() => {});

  void fn('order-status-notification', { order_id: id, new_status: 'pending' }).catch(() => {});
  void fn('abandoned-checkout', { action: 'cleanup', phone: o.phone, device_id: device }).catch(() => {});
  void fn('customer-auth', { action: 'auto-register', phone: o.phone.replace(/\D/g, ''), customer_id: customer.customerId }).catch(() => {});
  return { id, number, total: o.total };
}

export const PAY_RETURN = `${SITE}/payment-success`;
export const PAY_CANCEL = `${SITE}/payment-cancel`;
/** Opens a payment for the advance: the gateway's page address. */
export async function paymentUrl(orderId: string, amount: number, name: string, phone: string): Promise<string> {
  const r = await fn<any>('uddoktapay', { action: 'create', order_id: orderId, amount, customer_name: name, customer_email: 'customer@example.com', customer_phone: phone, redirect_url: PAY_RETURN, cancel_url: PAY_CANCEL });
  if (!r?.success || !r.payment_url) throw new Error(r?.message || 'পেমেন্ট শুরু করা যায়নি');
  return r.payment_url;
}
