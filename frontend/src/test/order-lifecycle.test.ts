import { describe, expect, it } from 'vitest';
import { allowedNextStatuses, canTransition, isTrackingStale, validateInspection, inspectionOutcome } from '@/lib/orderLifecycle';

describe('order status transitions', () => {
  it('delivered orders can only become returned', () => expect(allowedNextStatuses({ status: 'delivered' })).toEqual(['returned']));
  it('returned orders are final', () => expect(allowedNextStatuses({ status: 'returned' })).toEqual([]));
  it('a picked-up parcel cannot go back to confirmed', () => {
    expect(canTransition({ status: 'shipped', pickup_status: 'picked_up' }, 'confirmed')).toBe(false);
    expect(canTransition({ status: 'shipped', pickup_status: 'requested' }, 'confirmed')).toBe(true);
  });
  it('pending cannot jump straight to delivered', () => expect(canTransition({ status: 'pending' }, 'delivered')).toBe(false));
});

describe('stale tracking', () => {
  const now = new Date('2026-11-10T12:00:00Z').getTime();
  it('flags shipped parcels not synced for over 48 hours', () =>
    expect(isTrackingStale({ status: 'shipped', consignment_id: 'C1', courier_last_sync_at: '2026-11-08T11:00:00Z' }, now)).toBe(true));
  it('does not flag a recent sync', () =>
    expect(isTrackingStale({ status: 'shipped', consignment_id: 'C1', courier_last_sync_at: '2026-11-09T12:00:00Z' }, now)).toBe(false));
  it('does not flag orders without a courier booking', () =>
    expect(isTrackingStale({ status: 'shipped', consignment_id: null, updated_at: '2026-10-01T00:00:00Z' }, now)).toBe(false));
});

describe('return inspection', () => {
  const zero = { restock_qty: 0, damaged_qty: 0, quarantine_qty: 0, missing_qty: 0, disputed_qty: 0 };
  it('every expected unit needs exactly one outcome', () => {
    expect(validateInspection(2, { ...zero, restock_qty: 1 }, { hasVariant: true })).toMatch(/add up/);
    expect(validateInspection(2, { ...zero, restock_qty: 2 }, { hasVariant: true })).toBeNull();
  });
  it('damaged units need a damage description', () =>
    expect(validateInspection(1, { ...zero, damaged_qty: 1 }, { hasVariant: true })).toMatch(/damage/));
  it('restocking needs a variant', () =>
    expect(validateInspection(1, { ...zero, restock_qty: 1 }, { hasVariant: false })).toMatch(/variant/));
  it('disputed outranks other outcomes', () => expect(inspectionOutcome({ ...zero, restock_qty: 1, disputed_qty: 1 })).toBe('disputed'));
});
