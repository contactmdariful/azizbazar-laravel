import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/** Pending reseller applications, withdrawal requests and support tickets to answer (drive the admin menu bubbles). */
export const useResellerPendingCounts = () =>
  useQuery({
    queryKey: ['pending-resellers-count'],
    queryFn: async () => {
      const [a, b, t] = await Promise.all([
        (supabase as any).from('resellers').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        (supabase as any).from('reseller_withdrawals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        // Support tickets waiting for our reply (server-only table, counted by the support RPC).
        supabase.rpc('admin_tickets_list' as never, { _status: 'needs_reply' } as never).then((r: any) => r.data?.counts?.needs_reply ?? 0, () => 0),
      ]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      return { applications: a.count || 0, withdrawals: b.count || 0, tickets: Number(t) || 0 };
    },
    refetchInterval: 30000,
    staleTime: 10000,
  });

export const usePendingResellersCount = () => {
  const query = useResellerPendingCounts();
  return { ...query, data: query.data ? query.data.applications + query.data.withdrawals : undefined };
};
