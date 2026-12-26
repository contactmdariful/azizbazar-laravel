import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { BUCKETS, BucketKey } from '@/lib/orderLifecycle';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const ATTENTION: BucketKey[] = ['pending_confirmation', 'on_hold', 'delivery_pending', 'inspection_pending', 'damaged_returns', 'follow_up', 'stale_tracking'];

const SHORT: Partial<Record<BucketKey, string>> = {
  all: 'All', pending_confirmation: 'Pending', return_in_transit: 'Returning', returned_to_merchant: 'Return reported',
  inspection_pending: 'Inspect', damaged_returns: 'Damaged', follow_up: 'Follow-up', stale_tracking: 'Stale',
};
const HELP: Partial<Record<BucketKey, string>> = {
  pending_confirmation: 'New orders waiting for a call/confirmation.',
  on_hold: 'Pending orders held until the customer confirms.',
  ready_to_ship: 'Packed and ready for a pickup batch.',
  pickup_pending: 'Courier booked, rider has not taken the parcel yet.',
  in_transit: 'Rider picked up; on the way to the customer.',
  delivery_pending: 'Courier is holding or retrying delivery.',
  return_in_transit: 'Parcel is coming back to you.',
  returned_to_merchant: 'Courier reported a return; physical receipt is not confirmed.',
  inspection_pending: 'Returned items waiting for inspection (opens Returns).',
  damaged_returns: 'Returns found damaged or missing.',
  follow_up: 'Courier notes that need a follow-up.',
  stale_tracking: 'No courier update for 48 hours.',
};

export const useLifecycleCounts = () =>
  useQuery({
    queryKey: ['admin-orders', 'lifecycle-counts'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('order_lifecycle_counts');
      if (error) throw error;
      return (data || {}) as Record<string, number>;
    },
    refetchInterval: 30000,
  });

export interface ExtraQueue { key: string; label: string; count: number; active: boolean; onSelect: () => void }

/** Every queue on one line (count over name); selecting one filters the list. `extra` adds Incomplete and Trash at the end. */
const LifecycleSummaryCards = ({ active, onSelect, extra = [] }: { active: BucketKey | null; onSelect: (b: BucketKey) => void; extra?: ExtraQueue[] }) => {
  const { data, isLoading, error } = useLifecycleCounts();

  const tile = (key: string, label: string, help: string | undefined, count: number | null, isActive: boolean, attention: boolean, pick: () => void) => (
    <Tooltip key={key}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={pick}
          aria-pressed={isActive}
          className={cn(
            'flex min-w-[66px] flex-1 flex-col items-center justify-start rounded-xl border px-1 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isActive ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
            count === 0 && !isActive && 'text-muted-foreground',
            attention && !isActive && 'border-destructive/40',
          )}
        >
          {count === null ? <Skeleton className="h-5 w-6" /> : <span className={cn('text-base font-bold leading-5 tabular-nums', attention && !isActive && 'text-destructive')}>{count}</span>}
          <span className="text-center text-[11px] leading-[13px]">{label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-medium">{label}</p>
        {help && <p className="text-xs text-muted-foreground">{help}</p>}
      </TooltipContent>
    </Tooltip>
  );

  return (
    <TooltipProvider delayDuration={300}>
      {error && <p className="text-sm text-destructive">Could not load order counts: {(error as Error).message}</p>}
      <div className="flex items-stretch gap-1 overflow-x-auto py-0.5 [scrollbar-width:thin]">
        {BUCKETS.map((b) => {
          const count = isLoading ? null : data?.[b.key] ?? 0;
          return tile(b.key, SHORT[b.key] ?? b.label, HELP[b.key], count, active === b.key, ATTENTION.includes(b.key) && !!count, () => onSelect(b.key));
        })}
        {extra.map((e) => tile(e.key, e.label, undefined, e.count, e.active, false, e.onSelect))}
      </div>
    </TooltipProvider>
  );
};

export default LifecycleSummaryCards;
