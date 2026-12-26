import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLifecycleCounts } from '@/components/admin/lifecycle/LifecycleSummaryCards';
import { supabase } from '@/integrations/supabase/client';
import { startOfDay } from '@/lib/bdDate';
import { isSaleStatus } from '@/lib/salesLogic';
import { adminSecondaryGate } from '@/lib/requestGate';
import { LOW_STOCK_THRESHOLD } from '@/hooks/useAdminAlerts';

/**
 * Work-queue counts for the dashboard, from the same lifecycle counts the Orders page shows
 * (Aziz Bazar's order_lifecycle_counts), so the numbers match the queues there.
 */
export function useOrderQueues(userId: string | undefined) {
  const { data: c, isPending } = useLifecycleCounts();
  const data = useMemo(() => {
    if (!userId || !c) return undefined;
    const n = (k: string) => Number(c[k] || 0);
    const byQueue: Record<string, number> = {};
    for (const [key, bucket] of [['delivery_pending', 'delivery_pending'], ['returning', 'return_in_transit'], ['courier_unknown', 'stale_tracking']] as const) {
      if (n(bucket)) byQueue[key] = n(bucket);
    }
    const total = Object.values(byQueue).reduce((a, b) => a + b, 0);
    const firstQueue = Object.keys(byQueue)[0] ?? 'in_transit';
    return {
      counts: { new: n('pending_confirmation'), follow_up: n('follow_up'), to_book: n('ready_to_ship'), awaiting_pickup: n('pickup_pending'), in_transit: n('in_transit') } as Record<string, number>,
      courierAlerts: { total, notes: 0, byQueue, firstQueue },
      courierLoading: false,
    };
  }, [c, userId]);
  return { data, isPending };
}

/** Orders queue (Aziz Bazar lifecycle bucket) for each dashboard work card. */
export const QUEUE_BUCKET: Record<string, string> = {
  new: 'pending_confirmation', follow_up: 'follow_up', to_book: 'ready_to_ship', in_transit: 'in_transit', delivered: 'delivered',
  delivery_pending: 'delivery_pending', returning: 'return_in_transit', courier_unknown: 'stale_tracking',
};

/** Orders whose status became Delivered today (Dhaka day), from the order history. */
async function fetchDeliveredTodayIds(): Promise<string[]> {
  const since = startOfDay(new Date()).toISOString();
  // Aziz Bazar records the delivery time on the order itself (orders.delivered_at).
  const { data, error } = await supabase.from('orders').select('id').eq('is_deleted', false).gte('delivered_at', since).limit(5000);
  if (error) throw error;
  return [...new Set(((data || []) as { id: string }[]).map((e) => e.id))];
}

/** Same list the dashboard's "Delivered today" number counts, so the card and the Orders queue agree. */
export function useDeliveredTodayIds(userId: string | undefined) {
  return useQuery({ queryKey: ['admin-delivered-today-ids', userId], enabled: !!userId, staleTime: 60_000, queryFn: fetchDeliveredTodayIds });
}

export interface TodayStats {
  orders: number;
  /** Value of every order placed today (pending included). */
  placedValue: number;
  /** Value of today's orders that are confirmed, shipped or delivered. */
  confirmedValue: number;
  confirmedToday: number;
  deliveredToday: number;
}

/** Today (Dhaka day): orders placed, their value, and confirmations / deliveries that happened today. */
export function useTodayStats(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-dashboard-today'],
    enabled,
    staleTime: 60_000,
    queryFn: () => adminSecondaryGate(async (): Promise<TodayStats> => {
      const since = startOfDay(new Date()).toISOString();
      const [placed, confirmed, delivered] = await Promise.all([
        supabase.from('orders').select('status, total').eq('is_deleted', false).neq('status', 'abandoned').gte('created_at', since).limit(5000),
        supabase.from('order_events').select('order_id').eq('field', 'status').eq('to_value', 'confirmed').gte('created_at', since).limit(5000),
        supabase.from('orders').select('id').eq('is_deleted', false).gte('delivered_at', since).limit(5000),
      ]);
      if (placed.error) throw placed.error;
      const rows = (placed.data || []) as { status: string; total: number | string }[];
      return {
        orders: rows.length,
        placedValue: rows.reduce((s, o) => s + Number(o.total || 0), 0),
        confirmedValue: rows.filter((o) => isSaleStatus(o.status)).reduce((s, o) => s + Number(o.total || 0), 0),
        confirmedToday: confirmed.error ? 0 : new Set((confirmed.data || []).map((e: { order_id: string }) => e.order_id)).size,
        deliveredToday: delivered.error ? 0 : (delivered.data || []).length,
      };
    }),
  });
}

export interface StockSummary {
  variants: number;
  inStock: number;
  low: number;
  out: number;
}

/** Variant stock split the same way as the Inventory page (low = 1–5, out = 0). */
export function useStockSummary(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-dashboard-stock'],
    enabled,
    staleTime: 60_000,
    queryFn: () => adminSecondaryGate(async (): Promise<StockSummary> => {
      const stocks: number[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('product_variants').select('stock').order('id').range(from, from + 999);
        if (error) throw error;
        stocks.push(...(data || []).map((r: { stock: number }) => Number(r.stock || 0)));
        if (!data || data.length < 1000) break;
      }
      return {
        variants: stocks.length,
        out: stocks.filter((s) => s <= 0).length,
        low: stocks.filter((s) => s > 0 && s <= LOW_STOCK_THRESHOLD).length,
        inStock: stocks.filter((s) => s > LOW_STOCK_THRESHOLD).length,
      };
    }),
  });
}
