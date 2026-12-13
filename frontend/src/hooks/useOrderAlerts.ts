import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { isChimeEnabled, playOrderChime, setChimeEnabled, unlockOrderChime } from '@/lib/orderContact';

export type PendingAlertOrder = { id: string; order_number: string; customer_name: string; total: number; created_at: string; reseller_id: string | null };

/** Pending orders for the admin bell, plus a live chime/toast whenever a new order arrives. */
export function useOrderAlerts() {
  const qc = useQueryClient();
  const [soundOn, setSoundOn] = useState(isChimeEnabled);

  const query = useQuery({
    queryKey: ['admin-orders', 'alerts'],
    queryFn: async () => {
      const { data, count, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, total, created_at, reseller_id', { count: 'exact' })
        .eq('status', 'pending')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(8);
      if (error) throw error;
      return { count: count || 0, orders: (data || []) as PendingAlertOrder[] };
    },
    refetchInterval: 60000,
    staleTime: 10000,
  });

  useEffect(() => {
    const unlock = () => unlockOrderChime();
    window.addEventListener('pointerdown', unlock, { once: true });
    const channel = supabase
      .channel(`order-alerts-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (payload) => {
        const n = payload.new as { status?: string; order_number?: string; customer_name?: string; total?: number };
        qc.invalidateQueries({ queryKey: ['admin-orders', 'alerts'] });
        qc.invalidateQueries({ queryKey: ['pending-orders-count'] });
        if (n.status !== 'pending') return;
        if (isChimeEnabled()) playOrderChime();
        toast({ title: `New order ${n.order_number ?? ''}`.trim(), description: `${n.customer_name ?? 'Customer'} · ৳${n.total ?? 0} — waiting for confirmation` });
      })
      .subscribe();
    return () => { window.removeEventListener('pointerdown', unlock); supabase.removeChannel(channel); };
  }, [qc]);

  const toggleSound = () => {
    const next = !soundOn;
    setChimeEnabled(next);
    setSoundOn(next);
    if (next) playOrderChime();
  };

  return { ...query, soundOn, toggleSound };
}
