import { describe, expect, it } from 'vitest';
import { mapCourierStatus, validCourierIdentifier } from '../../supabase/functions/_shared/courier-status';

describe('courier status safety', () => {
  it('maps a verified delivery to delivered', () => expect(mapCourierStatus('steadfast', 'delivered', 'shipped')).toBe('delivered'));
  it('does not treat approval-pending delivery as completed', () => expect(mapCourierStatus('steadfast', 'delivered_approval_pending', 'shipped')).toBe('shipped'));
  it('keeps courier pending orders shipped rather than reverting to new orders', () => expect(mapCourierStatus('steadfast', 'pending', 'shipped')).toBe('shipped'));
  it('normalizes provider status casing and spacing', () => expect(mapCourierStatus('pathao', 'Out for Delivery', 'shipped')).toBe('shipped'));
  it('ignores stale transit updates after delivery', () => expect(mapCourierStatus('steadfast', 'in_transit', 'delivered')).toBe('delivered'));
  it('does not reopen cancelled orders', () => expect(mapCourierStatus('steadfast', 'delivered', 'cancelled')).toBe('cancelled'));
  it('allows returns after delivery', () => expect(mapCourierStatus('pathao', 'Returned', 'delivered')).toBe('returned'));
  it('does not guess unknown statuses', () => expect(mapCourierStatus('steadfast', 'unrecognized', 'shipped')).toBeNull());
  it('rejects empty and filter-injection identifiers', () => { expect(validCourierIdentifier('')).toBe(false); expect(validCourierIdentifier('x,tracking_code.neq.null')).toBe(false); expect(validCourierIdentifier('ORD-20261019-1234')).toBe(true); });
});