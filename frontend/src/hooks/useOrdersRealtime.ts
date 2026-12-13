import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { COURIER_LABELS, labelFor } from '@/lib/orderLifecycle';

const TABLES = ['orders', 'order_events', 'courier_tracking_events', 'order_returns', 'pickup_batches', 'pickup_batch_items', 'order_courier_notes', 'order_return_items'] as const;
const KEYS = ['admin-orders', 'admin-returns', 'admin-order-stats', 'order-tracking-status', 'webhook-logs', 'courier-feed-health'];

/** Live updates for the admin Orders workspace; falls back to 30s polling when disconnected. */
export function useOrdersRealtime() {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [connectionReason, setConnectionReason] = useState<string | null>('Connecting to live order updates.');
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      await Promise.all(KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
      if (!disposed) setLastUpdate(new Date());
    };
    const flush = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { void refresh(); }, 500);
    };
    let channel = supabase.channel(`orders-live-${Math.random().toString(36).slice(2)}`);
    TABLES.forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
        flush();
        if (table === 'orders' && payload.eventType === 'UPDATE') {
          const n = payload.new as Record<string, unknown>;
          // Default replica identity only sends the old primary key, not old status fields.
          const cached = qc.getQueriesData<{ rows?: Record<string, unknown>[] }>({ queryKey: ['admin-orders', 'page'] })
            .flatMap(([, data]) => data?.rows || []).find((row) => row.id === n.id);
          const o = typeof (payload.old as Record<string, unknown>).courier_status === 'string'
            ? payload.old as Record<string, unknown> : cached;
          if (n.courier_status && o && n.courier_status !== o.courier_status) {
            const label = labelFor(COURIER_LABELS, String(n.courier_status)).label;
            toast({ title: `${n.order_number ?? 'Order'} → ${label}`, description: 'Courier update received' });
          }
        }
      });
    });
    channel.subscribe((status) => {
      if (disposed) return;
      setConnected(status === 'SUBSCRIBED');
      setConnectionReason(status === 'SUBSCRIBED' ? null : status === 'TIMED_OUT'
        ? 'Live connection timed out. Checking saved order updates every 30 seconds.'
        : status === 'CHANNEL_ERROR' ? 'Live connection failed. Checking saved order updates every 30 seconds.'
        : 'Live connection closed. Checking saved order updates every 30 seconds.');
      if (status === 'SUBSCRIBED') void refresh();
    });
    // A subscribed socket can silently miss events; keep detail views and health fresh too.
    const poll = setInterval(() => { void refresh(); }, 30000);
    const resume = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      disposed = true;
      clearInterval(poll); clearTimeout(timer.current);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
      supabase.removeChannel(channel);
    };
  }, [qc]);

  return { connected, lastUpdate, connectionReason };
}
