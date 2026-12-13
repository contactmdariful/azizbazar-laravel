import { describe, expect, it } from 'vitest';
import { customerOrderNote, withSavedOrderNote } from '../../supabase/functions/_shared/order-notes';

describe('incomplete order note separation', () => {
  const recoveryNote = JSON.stringify({ cart_data: [{ productId: 'product-1', quantity: 1, price: 690 }], source: 'abandoned_checkout', rating: 88, rating_source: 'courier' });

  it('never shows recovery data as a customer or courier note', () => {
    expect(customerOrderNote(recoveryNote)).toBeUndefined();
    expect(customerOrderNote('{"cart_data":[{"productId":"product-1"')).toBeUndefined();
  });

  it('preserves recovery cart data for subsequent order confirmation', () => {
    customerOrderNote(recoveryNote);
    expect(JSON.parse(recoveryNote).cart_data).toEqual([{ productId: 'product-1', quantity: 1, price: 690 }]);
  });

  it('preserves genuine delivery instructions', () => {
    expect(customerOrderNote('  Call before delivery.  ')).toBe('Call before delivery.');
    expect(customerOrderNote('[Gate 2] Call before delivery')).toBe('[Gate 2] Call before delivery');
  });

  it('blocks structured metadata and handles missing notes', () => {
    expect(customerOrderNote('{"rating":88}')).toBeUndefined();
    expect(customerOrderNote('[{"price":690}]')).toBeUndefined();
    expect(customerOrderNote(null)).toBeUndefined();
    expect(customerOrderNote('')).toBeUndefined();
  });

  it('overrides stale browser notes before any courier provider receives them', () => {
    expect(withSavedOrderNote({ special_instruction: recoveryNote }, recoveryNote).special_instruction).toBeUndefined();
    expect(withSavedOrderNote({ special_instruction: recoveryNote }, 'Call before delivery').special_instruction).toBe('Call before delivery');
    expect(withSavedOrderNote({ special_instruction: 'stale note' }, null).special_instruction).toBeUndefined();
  });
});