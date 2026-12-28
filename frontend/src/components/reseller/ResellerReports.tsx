import CopyOrderId from '@/components/CopyOrderId';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Download, Loader2, BarChart3 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import ResellerDateFilter, { DateFilterValue } from './ResellerDateFilter';
import { getRangeEnd, getRangeStart, money, ORDER_STATUS_LABEL, ResellerOrder } from './reseller-utils';
import { PageHead } from './rui';

/** Real profit: credited on delivery + a customer advance the reseller already holds (website orders). */
const realProfit = (o: any) => Number(o.reseller_profit || 0) + (o.courier_source === 'reseller' ? 0 : Number(o.reseller_customer_paid || 0) - Number(o.reseller_advance_prepaid || 0));

const ResellerReports = ({ reseller }: { reseller: any }) => {
  const [filter, setFilter] = useState<DateFilterValue>({ range: '30d', from: '', to: '' });
  const { data: orders = [], isLoading } = useQuery({
    queryKey: ['reseller-report-orders'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('orders').select('id, order_number, status, created_at, customer_name, customer_phone, shipping_cost, total, reseller_sale_amount, reseller_profit, reseller_profit_state, reseller_customer_paid, reseller_advance_prepaid, courier_source, tracking_code').not('reseller_id', 'is', null).order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      return (data || []) as ResellerOrder[];
    },
  });
  const rows = useMemo(() => {
    const start = getRangeStart(filter.range, filter.from);
    const end = getRangeEnd(filter.range, filter.to);
    return orders.filter((order) => (!start || order.created_at >= start) && (!end || order.created_at <= end));
  }, [orders, filter]);
  const completed = rows.filter((order) => order.status === 'delivered');
  const failed = rows.filter((order) => ['cancelled', 'returned'].includes(order.status));
  const sales = rows.filter((order) => !['cancelled', 'returned'].includes(order.status)).reduce((sum, order) => sum + Number(order.reseller_sale_amount || 0), 0);
  const profit = rows.filter((order) => order.status === 'delivered').reduce((sum, order) => sum + realProfit(order), 0);

  const download = () => {
    const doc = new jsPDF();
    doc.setFontSize(18); doc.text(reseller.business_name || 'Reseller Report', 14, 18);
    doc.setFontSize(10); doc.text(`Sales report generated ${new Date().toLocaleString()}`, 14, 26);
    doc.text(`Orders: ${rows.length}   Delivered: ${completed.length}   Returned/Cancelled: ${failed.length}`, 14, 34);
    doc.text(`Sales: BDT ${sales.toLocaleString()}   Delivered profit: BDT ${profit.toLocaleString()}`, 14, 41);
    autoTable(doc, { startY: 48, head: [['Order', 'Date', 'Customer', 'Status', 'Sale', 'Profit']], body: rows.map((order) => [order.order_number, new Date(order.created_at).toLocaleDateString(), order.customer_name, ORDER_STATUS_LABEL[order.status] || order.status, Number(order.reseller_sale_amount || 0).toLocaleString(), realProfit(order).toLocaleString()]), styles: { fontSize: 8 }, headStyles: { fillColor: [5, 150, 105] } });
    doc.save(`reseller-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  if (isLoading) return <Loader2 className="mx-auto h-6 w-6 animate-spin" />;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><PageHead icon={BarChart3} tone="amber" title="Reports" sub="Review performance and export order-level records." /><div className="flex flex-wrap gap-2"><ResellerDateFilter value={filter} onChange={setFilter} /><Button onClick={download} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Download PDF</Button></div></div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Sales</p><p className="text-xl font-semibold">{money(sales)}</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Delivered profit</p><p className="text-xl font-semibold">{money(profit)}</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Delivered</p><p className="text-xl font-semibold">{completed.length}</p></CardContent></Card><Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Returned / cancelled</p><p className="text-xl font-semibold">{failed.length}</p></CardContent></Card></div>
    <Card><CardHeader><CardTitle className="text-base">Order breakdown</CardTitle></CardHeader><CardContent className="overflow-x-auto p-0"><table className="w-full text-sm"><thead><tr className="border-b text-left text-muted-foreground"><th className="p-4">Order</th><th className="p-4">Date</th><th className="p-4">Customer</th><th className="p-4">Status</th><th className="p-4 text-right">Sale</th><th className="p-4 text-right">Profit</th></tr></thead><tbody>{rows.map((order) => <tr key={order.id} className="border-b last:border-0"><td className="whitespace-nowrap p-4 font-medium">{order.order_number} <CopyOrderId value={order.order_number} /></td><td className="p-4">{new Date(order.created_at).toLocaleDateString()}</td><td className="p-4">{order.customer_name}</td><td className="p-4">{ORDER_STATUS_LABEL[order.status] || order.status}</td><td className="p-4 text-right">{money(order.reseller_sale_amount)}</td><td className="p-4 text-right">{money(realProfit(order))}</td></tr>)}{!rows.length && <tr><td colSpan={6} className="p-12 text-center text-muted-foreground">No orders in this period.</td></tr>}</tbody></table></CardContent></Card>
  </div>;
};

export default ResellerReports;
