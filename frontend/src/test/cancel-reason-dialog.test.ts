import { describe, it, expect } from 'vitest';
import { CANCEL_REASONS, cancelReasonLabel } from '@/components/admin/orders/CancelReasonDialog';

describe('CancelReasonDialog', () => {
  it('has 8 distinct reason values', () => {
    const values = CANCEL_REASONS.map((r) => r.value);
    expect(values.length).toBe(8);
    expect(new Set(values).size).toBe(8);
  });

  it('resolves a known reason to its label', () => {
    expect(cancelReasonLabel('no_answer')).toBe('No answer / phone off');
    expect(cancelReasonLabel('out_of_stock')).toBe('Out of stock');
  });

  it('returns null for an unknown or missing reason', () => {
    expect(cancelReasonLabel('not_a_real_reason')).toBeNull();
    expect(cancelReasonLabel(null)).toBeNull();
    expect(cancelReasonLabel(undefined)).toBeNull();
  });
});
