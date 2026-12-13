import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import ResellerDateFilter, { DateFilterValue } from './ResellerDateFilter';
import { getRangeEnd, getRangeStart, money, ORDER_STATUS_LABEL, ResellerOrder } from './reseller-utils';
import { Banknote, CircleDollarSign, PackageCheck, ShoppingBag, TrendingUp, Wallet } from 'lucide-react';

const cards = [
  { key: 'sales', label: 'Total sales', icon: TrendingUp, tile: 'bg-[hsl(268_82%_58%/0.12)] text-[hsl(268_82%_50%)]' },
  { key: 'today', label: "Today's sales", icon: ShoppingBag, tile: 'bg-[hsl(32_92%_42%/0.12)] text-[hsl(32_92%_40%)]' },
  { key: 'pending', label: 'Pending profit', icon: CircleDollarSign, tile: 'bg-[hsl(160_65%_42%/0.12)] text-[hsl(160_65%_38%)]' },
  { key: 'balance', label: 'Available balance', icon: Wallet, tile: 'bg-[hsl(205_90%_45%/0.12)] text-[hsl(205_90%_42%)]' },
  { key: 'withdrawn', label: 'Total withdrawn', icon: Banknote, tile: 'bg-[hsl(330_75%_55%/0.12)] text-[hsl(330_75%_48%)]' },
  { key: 'orders', label: 'Orders in range', icon: PackageCheck, tile: 'bg-[hsl(4_80%_58%/0.12)] text-[hsl(4_80%_52%)]' },
] as const;

const ResellerOverview = ({ reseller, onOpenOrders }: { reseller: any; onOpenOrders: () => void }) => {
  const [filter, setFilter] = useState<DateFilterValue>({ range: '30d', from: '', to: '' });
  const { data: orders = [] } = useQuery({
    queryKey: ['reseller-overview-orders'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('orders').select('id, order_number, status, created_at, customer_name, customer_phone, shipping_cost, total, reseller_sale_amount, reseller_profit, reseller_profit_state, tracking_code').not('reseller_id', 'is', null).order('created_at', { ascending: true }).limit(1000);
      if (error) throw error;
      return (data || []) as ResellerOrder[];
    },
    refetchInterval: 60000,
  });
  const { data: notices = [] } = useQuery({
    queryKey: ['reseller-active-notices'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('reseller_notices').select('*').order('priority', { ascending: false }).order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const filtered = useMemo(() => {
    const start = getRangeStart(filter.range, filter.from);
    const end = getRangeEnd(filter.range, filter.to);
    return orders.filter((order) => (!start || order.created_at >= start) && (!end || order.created_at <= end));
  }, [orders, filter]);
  const today = new Date().toDateString();
  const valid = filtered.filter((order) => !['cancelled', 'returned'].includes(order.status));
  const values: Record<string, string> = {
    sales: money(valid.reduce((sum, order) => sum + Number(order.reseller_sale_amount || 0), 0)),
    today: money(orders.filter((order) => new Date(order.created_at).toDateString() === today && !['cancelled', 'returned'].includes(order.status)).reduce((sum, order) => sum + Number(order.reseller_sale_amount || 0), 0)),
    pending: money(reseller.pending_balance), balance: money(reseller.wallet_balance), withdrawn: money(reseller.total_withdrawn), orders: String(filtered.length),
  };
  const trend = useMemo(() => {
    const map = new Map<string, { date: string; sales: number; profit: number }>();
    valid.forEach((order) => {
      const key = order.created_at.slice(0, 10);
      const row = map.get(key) || { date: key, sales: 0, profit: 0 };
      row.sales += Number(order.reseller_sale_amount || 0);
      row.profit += Number(order.reseller_profit || 0);
      map.set(key, row);
    });
    return [...map.values()].slice(-31);
  }, [valid]);
  const status = Object.entries(filtered.reduce<Record<string, number>>((acc, order) => ({ ...acc, [order.status]: (acc[order.status] || 0) + 1 }), {})).map(([name, value]) => ({ name: ORDER_STATUS_LABEL[name] || name, value }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-2xl font-semibold">Business overview</h2><p className="text-sm text-muted-foreground">Track sales, earnings and order movement.</p></div><ResellerDateFilter value={filter} onChange={setFilter} /></div>
      {notices.length > 0 && <div className="grid gap-3 lg:grid-cols-2">{notices.map((notice: any) => <div key={notice.id} className="border-l-4 border-primary bg-card px-4 py-3 shadow-sm"><div className="mb-1 flex items-center gap-2"><p className="font-semibold">{notice.title}</p><Badge variant={notice.priority === 'urgent' ? 'destructive' : 'secondary'}>{notice.priority}</Badge></div><p className="text-sm text-muted-foreground whitespace-pre-wrap">{notice.message}</p></div>)}</div>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">{cards.map(({ key, label, icon: Icon, tile }) => <Card key={key} className="border-0 shadow-sm transition-shadow hover:shadow-md"><CardContent className="p-4"><div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${tile}`}><Icon className="h-5 w-5" /></div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{values[key]}</p></CardContent></Card>)}</div>
      <div className="grid gap-4 xl:grid-cols-[1.65fr_1fr]">
        <Card className="border-0 shadow-sm"><CardHeader><CardTitle className="text-base">Sales and profit trend</CardTitle></CardHeader><CardContent>{trend.length ? <ChartContainer config={{ sales: { label: 'Sales', color: 'hsl(var(--primary))' }, profit: { label: 'Profit', color: 'hsl(160 65% 42%)' } }} className="h-[280px] w-full"><AreaChart data={trend}><CartesianGrid vertical={false} /><XAxis dataKey="date" tickFormatter={(v) => v.slice(5)} /><YAxis width={52} /><ChartTooltip content={<ChartTooltipContent />} /><Area type="monotone" dataKey="sales" stroke="var(--color-sales)" fill="var(--color-sales)" fillOpacity={0.16} /><Area type="monotone" dataKey="profit" stroke="var(--color-profit)" fill="var(--color-profit)" fillOpacity={0.1} /></AreaChart></ChartContainer> : <p className="py-24 text-center text-sm text-muted-foreground">No sales in this period.</p>}</CardContent></Card>
        <Card className="border-0 shadow-sm"><CardHeader><CardTitle className="text-base">Order outcomes</CardTitle></CardHeader><CardContent>{status.length ? <><ChartContainer config={{ orders: { label: 'Orders', color: 'hsl(var(--primary))' } }} className="mx-auto h-[210px] max-w-[280px]"><PieChart><ChartTooltip content={<ChartTooltipContent hideLabel />} /><Pie data={status} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} fill="var(--color-orders)" strokeWidth={3} /></PieChart></ChartContainer><div className="flex flex-wrap justify-center gap-2">{status.map((item) => <Badge key={item.name} variant="outline">{item.name}: {item.value}</Badge>)}</div></> : <p className="py-24 text-center text-sm text-muted-foreground">No orders in this period.</p>}</CardContent></Card>
      </div>
      <Card className="border-0 shadow-sm"><CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Recent orders</CardTitle><button className="text-sm font-medium text-primary" onClick={onOpenOrders}>View all</button></CardHeader><CardContent className="space-y-2">{orders.slice(-5).reverse().map((order) => <div key={order.id} className="flex items-center justify-between border-b py-2 last:border-0"><div><p className="text-sm font-medium">{order.order_number}</p><p className="text-xs text-muted-foreground">{order.customer_name} · {new Date(order.created_at).toLocaleDateString()}</p></div><div className="text-right"><p className="text-sm font-semibold">{money(order.reseller_sale_amount)}</p><p className="text-xs text-muted-foreground">{ORDER_STATUS_LABEL[order.status] || order.status}</p></div></div>)}{orders.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No orders yet.</p>}</CardContent></Card>
    </div>
  );
};

export default ResellerOverview;