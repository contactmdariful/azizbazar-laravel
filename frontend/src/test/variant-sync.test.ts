import { describe, it, expect } from 'vitest';
import { planVariantSync } from '@/lib/variantSync';

describe('planVariantSync', () => {
  it('keeps the existing variant id and only updates its stock when editing a product', () => {
    const plan = planVariantSync(
      [{ id: 'v1', size_id: null, color_id: null, stock: 1982 }],
      [{ size_id: null, color_id: null, stock: 1990 }],
    );
    expect(plan).toEqual({ updates: [{ id: 'v1', stock: 1990 }], inserts: [], obsolete: [] });
  });

  it('does nothing when stock is unchanged', () => {
    const plan = planVariantSync(
      [{ id: 'v1', size_id: 's', color_id: 'c', stock: 5 }],
      [{ size_id: 's', color_id: 'c', stock: 5 }],
    );
    expect(plan).toEqual({ updates: [], inserts: [], obsolete: [] });
  });

  it('inserts new colours with stock and marks removed colours obsolete', () => {
    const plan = planVariantSync(
      [{ id: 'red', size_id: null, color_id: 'red', stock: 3 }],
      [{ size_id: null, color_id: 'blue', stock: 4 }, { size_id: null, color_id: 'green', stock: 0 }],
    );
    expect(plan.inserts).toEqual([{ size_id: null, color_id: 'blue', stock: 4 }]);
    expect(plan.obsolete).toEqual(['red']);
    expect(plan.updates).toEqual([]);
  });

  it('sets an existing variant to zero instead of removing it when stock goes to 0', () => {
    const plan = planVariantSync(
      [{ id: 'v1', size_id: null, color_id: null, stock: 10 }],
      [{ size_id: null, color_id: null, stock: 0 }],
    );
    expect(plan.updates).toEqual([{ id: 'v1', stock: 0 }]);
    expect(plan.obsolete).toEqual([]);
  });
});
