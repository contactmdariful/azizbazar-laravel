import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/**
 * "Who's working on this order" presence/hard-lock, ported from the Zabely sister codebase's
 * `frontend/src/hooks/useOrderLock.ts`. Simple polling against the `order-lock` function
 * (backend/app/Functions/OrderLock.php) — no websocket/broadcast infra.
 */

const BEAT_MS = 30_000; // heartbeat interval while an order-detail view is open
const LIST_POLL_MS = 15_000; // list poll interval for the orders-list badge

export interface OrderLockHolder {
  order_id: string;
  user_id: string;
  user_name: string;
  mine?: boolean;
}

async function invoke(action: string, body: Record<string, unknown> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('order-lock', { body: { action, ...body } });
  if (error) throw error;
  return data;
}

/**
 * Call once per mounted order-detail view. Acquires the lock immediately, refreshes every
 * 30s and whenever the tab becomes visible again, and releases it on unmount. If the lock
 * service itself is unreachable, the order is treated as unlocked rather than blocking the
 * page — a presence feature must never be able to brick order editing.
 */
export function useOrderLock(orderId: string | undefined) {
  const [holder, setHolder] = useState<OrderLockHolder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const acquire = async (force = false): Promise<boolean> => {
    if (!orderId) return true;
    try {
      const data = await invoke('acquire', { order_id: orderId, force });
      setError(null);
      if (data?.ok === false) { setHolder(data.holder ?? null); return false; }
      setHolder(null); // we hold it now
      return true;
    } catch (e) {
      // Fail-open: an unreachable lock service never blocks the page.
      setError((e as Error)?.message || 'lock service unreachable');
      setHolder(null);
      return true;
    }
  };

  useEffect(() => {
    if (!orderId) return;
    let disposed = false;
    void acquire();
    const timer = window.setInterval(() => { if (!disposed) void acquire(); }, BEAT_MS);
    const onVisible = () => { if (!disposed && document.visibilityState === 'visible') void acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      // Non-awaited: release is best-effort, the page is already unmounting.
      void invoke('release', { order_id: orderId }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  return { holder, locked: !!holder, error, takeOver: () => acquire(true) };
}

/** Orders-list badge data: which orders currently have a live lock held by someone else. */
export function useOrderLocks(enabled = true) {
  return useQuery({
    queryKey: ['admin-order-locks'],
    queryFn: async () => {
      const data = await invoke('list');
      return (data?.locks ?? []) as OrderLockHolder[];
    },
    enabled,
    refetchInterval: LIST_POLL_MS,
    staleTime: 10_000,
    retry: false,
  });
}
