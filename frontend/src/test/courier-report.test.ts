import { describe, expect, it } from 'vitest';
import { reportDateRange, reportRate } from '@/lib/courierReport';

describe('courier report rules', () => {
  it('uses all cohort orders as percentage denominator', () => expect(reportRate(3, 20)).toBe('15.0%'));
  it('does not invent a percentage for no orders', () => expect(reportRate(0, 0)).toBe('—'));
  it('includes the complete selected Dhaka day', () => expect(reportDateRange('2026-11-03', '2026-11-03')).toEqual({ _from: '2026-11-02T18:00:00.000Z', _to: '2026-11-03T17:59:59.999Z' }));
  it('rejects reversed reporting windows', () => expect(reportDateRange('2026-11-04', '2026-11-03')).toBeNull());
  it('rejects an empty date', () => expect(reportDateRange('', '2026-11-03')).toBeNull());
});