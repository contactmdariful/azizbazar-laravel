export interface ExistingVariantRow {
  id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
}

export interface DesiredVariant {
  size_id: string | null;
  color_id: string | null;
  stock: number;
}

export interface VariantSyncPlan {
  updates: Array<{ id: string; stock: number }>;
  inserts: DesiredVariant[];
  /** Rows no longer offered: delete, or zero their stock when history references them. */
  obsolete: string[];
}

const keyOf = (v: { size_id: string | null; color_id: string | null }) => `${v.size_id ?? ''}|${v.color_id ?? ''}`;

/**
 * Plans an in-place variant save. Existing rows keep their IDs because stock movements,
 * returns and adjustments reference them, so they must never be deleted and re-created.
 */
export const planVariantSync = (existing: ExistingVariantRow[], desiredInput: DesiredVariant[]): VariantSyncPlan => {
  const existingByKey = new Map<string, ExistingVariantRow[]>();
  for (const row of existing) {
    const list = existingByKey.get(keyOf(row)) || [];
    list.push(row);
    existingByKey.set(keyOf(row), list);
  }

  const desired = new Map<string, DesiredVariant>();
  for (const v of desiredInput) {
    desired.set(keyOf(v), { size_id: v.size_id, color_id: v.color_id, stock: Math.max(0, Math.floor(Number(v.stock) || 0)) });
  }

  const plan: VariantSyncPlan = { updates: [], inserts: [], obsolete: [] };
  for (const [key, v] of desired) {
    const [keep, ...duplicates] = existingByKey.get(key) || [];
    plan.obsolete.push(...duplicates.map(d => d.id));
    if (keep) {
      if (keep.stock !== v.stock) plan.updates.push({ id: keep.id, stock: v.stock });
    } else if (v.stock > 0) {
      plan.inserts.push(v);
    }
  }
  for (const [key, rows] of existingByKey) {
    if (!desired.has(key)) plan.obsolete.push(...rows.map(r => r.id));
  }
  return plan;
};
