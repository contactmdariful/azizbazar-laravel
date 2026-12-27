// Shared labels and rules for the order lifecycle. Server functions enforce the
// same rules; these mirror them so the UI never offers an action the server rejects.

export type Tone = 'neutral' | 'info' | 'progress' | 'success' | 'warning' | 'danger';

export const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground border-border',
  info: 'bg-call/10 text-call border-call/30',
  progress: 'bg-primary/10 text-primary border-primary/30',
  success: 'bg-whatsapp/10 text-whatsapp border-whatsapp/30',
  warning: 'bg-cart/10 text-cart border-cart/30',
  danger: 'bg-destructive/10 text-destructive border-destructive/30',
};

type Label = { label: string; tone: Tone };

export const FULFILLMENT_LABELS: Record<string, Label> = {
  none: { label: 'Not packed', tone: 'neutral' },
  ready_to_ship: { label: 'Packed / ready to book', tone: 'info' },
  label_created: { label: 'Courier booked', tone: 'info' },
};

export const PICKUP_LABELS: Record<string, Label> = {
  none: { label: 'No pickup', tone: 'neutral' },
  requested: { label: 'Awaiting pickup', tone: 'warning' },
  picked_up: { label: 'Handed to courier', tone: 'success' },
};

export const COURIER_LABELS: Record<string, Label> = {
  booked: { label: 'Booked', tone: 'info' },
  picked_up: { label: 'Picked up', tone: 'progress' },
  in_transit: { label: 'In transit', tone: 'progress' },
  out_for_delivery: { label: 'Out for delivery', tone: 'progress' },
  delivery_pending: { label: 'Awaiting delivery update', tone: 'warning' },
  hold: { label: 'On hold', tone: 'warning' },
  delivered: { label: 'Delivered', tone: 'success' },
  partial_delivered: { label: 'Partly delivered', tone: 'success' },
  delivery_failed: { label: 'Delivery failed', tone: 'danger' },
  customer_refused: { label: 'Customer refused', tone: 'danger' },
  return_initiated: { label: 'Return initiated', tone: 'danger' },
  return_in_transit: { label: 'Return in transit', tone: 'danger' },
  returned_to_merchant: { label: 'Courier return reported', tone: 'danger' },
  cancelled: { label: 'Courier cancelled', tone: 'danger' },
  unknown: { label: 'Unknown', tone: 'neutral' },
};

export const RETURN_LABELS: Record<string, Label> = {
  none: { label: 'No return', tone: 'neutral' },
  expected: { label: 'Return expected', tone: 'warning' },
  in_transit: { label: 'Return in transit', tone: 'warning' },
  returned_to_merchant: { label: 'Courier return reported', tone: 'warning' },
  inspection_pending: { label: 'Inspection pending', tone: 'info' },
  inspected: { label: 'Inspected', tone: 'info' },
  restocked: { label: 'Restocked', tone: 'success' },
  damaged: { label: 'Damaged', tone: 'danger' },
  missing_item: { label: 'Missing item', tone: 'danger' },
  disputed: { label: 'Disputed', tone: 'danger' },
};

export const labelFor = (map: Record<string, Label>, value: string | null | undefined): Label =>
  (value && map[value]) || { label: value ? value.replace(/_/g, ' ') : '—', tone: 'neutral' };

export type OperationalOrder = {
  status: string; pickup_status?: string | null; pickup_source?: string | null; pickup_verified?: boolean;
  fulfillment_status?: string | null; courier_status?: string | null; courier_status_raw?: string | null;
};

export function hasPickupEvidence(o: OperationalOrder): boolean {
  if (typeof o.pickup_verified === 'boolean') return o.pickup_verified;
  return o.pickup_status === 'picked_up' && (o.pickup_source === 'staff' ||
    ['picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'partial_delivered', 'return_in_transit', 'returned_to_merchant'].includes(o.courier_status || '') ||
    // Steadfast moves in_review -> pending only once the rider has the parcel.
    o.courier_status_raw?.toLowerCase() === 'pending');
}

export function operationalStage(o: OperationalOrder): Label {
  if (o.status === 'shipped' && !hasPickupEvidence(o)) {
    return o.pickup_status === 'picked_up' ? { label: 'Pickup unverified', tone: 'warning' } :
      { label: o.fulfillment_status === 'label_created' || o.pickup_status === 'requested' ? 'Awaiting pickup' : 'Booking / pickup unverified', tone: 'warning' };
  }
  if (o.status === 'shipped') return { label: 'In transit', tone: 'progress' };
  return { label: o.status.replace(/_/g, ' '), tone: 'neutral' };
}

export function courierStage(o: OperationalOrder): Label {
  const raw = o.courier_status_raw?.toLowerCase().replace(/[\s-]+/g, '_');
  if (raw === 'delivered_approval_pending') return { label: 'Delivery reported · approval pending', tone: 'warning' };
  if (raw === 'partial_delivered_approval_pending') return { label: 'Partial delivery · approval pending', tone: 'warning' };
  if (raw === 'cancelled_approval_pending') return { label: 'Cancellation · approval pending', tone: 'warning' };
  if (raw === 'pending') return { label: 'In transit (with courier)', tone: 'progress' };
  return labelFor(COURIER_LABELS, o.courier_status);
}

// Mirrors public.order_status_transition_allowed (staff, non-system).
const TRANSITIONS: Record<string, string[]> = {
  abandoned: ['pending', 'confirmed', 'cancelled'],
  pending: ['confirmed', 'shipped', 'cancelled'],
  confirmed: ['pending', 'shipped', 'cancelled'],
  shipped: ['confirmed', 'delivered', 'returned', 'cancelled'],
  delivered: ['returned'],
  cancelled: ['pending', 'confirmed'],
  returned: [],
};

export function allowedNextStatuses(order: { status: string; pickup_status?: string | null }): string[] {
  let next = TRANSITIONS[order.status] || [];
  // A parcel the courier already collected cannot go back to confirmed.
  if (order.status === 'shipped' && order.pickup_status === 'picked_up') next = next.filter(s => s !== 'confirmed');
  return next;
}

export const canTransition = (order: { status: string; pickup_status?: string | null }, to: string) =>
  order.status === to || allowedNextStatuses(order).includes(to);

export const STALE_TRACKING_HOURS = 48;

export function isTrackingStale(order: { status: string; consignment_id?: string | null; courier_last_sync_at?: string | null; courier_status_at?: string | null; label_created_at?: string | null; updated_at?: string | null }, now = Date.now()): boolean {
  if (order.status !== 'shipped' || !order.consignment_id) return false;
  const last = order.courier_last_sync_at || order.courier_status_at || order.label_created_at || order.updated_at;
  if (!last) return true;
  return now - new Date(last).getTime() > STALE_TRACKING_HOURS * 3_600_000;
}

export const BUCKETS = [
  { key: 'all', label: 'All Orders' },
  { key: 'pending_confirmation', label: 'Pending Confirmation' },
  { key: 'on_hold', label: 'On Hold' },
  { key: 'ready_to_ship', label: 'Ready to book' },
  { key: 'pickup_pending', label: 'Awaiting pickup' },
  { key: 'in_transit', label: 'In Transit' },
  { key: 'delivery_pending', label: 'Delivery Pending' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'return_in_transit', label: 'Return in Transit' },
  { key: 'returned_to_merchant', label: 'Courier return reported' },
  { key: 'inspection_pending', label: 'Inspection Pending' },
  { key: 'damaged_returns', label: 'Damaged Returns' },
  { key: 'follow_up', label: 'Needs Follow-up' },
  { key: 'stale_tracking', label: 'Stale Tracking' },
] as const;
export type BucketKey = typeof BUCKETS[number]['key'];

export const NOTE_REASONS: Record<string, string> = {
  customer_refused: 'Customer refused delivery',
  later_delivery: 'Customer asked for later delivery',
  customer_unavailable: 'Customer unavailable',
  phone_unreachable: 'Phone unreachable',
  incorrect_address: 'Incorrect address',
  delivery_attempt_failed: 'Delivery attempt failed',
  parcel_damaged: 'Parcel damaged',
  other: 'Other',
};

export const NOTE_SOURCES: Record<string, string> = { staff: 'Staff', courier: 'Courier', customer: 'Customer', rider: 'Rider' };
/** Labels for every note source, including notes written by the reseller from their dashboard. */
export const NOTE_SOURCE_LABEL: Record<string, string> = { ...NOTE_SOURCES, reseller: 'Reseller', reseller_rider: 'Reseller → rider' };

export const MANUAL_COURIER_STATUSES = ['picked_up', 'in_transit', 'out_for_delivery', 'delivery_pending', 'hold', 'delivered', 'partial_delivered', 'delivery_failed', 'customer_refused', 'return_initiated', 'return_in_transit', 'returned_to_merchant'] as const;

export const PACKAGING_CONDITIONS: Record<string, string> = { intact: 'Intact', opened: 'Opened', damaged: 'Damaged', missing: 'Missing' };
export const PRODUCT_CONDITIONS: Record<string, string> = { new: 'New / unused', good: 'Good', used: 'Used', damaged: 'Damaged', not_received: 'Not received' };

export type InspectionQuantities = { restock_qty: number; damaged_qty: number; quarantine_qty: number; missing_qty: number; disputed_qty: number };

// Same rule as public.inspect_return_item: every expected unit gets exactly one outcome.
export function validateInspection(expected: number, q: InspectionQuantities, opts: { damageDetails?: string; hasVariant: boolean }): string | null {
  const values = Object.values(q);
  if (values.some(v => !Number.isInteger(v) || v < 0)) return 'Quantities must be whole numbers, 0 or more';
  const sum = values.reduce((a, b) => a + b, 0);
  if (sum !== expected) return `Outcomes must add up to the expected quantity (${expected}); now ${sum}`;
  if (q.damaged_qty > 0 && !opts.damageDetails?.trim()) return 'Describe the damage';
  if (q.restock_qty > 0 && !opts.hasVariant) return 'Choose which product variant to restock';
  return null;
}

export function inspectionOutcome(q: InspectionQuantities): string {
  if (q.disputed_qty > 0) return 'disputed';
  if (q.missing_qty > 0) return 'missing';
  if (q.damaged_qty > 0) return 'damaged';
  if (q.quarantine_qty > 0) return 'quarantine';
  return 'restock';
}

export const EVENT_LABELS: Record<string, string> = {
  order_created: 'Order created', status_changed: 'Order status changed', fulfillment_changed: 'Packing status changed',
  pickup_changed: 'Pickup status changed', courier_status_changed: 'Courier status changed', return_changed: 'Return status changed',
  tracking_changed: 'Tracking ID changed', courier_changed: 'Courier changed', moved_to_trash: 'Moved to Trash', restored: 'Restored from Trash',
  courier_note: 'Courier note added', exception_resolved: 'Issue resolved', pickup_batch_added: 'Added to pickup batch',
  return_item_inspected: 'Return item inspected', backfill: 'Imported from earlier data',
  pickup_handover: 'Physical handover recorded', pickup_rescheduled: 'Untaken parcel released for rescheduling',
};
