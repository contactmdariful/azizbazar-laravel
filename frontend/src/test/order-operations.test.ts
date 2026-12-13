import { describe, expect, it } from 'vitest';
import { hasPickupEvidence, validateInspection } from '@/lib/orderLifecycle';
import { courierMessage, isNoteOnlyCallback } from '../../supabase/functions/_shared/courier-notes';

describe('parcel custody evidence', () => {
  it.each(['booked', 'delivery_pending', 'unknown', 'hold'])('%s does not prove physical collection', courier_status => {
    expect(hasPickupEvidence({ status: 'shipped', pickup_status: 'picked_up', pickup_source: 'courier', courier_status })).toBe(false);
  });
  it('Steadfast pending after pickup counts as with courier', () => expect(hasPickupEvidence({ status: 'shipped', pickup_status: 'picked_up', pickup_source: 'courier', courier_status: 'delivery_pending', courier_status_raw: 'pending' })).toBe(true));
  it('a booking without handover is not pickup', () => expect(hasPickupEvidence({ status: 'shipped', fulfillment_status: 'label_created', pickup_status: 'requested' })).toBe(false));
  it('staff handover proves custody', () => expect(hasPickupEvidence({ status: 'shipped', pickup_status: 'picked_up', pickup_source: 'staff' })).toBe(true));
  it('server reconciliation evidence overrides ambiguous local inference', () => expect(hasPickupEvidence({ status: 'shipped', pickup_status: 'picked_up', courier_status: 'in_transit', pickup_verified: false })).toBe(false));
});

describe('courier note evidence', () => {
  it('saves note-only tracking messages without requiring a status', () => expect(isNoteOnlyCallback({ notification_type: 'tracking_update', tracking_message: 'Customer requested tomorrow' }, '')).toBe(true));
  it('payment request is not a tracking note', () => expect(isNoteOnlyCallback({ notification_type: 'payment_request', note: 'Requested payment' }, '')).toBe(false));
  it('never invents missing notes', () => expect(courierMessage({ delivery_status: 'pending' })).toBeNull());
  it('reads provider remarks from nested parcel details', () => expect(courierMessage({ parcel: { remarks: '  Phone unreachable  ' } })).toBe('Phone unreachable'));
  it('rejects objects rather than printing them as courier messages', () => expect(courierMessage({ note: { customer: 'private' } })).toBeNull());
});

describe('returned item outcomes', () => {
  it('only received good units restock and missing units remain separate', () => expect(validateInspection(3, { restock_qty: 1, damaged_qty: 1, quarantine_qty: 0, missing_qty: 1, disputed_qty: 0 }, { hasVariant: true, damageDetails: 'Broken' })).toBeNull());
  it('unallocated returned units cannot settle', () => expect(validateInspection(3, { restock_qty: 1, damaged_qty: 0, quarantine_qty: 0, missing_qty: 0, disputed_qty: 0 }, { hasVariant: true })).not.toBeNull());
});