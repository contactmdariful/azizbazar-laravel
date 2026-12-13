import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/** Pending reseller applications + pending withdrawal requests (drives the admin menu bubble). */
export const useResellerPendingCounts = () =>
  useQuery({
    queryKey: ['pending-resellers-count'],
    queryFn: async () => {
      const [a, b] = await Promise.all([
        (supabase as any).from('resellers').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        (supabase as any).from('reseller_withdrawals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      ]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      return { applications: a.count || 0, withdrawals: b.count || 0 };
    },
    refetchInterval: 30000,
    staleTime: 10000,
  });

export const usePendingResellersCount = () => {
  const query = useResellerPendingCounts();
  return { ...query, data: query.data ? query.data.applications + query.data.withdrawals : undefined };
};
