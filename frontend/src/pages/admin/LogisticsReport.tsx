import { Fragment } from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format, startOfMonth, subDays } from 'date-fns';
import CourierOutcomesReport from '@/components/admin/lifecycle/CourierOutcomesReport';
import { reportDateRange } from '@/lib/courierReport';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

type Report = Record<string, number>;
const money = (n: number | undefined) => `৳${Math.round(Number(n || 0)).toLocaleString('en-US')}`;

const COUNTS: { key: string; label: string; bucket?: string }[] = [
  { key: 'pending_pickup', label: 'Pending pickup', bucket: 'ready_to_ship' },
  { key: 'handed_to_courier', label: 'Handed to courier', bucket: 'in_transit' },
  { key: 'delivered', label: 'Delivered', bucket: 'delivered' },
  { key: 'failed_deliveries', label: 'Failed deliveries', bucket: 'delivery_pending' },
  { key: 'customer_refused', label: 'Customer refusals', bucket: 'delivery_pending' },
  { key: 'returns_in_transit', label: 'Returns on the way', bucket: 'return_in_transit' },
  { key: 'awaiting_inspection', label: 'Awaiting inspection', bucket: 'inspection_pending' },
  { key: 'damaged_returns', label: 'Damaged / missing returns', bucket: 'damaged_returns' },
];

const LogisticsReport = ({ embedded = false }: { embedded?: boolean } = {}) => {
  const Shell = embedded ? Fragment : AdminLayout;
  const [from, setFrom] = useState(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [to, setTo] = useState(format(new Date(), 'yyyy-MM-dd'));
  const range = reportDateRange(from, to);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-orders', 'logistics-report', from, to],
    enabled: !!range,
    queryFn: async () => {
      if (!range) throw new Error('Select a valid date range');
      const { data, error } = await supabase.rpc('logistics_report', range);
      if (error) throw error;
      return data as Report;
    },
  });
  const preset = (days: number) => { setFrom(format(subDays(new Date(), days - 1), 'yyyy-MM-dd')); setTo(format(new Date(), 'yyyy-MM-dd')); };

  return (
    <Shell>
      <AdminPageHeader title="Courier outcomes & logistics" description="Orders created in the selected period. Actual amounts come from courier data; estimates are labelled." />
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="space-y-1"><Label htmlFor="from">From</Label><Input id="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" /></div>
        <div className="space-y-1"><Label htmlFor="to">To</Label><Input id="to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" /></div>
        <Button variant="outline" size="sm" onClick={() => preset(7)}>Last 7 days</Button>
        <Button variant="outline" size="sm" onClick={() => preset(30)}>Last 30 days</Button>
      </div>
      {!range && <p role="alert" className="text-sm text-destructive mb-4">Select a valid date range.</p>}
      {range && <CourierOutcomesReport range={range} />}
      {error && <p className="text-sm text-destructive mb-4">Could not load the report: {(error as Error).message}</p>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {COUNTS.map((c) => (
          <Link key={c.key} to={c.bucket ? `/admin/orders?bucket=${c.bucket}` : '#'} className="rounded-md border bg-card p-3 hover:bg-accent">
            <div className="text-xs text-muted-foreground">{c.label}</div>
            {isLoading ? <Skeleton className="h-7 w-12 mt-1" /> : <div className="text-2xl font-semibold tabular-nums">{data?.[c.key] ?? 0}</div>}
          </Link>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Delivery charges</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span>Actual <span className="text-xs text-muted-foreground">({data?.delivery_charge_actual_count ?? 0} orders)</span></span><span className="font-medium">{money(data?.delivery_charge_actual)}</span></div>
            <div className="flex justify-between"><span>Estimate <Badge variant="outline" className="text-[10px] ml-1">estimate</Badge></span><span>{money(data?.delivery_charge_estimate)}</span></div>
            <p className="text-xs text-muted-foreground">Estimate uses the delivery fee charged to the customer for collected parcels without a courier charge.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Return charges</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span>Actual <span className="text-xs text-muted-foreground">({data?.return_charge_actual_count ?? 0} orders)</span></span><span className="font-medium">{money(data?.return_charge_actual)}</span></div>
            <div className="flex justify-between"><span>Returns without a charge recorded</span><span>{data?.returns_without_charge ?? 0}</span></div>
            <p className="text-xs text-muted-foreground">The courier does not send return charges automatically; they are only counted when recorded.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Courier-related losses</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span>Damaged / quarantined units</span><span>{data?.damaged_units ?? 0}</span></div>
            <div className="flex justify-between"><span>Missing units</span><span>{data?.missing_units ?? 0}</span></div>
            <div className="flex justify-between"><span>Loss at cost (actual)</span><span className="font-medium">{money(data?.loss_value_actual)}</span></div>
            <div className="flex justify-between"><span>Loss at sale price <Badge variant="outline" className="text-[10px] ml-1">estimate</Badge></span><span>{money(data?.loss_value_estimate)}</span></div>
            <p className="text-xs text-muted-foreground">Sale price is used only where the product cost was not recorded.</p>
          </CardContent>
        </Card>
      </div>
    </Shell>
  );
};

export default LogisticsReport;
