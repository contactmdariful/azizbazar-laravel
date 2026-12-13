import { describe, it, expect } from 'vitest';
import { courierPhoneKey } from '@/lib/courierRating';
import { parseBdCourierHistory } from '../../supabase/functions/_shared/bdcourier-history';

describe('courier rating evidence', () => {
  it('uses the provider overall 83.3% without inventing six successful Steadfast deliveries', () => {
    const result = parseBdCourierHistory({ status: 'success', success_ratio: 83.3, data: {
      pathao: { success_parcel: 2, cancelled_parcel: 1 },
      steadfast: { total_parcel: 6, success_rate: 100 },
    } });
    expect(result?.rating).toBe(83.3);
    expect(result?.totalDeliveries).toBe(3);
    expect(result?.courierData.steadfast).toEqual({ success: 0, cancel: 0, total: 0, volume: 6, rate: 100, countsAvailable: false });
  });
  it('normalizes local and international numbers to the same rating key', () => {
    expect(courierPhoneKey('01763692907')).toBe('8801763692907');
    expect(courierPhoneKey('+880 1763-692907')).toBe('8801763692907');
  });
  it('keeps the live rate-only Steadfast response without presenting zero as a known outcome', () => {
    const result = parseBdCourierHistory({ status: 'success', data: { summary: { success_ratio: 83.33 }, steadfast: { total_parcel: 0, success_parcel: 0, cancelled_parcel: 0, success_ratio: 100 }, pathao: { success_parcel: 2, cancelled_parcel: 1 } } });
    expect(result?.rating).toBe(83.33);
    expect(result?.courierData.steadfast.countsAvailable).toBe(false);
    expect(result?.courierData.steadfast.rate).toBe(100);
  });
  it('falls back to known outcomes only when provider overall rate is absent', () => {
    expect(parseBdCourierHistory({ status: 'success', data: { pathao: { success: 2, cancel: 1 } } })?.rating).toBeCloseTo(66.6667, 3);
    expect(parseBdCourierHistory({ status: 'error' })).toBeNull();
  });
});