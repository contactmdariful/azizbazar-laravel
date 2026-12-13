import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { CourierOutcomesReport as Report, reportRate } from '@/lib/courierReport';
import { COURIER_LABELS, RETURN_LABELS, NOTE_REASONS } from '@/lib/orderLifecycle';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

const COUNTS = [
  ['total', 'Orders'], ['picked_up', 'Verified pickup'], ['awaiting_pickup', 'Awaiting pickup'],
  ['delivered', 'Delivered'], ['partial_delivered', 'Partial delivery'], ['cancelled', 'Cancelled'],
  ['returns', 'Returns'], ['received_returns', 'Physically received'],
] as const;
const labels: Record<string, string> = {
  verified: 'Verified handover', unverified: 'Pickup unverified', awaiting_pickup: 'Awaiting pickup',
  not_collected: 'Not collected', not_reported: 'Not reported', settled: 'Inspection settled', received: 'Physically received',
  pending: 'In transit (with courier)', delivered_approval_pending: 'Delivery · approval pending',
  partial_delivered_approval_pending: 'Partial delivery · approval pending', cancelled_approval_pending: 'Cancellation · approval pending',
};

export default function CourierOutcomesReport({ range }: { range: { _from: string; _to: string } }) {
  const [courier, setCourier] = useState('all');
  const { data: couriers = [] } = useQuery({
    queryKey: ['admin-orders', 'report-couriers'],
    queryFn: async () => { const r = await supabase.from('couriers').select('id,name').order('name'); if (r.error) throw r.error; return r.data; },
  });
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-orders', 'courier-outcomes', range, courier],
    queryFn: async () => {
      const r = await supabase.rpc('courier_outcomes_report', { ...range, _courier_id: courier === 'all' ? undefined : courier });
      if (r.error) throw r.error;
      return r.data as unknown as Report;
    },
  });
  return <section className="mb-8 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Courier outcomes</h2>
      <Select value={courier} onValueChange={setCourier}><SelectTrigger className="w-52" aria-label="Report courier"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All couriers</SelectItem>{couriers.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
    </div>
    <p className="text-xs text-muted-foreground">Current outcomes of orders created in the selected period (Dhaka time). Pickup, delivery, cancellation and returns can overlap; percentages use all orders in the row.</p>
    {isLoading ? <Skeleton className="h-24 w-full" /> : error ? <div role="alert" className="flex items-center gap-3 text-sm text-destructive">Could not load courier outcomes.<Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button></div> : data && <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">{COUNTS.map(([key,label]) => <div key={key} className="border-l-2 border-primary pl-3 py-1"><p className="text-xs text-muted-foreground">{label}</p><p className="text-2xl font-semibold tabular-nums">{data.summary[key]}</p></div>)}</div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground"><span>Cancelled without verified pickup: <strong className="text-foreground">{data.summary.cancelled_before_pickup}</strong></span><span>Cancelled after pickup: <strong className="text-foreground">{data.summary.cancelled_after_pickup}</strong></span><span>Problem orders: <strong className="text-destructive">{data.summary.problem_orders} ({reportRate(data.summary.problem_orders,data.summary.total)})</strong></span><span>Return inspection settled: <strong className="text-foreground">{data.summary.settled_returns}</strong></span></div>
      {!data.summary.total ? <p className="py-6 text-sm text-muted-foreground">No orders in this period for the selected courier.</p> : <>
        <Table><TableHeader><TableRow>{['Courier','Orders','Pickup','Delivered','Partial','Cancelled','Returns','Received','Problem rate'].map(h => <TableHead className="whitespace-nowrap" key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{data.couriers.map(c => <TableRow key={c.courier_id || 'unassigned'}><TableCell className="font-medium whitespace-nowrap">{c.courier_name}</TableCell>{(['total','picked_up','delivered','partial_delivered','cancelled','returns','received_returns'] as const).map(k => <TableCell className="tabular-nums" key={k}>{c[k]}</TableCell>)}<TableCell className="text-destructive font-medium tabular-nums">{reportRate(c.problem_orders,c.total)} <span className="text-muted-foreground font-normal">({c.problem_orders})</span></TableCell></TableRow>)}</TableBody></Table>
        <div className="grid gap-6 lg:grid-cols-2">
          <div><h3 className="font-semibold text-sm mb-2">Status breakdown</h3><Table><TableHeader><TableRow><TableHead>Stage</TableHead><TableHead>Status</TableHead><TableHead>Orders</TableHead></TableRow></TableHeader><TableBody>{data.stages.map(s => <TableRow key={`${s.kind}-${s.status}`}><TableCell className="capitalize">{s.kind}</TableCell><TableCell className="break-words">{labels[s.status] || (s.kind === 'return' ? RETURN_LABELS[s.status]?.label : COURIER_LABELS[s.status]?.label) || s.status.replace(/_/g,' ')}</TableCell><TableCell className="tabular-nums">{s.orders}</TableCell></TableRow>)}</TableBody></Table></div>
          <div><h3 className="font-semibold text-sm mb-2">Recorded return reasons</h3><p className="text-xs text-muted-foreground mb-2">One category per return order, using its latest categorized note. Unclassified includes missing or free-text reasons; no reason is guessed.</p>{!data.reasons.length ? <p className="text-sm text-muted-foreground py-4">No returns recorded.</p> : <Table><TableHeader><TableRow><TableHead>Reason</TableHead><TableHead>Orders</TableHead><TableHead>Share of returns</TableHead></TableRow></TableHeader><TableBody>{data.reasons.map(r => <TableRow key={r.reason}><TableCell>{NOTE_REASONS[r.reason] || 'Unclassified / not recorded'}</TableCell><TableCell>{r.orders}</TableCell><TableCell>{reportRate(r.orders,data.summary.returns)}</TableCell></TableRow>)}</TableBody></Table>}</div>
        </div>
      </>}
    </>}
  </section>;
}