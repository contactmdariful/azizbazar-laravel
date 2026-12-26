import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { Info, Package, RotateCcw, TrendingUp, Truck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export type WorkspaceView = 'orders' | 'pickups' | 'returns' | 'reports';

const VIEWS: { key: WorkspaceView; label: string; icon: typeof Package; help: string; count?: string }[] = [
  { key: 'orders', label: 'Orders', icon: Package, help: 'Confirm, pack and ship. Label created is not the same as picked up — pickup is recorded only when the rider takes the parcel.', count: 'ready_to_ship' },
  { key: 'pickups', label: 'Pickup batches', icon: Truck, help: 'Group Ready to Ship parcels for the rider, then tick what was physically handed over.' },
  { key: 'returns', label: 'Returns & inspection', icon: RotateCcw, help: 'Receive returned parcels, inspect each item, then settle stock. Stock never increases before inspection.', count: 'inspection_pending' },
  { key: 'reports', label: 'Reports', icon: TrendingUp, help: 'Delivery, return and courier-loss numbers for a period.' },
];

interface Props { view: WorkspaceView; onChange: (v: WorkspaceView) => void; connected: boolean; lastUpdate: Date | null; connectionReason?: string | null; leading?: ReactNode; actions?: ReactNode }

const OrdersWorkspaceNav = ({ view, onChange, connected, lastUpdate, connectionReason, leading, actions }: Props) => {
  const { data: counts } = useQuery({
    queryKey: ['admin-orders', 'lifecycle-counts'],
    queryFn: async () => { const { data, error } = await supabase.rpc('order_lifecycle_counts'); if (error) throw error; return (data || {}) as Record<string, number>; },
  });
  const { data: feed, isError: feedError } = useQuery({
    queryKey: ['courier-feed-health'],
    queryFn: async () => {
      const [last, failed] = await Promise.all([
        supabase.from('webhook_logs').select('created_at, processing_result, event').in('processing_result', ['success', 'no_change']).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('webhook_logs').select('created_at, processing_result, error_message, order_number').in('processing_result', ['error', 'invalid_signature', 'order_not_found']).gte('created_at', new Date(Date.now() - 86400000).toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (last.error) throw last.error;
      if (failed.error) throw failed.error;
      return { last: last.data?.created_at as string | undefined, result: last.data?.processing_result, failed: failed.data };
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {leading}
        <div className="flex min-w-0 max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1" role="tablist">
          {VIEWS.map(({ key, label, icon: Icon, count }) => {
            const n = count ? counts?.[count] ?? 0 : 0;
            return (
              <Button variant="ghost" key={key} role="tab" aria-selected={view === key} onClick={() => onChange(key)}
                className={cn('h-8 shrink-0 rounded-md px-3 text-sm font-medium',
                  view === key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                <Icon className="h-4 w-4" />{label}
                {n > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{n}</span>}
              </Button>
            );
          })}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5" title={`${connected ? 'Updates appear automatically' : 'Reconnecting — refreshing every 30 seconds'}${lastUpdate ? ` · updated ${lastUpdate.toLocaleTimeString()}` : ''}`}>
            <span className={cn('h-2 w-2 rounded-full', connected ? 'bg-primary animate-pulse' : 'bg-muted-foreground')} />
            {connected ? 'Live' : 'Reconnecting'}
          </span>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 max-w-full px-2 text-xs text-muted-foreground" aria-label="Courier update details">
                <Info className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)] space-y-3 text-xs">
              <p className="text-sm font-semibold">Courier update details</p>
              <p>{feedError ? 'Check history unavailable' : feed?.last ? `Checked ${formatDistanceToNow(new Date(feed.last), { addSuffix: true })}` : 'No courier check recorded yet'}</p>
              <div className="space-y-2 text-muted-foreground break-words" role="status">
                {!connected && <p>{connectionReason || 'Live connection unavailable. Checking saved order updates every 30 seconds.'}</p>}
                <p>Courier callbacks appear when received. Parcels without a callback are checked automatically every 30 minutes.</p>
                {feed?.result === 'no_change' && <p>The latest check returned the same courier status. No status change was needed.</p>}
                {feedError && <p>Courier check history could not be loaded. The last check cannot be verified.</p>}
                {feed?.failed && <div className="border-t pt-2 space-y-1">
                  <p className="font-medium text-foreground">{feed.failed.processing_result === 'order_not_found' ? 'Unmatched courier callback' : 'Recent courier issue'}</p>
                  <p>{formatDistanceToNow(new Date(feed.failed.created_at), { addSuffix: true })}{feed.failed.order_number ? ` · ${feed.failed.order_number}` : ''}</p>
                  <p>{feed.failed.processing_result === 'order_not_found'
                    ? 'A courier callback did not match a saved order. It was not applied to any order; this does not mean your parcels stopped updating.'
                    : feed.failed.error_message || 'See courier logs for the recorded issue.'}</p>
                </div>}
              </div>
              <Button variant="link" size="sm" className="h-auto px-0" asChild><a href="/admin/settings?tab=webhook-logs">Open courier logs</a></Button>
            </PopoverContent>
          </Popover>
        </div>
        {actions}
    </div>
  );
};

export default OrdersWorkspaceNav;
