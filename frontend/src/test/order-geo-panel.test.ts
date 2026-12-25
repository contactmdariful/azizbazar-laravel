import { describe, it, expect } from 'vitest';
import { divisionFor, isValidGeoPostcode, GEO_DISTRICTS } from '@/components/admin/orders/OrderGeoPanel';

describe('OrderGeoPanel helpers', () => {
  it('maps every district to its division', () => {
    expect(divisionFor('dhaka')).toBe('dhaka');
    expect(divisionFor('chattogram')).toBe('chattogram');
    expect(divisionFor('sylhet')).toBe('sylhet');
    expect(divisionFor('rangpur')).toBe('rangpur');
    expect(divisionFor('bogura')).toBe('rajshahi');
  });

  it('returns null for an unknown district', () => {
    expect(divisionFor('')).toBeNull();
    expect(divisionFor('not-a-district')).toBeNull();
  });

  it('lists all 64 districts exactly once, sorted', () => {
    expect(GEO_DISTRICTS).toHaveLength(64);
    const names = GEO_DISTRICTS.map((x) => x.d);
    expect(new Set(names).size).toBe(64);
    expect(names).toEqual([...names].sort());
  });

  it('accepts an empty postcode (optional field) and exactly 4 digits', () => {
    expect(isValidGeoPostcode('')).toBe(true);
    expect(isValidGeoPostcode('1216')).toBe(true);
    expect(isValidGeoPostcode('121')).toBe(false);
    expect(isValidGeoPostcode('12160')).toBe(false);
    expect(isValidGeoPostcode('abcd')).toBe(false);
  });
});
