import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { bdDate, bn, rr, taka } from '@/lib/resellerAdmin';
import { ORDER_STATUS_BN, ORDER_STATUS_TONE } from './types';

interface Res { counts: Record<string, number>; orders: { id: string; order_number: string; customer_name: string; customer_phone: string; status: string; sale: number; profit: number; courier_source: string; created_at: string }[] }
const FILTERS = ['all', 'pending', 'confirmed', 'shipped', 'delivered', 'returned', 'cancelled'];

/** One reseller's orders (latest 200), by status. */
export default function OrdersTab({ id }: { id: string }) {
  const [status, setStatus] = useState('all');
  const { data, isLoading } = useQuery({ queryKey: ['reseller-profile', id, 'orders', status], queryFn: () => rr<Res>('admin_reseller_orders', { _id: id, _status: status }) });
  const total = data ? Object.values(data.counts).reduce((a, b) => a + Number(b), 0) : 0;
  const done = Number(data?.counts.delivered ?? 0); const back = Number(data?.counts.returned ?? 0);
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-1.5 border-b p-3 text-sm">
        {FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => setStatus(f)} aria-pressed={status === f}
            className={`rounded-full px-3 py-1.5 ${status === f ? 'bg-foreground text-background' : 'bg-muted'}`}>
            {f === 'all' ? 'সব' : ORDER_STATUS_BN[f]} {bn(f === 'all' ? total : Number(data?.counts[f] ?? 0))}
          </button>
        ))}
        {done + back > 0 && <span className="ml-auto text-muted-foreground">সব সময়ের রিটার্ন হার: <strong className={back / (done + back) >= 0.25 ? 'text-red-700' : ''}>{bn(Math.round((100 * back) / (done + back)))}%</strong></span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/40 text-left text-muted-foreground"><tr>
            <th scope="col" className="px-4 py-2 font-semibold">অর্ডার</th><th scope="col" className="px-4 py-2 font-semibold">তারিখ</th><th scope="col" className="px-4 py-2 font-semibold">কাস্টমার</th>
            <th scope="col" className="px-4 py-2 font-semibold">বিক্রি</th><th scope="col" className="px-4 py-2 font-semibold">রিসেলারের লাভ</th><th scope="col" className="px-4 py-2 font-semibold">কুরিয়ার</th><th scope="col" className="px-4 py-2 font-semibold">স্ট্যাটাস</th>
          </tr></thead>
          <tbody>
            {isLoading && <tr><td colSpan={7} className="p-4"><Skeleton className="h-24 w-full" /></td></tr>}
            {!isLoading && !data?.orders.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">কোনো অর্ডার নেই</td></tr>}
            {data?.orders.map((o) => (
              <tr key={o.id} className="border-t">
                <td className="px-4 py-2.5"><Link to={`/admin/orders/${o.order_number}`} className="text-primary hover:underline">{o.order_number}</Link></td>
                <td className="px-4 py-2.5 text-muted-foreground">{bdDate(o.created_at)}</td>
                <td className="px-4 py-2.5">{o.customer_name}<div className="text-xs text-muted-foreground">{o.customer_phone}</div></td>
                <td className="px-4 py-2.5">{taka(o.sale)}</td>
                <td className={`px-4 py-2.5 ${o.profit < 0 ? 'text-red-700' : ''}`}>{taka(o.profit)}</td>
                <td className="px-4 py-2.5">{o.courier_source === 'reseller' ? 'নিজের' : 'Aziz Bazar'}</td>
                <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${ORDER_STATUS_TONE[o.status] ?? ''}`}>{ORDER_STATUS_BN[o.status] ?? o.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
