import { describe, it, expect, vi } from 'vitest';
import { goOrder } from './goOrder';

describe('landing order button tracking', () => {
  it('tells the order form that an order button was pressed', () => {
    const seen = vi.fn();
    window.addEventListener('zb:lp-order', seen);
    goOrder();
    expect(seen).toHaveBeenCalledTimes(1);
    window.removeEventListener('zb:lp-order', seen);
  });
});
