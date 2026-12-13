import { describe, expect, it } from 'vitest';
import { mapCourierStatus, mapDetailedCourierStatus } from '../../supabase/functions/_shared/courier-status';
import { hasPickupEvidence, operationalStage } from '@/lib/orderLifecycle';

describe('Steadfast pickup flow: in_review -> pending -> delivered/cancelled', () => {
  it('in_review means booked, waiting for the rider', () => expect(mapDetailedCourierStatus('steadfast', 'in_review')).toBe('booked'));
  it('pending means the rider has the parcel (in transit)', () => expect(mapDetailedCourierStatus('steadfast', 'pending')).toBe('in_transit'));
  it('delivered is delivered', () => expect(mapDetailedCourierStatus('steadfast', 'delivered')).toBe('delivered'));
  it('cancelled starts a return', () => expect(mapDetailedCourierStatus('steadfast', 'cancelled')).toBe('return_initiated'));
  it('a late pending callback cannot reopen a delivered order', () => expect(mapCourierStatus('steadfast', 'pending', 'delivered')).toBe('delivered'));
  it('a late pending callback cannot reopen a cancelled order', () => expect(mapCourierStatus('steadfast', 'pending', 'cancelled')).toBe('cancelled'));
  it('a synced pending order counts as picked up and shows In transit', () => {
    const o = { status: 'shipped', pickup_status: 'picked_up', pickup_source: 'courier_progress', courier_status: 'in_transit', courier_status_raw: 'pending' };
    expect(hasPickupEvidence(o)).toBe(true);
    expect(operationalStage(o).label).toBe('In transit');
  });
  it('a booked-only order still shows Awaiting pickup', () => {
    expect(operationalStage({ status: 'shipped', pickup_status: 'requested', fulfillment_status: 'label_created', courier_status: 'booked', courier_status_raw: 'in_review' }).label).toBe('Awaiting pickup');
  });
});
