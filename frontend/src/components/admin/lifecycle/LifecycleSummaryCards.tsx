import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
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

/** One-row queue pills; selecting one filters the table to that queue. */
const LifecycleSummaryCards = ({ active, onSelect }: { active: BucketKey; onSelect: (b: BucketKey) => void }) => {
  const { data, isLoading, error } = useLifecycleCounts();
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = () => {
    const el = ref.current; if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [data]);

  if (error) return <p className="text-sm text-destructive">Could not load order counts: {(error as Error).message}</p>;
  const scroll = (d: number) => ref.current?.scrollBy({ left: d * 240, behavior: 'smooth' });

  return (
    <TooltipProvider delayDuration={300}>
      <div className="relative">
        {edges.left && (
          <button type="button" aria-label="Scroll left" onClick={() => scroll(-1)}
            className="absolute left-0 top-0 z-10 flex h-full w-10 items-center justify-start bg-gradient-to-r from-background via-background/90 to-transparent">
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        <div ref={ref} onScroll={update} className="flex gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {BUCKETS.map((b) => {
            const count = data?.[b.key] ?? 0;
            const isActive = active === b.key;
            const attention = ATTENTION.includes(b.key) && count > 0;
            const muted = count === 0 && b.key !== 'all' && !isActive;
            return (
              <Tooltip key={b.key}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => onSelect(b.key)}
                    aria-pressed={isActive}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
                      muted && 'text-muted-foreground opacity-70',
                      attention && !isActive && 'border-destructive/40',
                    )}
                  >
                    {attention && <span className={cn('h-1.5 w-1.5 rounded-full', isActive ? 'bg-primary-foreground' : 'bg-destructive')} />}
                    <span className="whitespace-nowrap">{SHORT[b.key] ?? b.label}</span>
                    {isLoading ? <Skeleton className="h-4 w-5" /> : (
                      <span className={cn('rounded-full px-1.5 text-xs font-semibold tabular-nums',
                        isActive ? 'bg-primary-foreground/20' : attention ? 'bg-destructive/10 text-destructive' : 'bg-muted')}>{count}</span>
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-medium">{b.label}</p>
                  {HELP[b.key] && <p className="text-xs text-muted-foreground">{HELP[b.key]}</p>}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
        {edges.right && (
          <button type="button" aria-label="Scroll right" onClick={() => scroll(1)}
            className="absolute right-0 top-0 z-10 flex h-full w-10 items-center justify-end bg-gradient-to-l from-background via-background/90 to-transparent">
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </TooltipProvider>
  );
};

export default LifecycleSummaryCards;
