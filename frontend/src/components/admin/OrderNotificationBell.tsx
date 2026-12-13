import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { Bell, Volume2, VolumeX, ChevronRight, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrderAlerts } from '@/hooks/useOrderAlerts';

/** Header bell: pending orders waiting for confirmation, with a new-order sound toggle. */
const OrderNotificationBell = () => {
  const [open, setOpen] = useState(false);
  const { data, isLoading, error, soundOn, toggleSound } = useOrderAlerts();
  const count = data?.count ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative shrink-0" aria-label={`Order notifications: ${count} pending`}>
          <Bell className="h-5 w-5" />
          {count > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold leading-[18px] text-center">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <p className="font-semibold text-sm">Orders waiting</p>
            <p className="text-xs text-muted-foreground">{count} pending confirmation</p>
          </div>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={toggleSound} aria-pressed={soundOn} title="Play a sound when a new order arrives">
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {soundOn ? 'Sound on' : 'Sound off'}
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : error ? (
            <p className="p-4 text-sm text-destructive">Could not load orders.</p>
          ) : !data?.orders.length ? (
            <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted-foreground">
              <Inbox className="h-6 w-6" /> No orders waiting. You're all caught up.
            </div>
          ) : (
            <ul className="divide-y">
              {data.orders.map((o) => (
                <li key={o.id}>
                  <Link to={`/admin/orders?order=${o.id}`} onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/60 transition-colors">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-medium truncate">{o.order_number}</span>
                        {o.reseller_id && <Badge variant="outline" className="h-4 px-1 text-[9px]">Reseller</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        {o.customer_name} · ৳{Number(o.total).toLocaleString()} · {formatDistanceToNow(new Date(o.created_at), { addSuffix: true })}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="border-t p-2">
          <Button asChild variant="ghost" size="sm" className="w-full justify-center text-xs">
            <Link to="/admin/orders?bucket=pending_confirmation" onClick={() => setOpen(false)}>View all pending orders</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default OrderNotificationBell;
