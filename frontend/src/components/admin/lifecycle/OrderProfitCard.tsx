import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { itemCost, computeOrderPnl, PNL_ORDER_SELECT, type OrderPnl } from '@/lib/profitLoss';
import { fetchCourierRates } from '@/hooks/useReports';

const tk = (v: number) => `${v < 0 ? '−' : ''}৳${Math.abs(Math.round(v)).toLocaleString()}`;
const OUTCOME: Record<OrderPnl['outcome'], string> = {
  delivered: 'Delivered — profit counted',
  returned: 'Returned / refused — loss',
  cancelled_before_pickup: 'Cancelled before pickup — no cost',
  pending: 'Not delivered yet — profit pending',
  ignored: 'Not counted',
};

const OrderProfitCard = ({ orderId }: { orderId: string }) => {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const canEdit = hasPermission('orders.edit');
  const { data } = useQuery({
    queryKey: ['admin-orders', 'pnl', orderId],
    queryFn: async () => {
      const [{ data: order, error }, rates] = await Promise.all([
        supabase.from('orders').select(PNL_ORDER_SELECT + ', courier_charge_source').eq('id', orderId).single(),
        fetchCourierRates(),
      ]);
      if (error) throw error;
      return { order: order as any, rates };
    },
  });
  const [delivery, setDelivery] = useState('');
  const [ret, setRet] = useState('');
  useEffect(() => {
    if (!data) return;
    setDelivery(data.order.courier_delivery_charge?.toString() ?? '');
    setRet(data.order.courier_return_charge?.toString() ?? '');
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('record_order_courier_charges' as any, {
        _order_id: orderId,
        _delivery: delivery === '' ? null : Number(delivery),
        _return: ret === '' ? null : Number(ret),
      });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: 'Courier charges saved' }); qc.invalidateQueries({ queryKey: ['admin-orders'] }); qc.invalidateQueries({ queryKey: ['report-pnl'] }); qc.invalidateQueries({ queryKey: ['accounting-stats'] }); },
    onError: (e: any) => toast({ title: 'Could not save', description: e.message, variant: 'destructive' }),
  });

  if (!data) return null;
  const p = computeOrderPnl(data.order, data.rates);
  const src = data.order.courier_charge_source;
  const lines: [string, number][] = [
    ['Product sales', p.productRevenue], ['Discount', -p.discount], ['Cost of goods', -p.costOfGoods],
  ];
  if (p.outcome === 'delivered') {
    if (p.freeDeliveryCost > 0) lines.push(['Free delivery — courier charge we paid', -p.freeDeliveryCost]);
    else lines.push([`Delivery: customer ৳${p.customerDelivery} − courier ৳${p.courierDelivery}`, p.deliveryNet]);
  }
  if (p.outcome === 'returned') {
    lines.push([`Courier delivery ৳${p.courierDelivery} + return ৳${p.courierReturn}${p.returnLoss < p.courierDelivery + p.courierReturn ? ' − fee collected' : ''}`, -p.returnLoss]);
    if (p.damageLoss) lines.push(['Damaged / missing items', -p.damageLoss]);
  }
  if (p.outcome === 'pending') {
    const outside = data.order.shipping_zone === 'outside_dhaka';
    const est = data.order.courier_delivery_charge != null ? Number(data.order.courier_delivery_charge)
      : outside ? data.rates.outside_dhaka_delivery : data.rates.inside_dhaka_delivery;
    if (p.customerDelivery <= 0) lines.push([`Courier charge we pay (no delivery fee charged) ৳${est}`, -est]);
    else lines.push([`Delivery: customer ৳${p.customerDelivery} − courier ৳${est}`, p.customerDelivery - est]);
  }
  const missingCost = (data.order.order_items ?? []).filter((i: any) => !itemCost(i)).length;
  const total = p.outcome === 'pending' ? p.pendingProfit : p.netProfit;

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-2 flex-wrap">এই অর্ডারের লাভ <Badge variant="outline">{OUTCOME[p.outcome]}</Badge>{p.estimated && <Badge variant="secondary">Courier charge estimated</Badge>}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {p.outcome !== 'cancelled_before_pickup' && p.outcome !== 'ignored' && (
          <div className="space-y-1">
            {(p.outcome === 'returned' ? lines.slice(3) : lines).map(([l, v]) => (
              <div key={l} className="flex justify-between gap-2"><span className="text-muted-foreground">{l}</span><span>{tk(v)}</span></div>
            ))}
            <div className="flex justify-between border-t pt-1 font-semibold"><span>{p.outcome === 'pending' ? 'Expected profit' : 'Net'}</span><span className={total >= 0 ? 'text-primary' : 'text-destructive'}>{tk(total)}</span></div>
          </div>
        )}
        {missingCost > 0 && (
          <p className="text-xs text-destructive">{missingCost}টি প্রোডাক্টের কেনা দাম (Cost price) দেওয়া নেই, তাই লাভ বেশি দেখাচ্ছে। প্রোডাক্ট এডিট করে Cost Price দিন।</p>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs space-y-1"><span className="text-muted-foreground">Courier delivery charge</span>
            <Input className="h-8 w-28" type="number" min={0} value={delivery} disabled={!canEdit} onChange={(e) => setDelivery(e.target.value)} placeholder="auto" /></label>
          <label className="text-xs space-y-1"><span className="text-muted-foreground">Return charge</span>
            <Input className="h-8 w-28" type="number" min={0} value={ret} disabled={!canEdit} onChange={(e) => setRet(e.target.value)} placeholder="if returned" /></label>
          {canEdit && <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>}
          {src && <span className="text-xs text-muted-foreground">Source: {src}</span>}
        </div>
      </CardContent>
    </Card>
  );
};

export default OrderProfitCard;
