// GSM-7 basic ASCII subset; excludes extension-table characters (two septets).
const BASIC = /^[\r\n !"#$%&'()*+,\-./0-9:;<=>?@A-Z_a-z]*$/;

export function singleSms(text: string): string {
  const message = text.replace(/৳/g, 'Tk ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').trim();
  if (!message || !BASIC.test(message)) throw new Error('SMS must use English letters, numbers and standard punctuation only.');
  if (message.length > 160) throw new Error('SMS exceeds the 160-character single-message limit. Shorten it before sending.');
  return message;
}

export const SMS_TEMPLATES: Record<string, string> = {
  pending: 'Order #{order_number} received. We will confirm shortly. - {store_name}',
  confirmed: 'Order #{order_number} confirmed. Being packed. - {store_name}',
  shipped: 'Order #{order_number} shipped. Track: {tracking_link} - {store_name}',
  delivered: 'Order #{order_number} delivered. Thank you! - {store_name}',
  out_for_delivery: 'Order #{order_number} out for delivery. Keep your phone nearby. - {store_name}',
  advance_payment_received: 'Advance Tk {amount} received for order #{order_number}. Confirmed. - {store_name}',
};

export function smsLabel(value: unknown, fallback = 'Aziz Bazar', limit = 20): string {
  const ascii = String(value ?? '').normalize('NFKD').replace(/[^A-Za-z0-9 .\-]/g, '').trim().slice(0, limit).trim();
  return ascii || fallback;
}

export function orderSms(status: string, data: { order_number: string; store_name?: string; tracking_link?: string; tracking_code?: string; amount?: unknown }): string {
  const template = SMS_TEMPLATES[status];
  if (!template) throw new Error('Unknown SMS status');
  const base = template.replace('{order_number}', data.order_number).replace('{store_name}', smsLabel(data.store_name)).replace('{amount}', String(data.amount ?? 0));
  if (status !== 'shipped') return singleSms(base);
  // Never cut a URL or identifier: fall back to the tracking code/order reference.
  for (const tracking of [data.tracking_link, data.tracking_code]) {
    if (!tracking) continue;
    try { return singleSms(base.replace('{tracking_link}', tracking)); } catch { /* try shorter reference */ }
  }
  return singleSms(`Order #${data.order_number} shipped. Check your order for tracking. - ${smsLabel(data.store_name)}`);
}

export function otpSms(code: string, minutes: number): string {
  if (!/^\d{6}$/.test(code) || ![5, 10].includes(minutes)) throw new Error('Invalid OTP message');
  return singleSms(`Aziz Bazar OTP: ${code}. Valid ${minutes} mins. Do not share.`);
}

export function adminOrderSms(data: { order_number: string; customer_name: string; customer_phone: string; total: unknown }, store: string): string {
  return singleSms(`New order #${data.order_number}: ${smsLabel(data.customer_name, 'Customer', 15)}, Tk ${data.total}, Ph ${data.customer_phone}. ${smsLabel(store)}`);
}

/** Reminder for a pending order the team could not confirm by phone. */
export function confirmReminderSms(orderNumber: string, storePhone: string, store?: string): string {
  const phone = String(storePhone ?? '').replace(/[^\d+]/g, '');
  if (!/^\+?\d{10,14}$/.test(phone)) throw new Error('Add a valid store phone number in Footer settings first.');
  return singleSms(`Order #${orderNumber} needs your confirmation. We could not reach you. Please call ${phone}. - ${smsLabel(store)}`);
}

export function riskOrderSms(order: string, phone: string, rating: number): string {
  return singleSms(`Risk order #${order}. Ph ${phone}. Success ${rating}%. Check admin panel.`);
}

export function stockSms(critical: number, low: number, store: string): string {
  return singleSms(`Stock alert: ${critical} critical, ${low} low variants. Check Inventory. - ${smsLabel(store)}`);
}

export function cooldownSms(store: string): string {
  return singleSms(`Your order limit has reset. You can order again. - ${smsLabel(store)}`);
}

export function paymentFailedSms(order: string, amount: unknown, store: string, retryUrl: string): string {
  const base = `Payment Tk ${amount} failed for order #${order}.`;
  const brand = smsLabel(store);
  try { return singleSms(`${base} Retry: ${retryUrl} - ${brand}`); } catch { return singleSms(`${base} Please retry from your order page. - ${brand}`); }
}