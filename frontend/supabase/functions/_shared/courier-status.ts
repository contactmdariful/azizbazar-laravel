export function normalizeCourierStatus(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

// Maps courier text to the coarse order status (orders.status). Unchanged rules.
const statuses: Record<string, Record<string, string>> = {
  steadfast: { pending: 'shipped', in_review: 'shipped', delivered: 'delivered', partial_delivered: 'delivered', delivered_approval_pending: 'shipped', partial_delivered_approval_pending: 'shipped', cancelled: 'cancelled', cancelled_approval_pending: 'shipped', hold: 'shipped', in_transit: 'shipped', unknown: 'shipped', unknown_approval_pending: 'shipped' },
  pathao: { pending: 'shipped', picked: 'shipped', in_transit: 'shipped', out_for_delivery: 'shipped', delivered: 'delivered', partial_delivery: 'delivered', returned: 'returned', return_in_transit: 'shipped', returned_to_merchant: 'returned', cancelled: 'cancelled', hold: 'shipped' },
  redx: { pending: 'shipped', pickup: 'shipped', in_transit: 'shipped', delivered: 'delivered', return: 'returned', return_in_transit: 'shipped', cancelled: 'cancelled' },
};

export function mapCourierStatus(courier: string, received: string, current: string): string | null {
  const next = statuses[courier]?.[normalizeCourierStatus(received)];
  if (!next) return null;
  // A delayed callback must not reopen a completed/cancelled order.
  if (['returned', 'cancelled'].includes(current) && next !== current) return current;
  if (current === 'delivered' && !['delivered', 'returned'].includes(next)) return current;
  return next;
}

export const COURIER_STATUSES = ['booked', 'picked_up', 'in_transit', 'out_for_delivery', 'delivery_pending', 'hold', 'delivered', 'partial_delivered', 'delivery_failed', 'customer_refused', 'return_initiated', 'return_in_transit', 'returned_to_merchant', 'cancelled', 'unknown'] as const;
export type CourierStatus = typeof COURIER_STATUSES[number];

// Maps courier text to the detailed courier status (orders.courier_status).
// Steadfast flow (confirmed by the merchant): in_review = booked, waiting for the
// rider; pending = the rider has collected the parcel and it is with the courier
// until it is delivered or cancelled. Steadfast "cancelled" means the parcel is coming back.
const detailed: Record<string, Record<string, CourierStatus>> = {
  steadfast: {
    in_review: 'booked', pending: 'in_transit', hold: 'hold', in_transit: 'in_transit',
    delivered: 'delivered', partial_delivered: 'partial_delivered',
    delivered_approval_pending: 'delivery_pending', partial_delivered_approval_pending: 'delivery_pending',
    cancelled: 'return_initiated', cancelled_approval_pending: 'delivery_failed',
    unknown: 'unknown', unknown_approval_pending: 'unknown',
  },
  pathao: {
    pending: 'booked', pickup_requested: 'booked', assigned_for_pickup: 'booked', pickup_failed: 'booked', pickup_cancelled: 'cancelled',
    picked: 'picked_up', in_transit: 'in_transit', at_the_sorting_hub: 'in_transit', received_at_last_mile_hub: 'in_transit',
    assigned_for_delivery: 'out_for_delivery', out_for_delivery: 'out_for_delivery', on_hold: 'hold', hold: 'hold',
    delivered: 'delivered', partial_delivery: 'partial_delivered', delivery_failed: 'delivery_failed',
    return: 'return_initiated', return_in_transit: 'return_in_transit', returned: 'returned_to_merchant', returned_to_merchant: 'returned_to_merchant',
    paid_return: 'returned_to_merchant', exchange: 'return_initiated', cancelled: 'cancelled',
  },
  redx: {
    pending: 'booked', 'pickup_pending': 'booked', pickup: 'picked_up', picked_up: 'picked_up', in_transit: 'in_transit',
    ready_for_delivery: 'out_for_delivery', delivery_in_progress: 'out_for_delivery', hold: 'hold',
    delivered: 'delivered', agent_hold: 'hold', return: 'return_initiated', agent_returning: 'return_in_transit', return_in_transit: 'return_in_transit',
    returned: 'returned_to_merchant', cancelled: 'cancelled',
  },
};

export function mapDetailedCourierStatus(courier: string, received: string): CourierStatus {
  const key = normalizeCourierStatus(received || '');
  const mapped = detailed[courier]?.[key];
  if (mapped) return mapped;
  return (COURIER_STATUSES as readonly string[]).includes(key) ? key as CourierStatus : 'unknown';
}

export async function courierEventKey(courier: string, rawBody: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${courier}:${rawBody}`));
  return `${courier}:` + Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function parseEventTime(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const t = Date.parse(value);
  if (Number.isNaN(t)) return null;
  // Reject absurd timestamps (more than a day in the future).
  return t > Date.now() + 86_400_000 ? null : new Date(t).toISOString();
}

export function validCourierIdentifier(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
}
