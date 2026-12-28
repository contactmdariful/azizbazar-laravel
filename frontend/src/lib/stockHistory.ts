export interface StockHistoryEntry {
  id: string;
  size: string;
  previous_stock: number;
  new_stock: number;
  adjustment: number;
  reason: string;
  notes: string | null;
  created_at: string;
}

export interface StockMovement {
  id: string;
  quantity: number;
  action: string;
  stock_bucket: string;
  stock_before: number;
  stock_after: number;
  source_order_id: string | null;
  note: string | null;
  created_at: string;
}

const ACTION_LABEL: Record<string, string> = {
  order_take: 'Order',
  order_release: 'Order cancelled',
};

/**
 * One stock history: the changes staff typed in, plus what orders and returns moved on the shelf.
 * A movement without an order is the record of a typed change, which is already in the list.
 */
export function mergeStockHistory(adjustments: StockHistoryEntry[], movements: StockMovement[]): StockHistoryEntry[] {
  const fromOrders = movements
    .filter((m) => m.source_order_id && m.stock_bucket === 'saleable' && m.quantity !== 0)
    .map((m) => ({
      id: m.id,
      size: '',
      previous_stock: m.stock_before,
      new_stock: m.stock_after,
      adjustment: m.quantity,
      reason: ACTION_LABEL[m.action] ?? m.action.replace(/_/g, ' '),
      notes: m.note,
      created_at: m.created_at,
    }));
  return [...adjustments, ...fromOrders].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
