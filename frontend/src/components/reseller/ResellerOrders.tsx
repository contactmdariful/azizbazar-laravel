import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import ResellerDateFilter, { DateFilterValue } from './ResellerDateFilter';
import { getRangeEnd, getRangeStart } from './reseller-utils';
import { operationalStage, TONE_CLASSES, OperationalOrder } from '@/lib/orderLifecycle';

const STEPS = ['pending', 'confirmed', 'shipped', 'delivered'];
// Same top-level wording the admin panel uses (STATUS_LABELS in pages/admin/Orders.tsx) — kept in
// sync on purpose so a reseller sees the exact same word for their order's status as staff do.
const LABEL: Record<string, string> = { pending: 'Pending', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned' };

const ResellerOrders = () => {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [filter, setFilter] = useState<DateFilterValue>({ range: 'all', from: '', to: '' });
  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['reseller-orders'],
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('orders')
        .select('id, order_number, status, created_at, customer_name, customer_phone, shipping_zone, shipping_cost, total, reseller_sale_amount, reseller_profit, reseller_profit_state, tracking_code, pickup_status, pickup_source, pickup_verified, fulfillment_status, courier_status, courier_status_raw, order_items(product_name, quantity, size, color)')
        .not('reseller_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data || [];
    },
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const start = getRangeStart(filter.range, filter.from);
    const end = getRangeEnd(filter.range, filter.to);
    return orders.filter((o: any) => (status === 'all' || o.status === status) && (!start || o.created_at >= start) && (!end || o.created_at <= end) && (!term || [o.order_number, o.customer_name, o.customer_phone, o.tracking_code].some((v) => String(v || '').toLowerCase().includes(term))));
  }, [orders, search, status, filter]);

  if (isLoading) return <Loader2 className="mx-auto h-6 w-6 animate-spin" />;

  return (
    <div className="space-y-4">
      <div><h2 className="text-2xl font-semibold">Orders</h2><p className="text-sm text-muted-foreground">Search and filter every order you submitted.</p></div>
      <div className="flex flex-wrap gap-2"><div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9 bg-card" placeholder="Search order, customer or tracking" value={search} onChange={(e) => setSearch(e.target.value)} /></div><Select value={status} onValueChange={setStatus}><SelectTrigger className="w-[160px] bg-card"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{Object.entries(LABEL).map(([key, value]) => <SelectItem key={key} value={key}>{value}</SelectItem>)}</SelectContent></Select><ResellerDateFilter value={filter} onChange={setFilter} /></div>
      {filtered.map((o: any) => {
        const idx = STEPS.indexOf(o.status);
        const bad = o.status === 'cancelled' || o.status === 'returned';
        // Mirrors exactly what the admin order list shows for a 'shipped' order (pickup/in-transit
        // sub-status), so the reseller isn't left looking at a plainer, out-of-sync "Shipped" badge.
        const stage = o.status === 'shipped' ? operationalStage(o as OperationalOrder) : null;
        return (
          <Card key={o.id}>
            <CardContent className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{o.order_number}</p>
                  <p className="text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString()} · {o.customer_name} · 0{String(o.customer_phone).slice(3)}</p>
                </div>
                <Badge variant={bad ? 'destructive' : o.status === 'delivered' ? 'default' : 'secondary'}>{LABEL[o.status] ?? o.status}</Badge>
              </div>
              <p className="text-sm">{o.order_items?.map((i: any) => `${i.product_name}${i.size || i.color ? ` (${[i.size, i.color].filter(Boolean).join('/')})` : ''} × ${i.quantity}`).join(', ')}</p>
              {!bad && (
                <div className="flex gap-1">
                  {STEPS.map((s, i) => (
                    <div key={s} className="flex-1">
                      <div className={`h-1.5 rounded ${i <= idx ? 'bg-primary' : 'bg-muted'}`} />
                      <p className="mt-1 text-[10px] text-muted-foreground">{LABEL[s]}</p>
                    </div>
                  ))}
                </div>
              )}
              {stage && (
                <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[stage.tone]}`}>{stage.label}</span>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <span>Selling: ৳{Number(o.reseller_sale_amount).toFixed(0)}</span>
                <span>Delivery charge: ৳{Number(o.shipping_cost ?? 0).toFixed(0)}</span>
                <span>Collect: ৳{Number(o.total).toFixed(0)}</span>
                <span className={bad ? 'line-through text-muted-foreground' : 'font-medium text-primary'}>
                  Profit: ৳{Number(o.reseller_profit).toFixed(0)} {o.reseller_profit_state === 'credited' ? '(added)' : o.reseller_profit_state === 'pending' ? '(pending)' : ''}
                </span>
                {o.tracking_code && <span>Tracking: {o.tracking_code}</span>}
              </div>
            </CardContent>
          </Card>
        );
      })}
      {!filtered.length && <p className="py-12 text-center text-muted-foreground">No orders match these filters.</p>}
    </div>
  );
};

export default ResellerOrders;
