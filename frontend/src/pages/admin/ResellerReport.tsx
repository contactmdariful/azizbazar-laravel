import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import AdminLayout from '@/components/admin/AdminLayout';
import { Skeleton } from '@/components/ui/skeleton';
import { bn, rr, taka, type ResellerRow } from '@/lib/resellerAdmin';

interface Res { top: ResellerRow[]; returns: ResellerRow[]; months: { month: string; sales: number; orders: number; delivered: number; profit_paid_out: number; active: number }[] }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mName = (ym: string) => `${MONTHS[Number(ym.slice(5)) - 1]} ${bn(ym.slice(2, 4))}`;

/** Admin → Resellers → Report: who sells, who returns, money paid out by month. */
export default function ResellerReport() {
  const { data, isLoading } = useQuery({ queryKey: ['admin-resellers', 'report'], queryFn: () => rr<Res>('admin_resellers_report') });
  const chart = (data?.months ?? []).map((m) => ({ ...m, label: mName(m.month) }));
  return (
    <AdminLayout>
      <div className="space-y-4">
        <div><h1 className="text-2xl font-bold">Reseller Report</h1><p className="text-sm text-muted-foreground">Who sells most, who returns most, and how much was paid out each month</p></div>
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 text-sm font-semibold">Reseller sales and paid withdrawals (last 6 months)</h2>
          {isLoading ? <Skeleton className="h-56 w-full" /> : (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 4, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis width={64} tick={{ fontSize: 11 }} allowDecimals={false} tickFormatter={(v: number) => (v >= 1000 ? `৳${bn(+(v / 1000).toFixed(v >= 10000 ? 0 : 1))}k` : `৳${bn(v)}`)} />
                  <Tooltip formatter={(v: number, n: string) => [taka(v), n === 'sales' ? 'Sales' : 'Paid withdrawals']} />
                  <Bar dataKey="sales" fill="#EA6A12" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="profit_paid_out" fill="#2563EB" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-muted-foreground"><tr><th scope="col" className="py-1.5 font-semibold">Month</th><th scope="col" className="py-1.5 font-semibold">Sales</th><th scope="col" className="py-1.5 font-semibold">Orders</th><th scope="col" className="py-1.5 font-semibold">Delivered</th><th scope="col" className="py-1.5 font-semibold">Active resellers</th><th scope="col" className="py-1.5 font-semibold">Paid withdrawals</th></tr></thead>
              <tbody>{(data?.months ?? []).map((m) => <tr key={m.month} className="border-t"><td className="py-1.5">{mName(m.month)}</td><td>{taka(m.sales)}</td><td>{bn(m.orders)}</td><td>{bn(m.delivered)}</td><td>{bn(m.active)}</td><td>{taka(m.profit_paid_out)}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 text-sm font-semibold">Top resellers this month</h2>
            {!data?.top.length && <p className="text-sm text-muted-foreground">No reseller orders this month yet.</p>}
            <ol className="divide-y text-sm">{data?.top.map((r, i) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2"><span><span className="mr-2 text-muted-foreground">{bn(i + 1)}.</span><Link to={`/admin/resellers/${r.id}`} className="font-medium hover:underline">{r.business_name}</Link></span><span>{taka(r.month_sales)} · {bn(r.month_orders)}</span></li>
            ))}</ol>
          </section>
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 text-sm font-semibold">Highest returns (last 90 days)</h2>
            {!data?.returns.length && <p className="text-sm text-muted-foreground">No returns.</p>}
            <ol className="divide-y text-sm">{data?.returns.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2"><Link to={`/admin/resellers/${r.id}?tab=orders`} className="font-medium hover:underline">{r.business_name}</Link><span className={r.risk ? 'font-semibold text-red-700' : ''}>{bn(r.return_rate ?? 0)}% returns</span></li>
            ))}</ol>
          </section>
        </div>
      </div>
    </AdminLayout>
  );
}
