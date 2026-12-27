import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ago, bdDate, bn, METHOD_NAME, rr, taka } from '@/lib/resellerAdmin';
import { ORDER_STATUS_BN, ORDER_STATUS_TONE, type ResellerOverview } from './types';

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-red-700' : ''}`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export default function OverviewTab({ id, data, loading, onTab }: { id: string; data?: ResellerOverview; loading: boolean; onTab: (t: string) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const addNote = useMutation({
    mutationFn: () => rr('admin_reseller_note', { _id: id, _text: note }),
    onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); toast({ title: 'Note saved' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  if (loading || !data) return <div className="grid gap-3 md:grid-cols-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  const k = data.kpis;
  const change = k.prev_month_sales > 0 ? Math.round(((k.month_sales - k.prev_month_sales) / k.prev_month_sales) * 100) : null;
  const chart = data.series.map((d) => ({ ...d, label: bn(d.day.slice(8)) }));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Sales this month" value={taka(k.month_sales)} sub={change === null ? undefined : `vs last month ${change >= 0 ? '+' : ''}${bn(change)}%`} />
        <Kpi label="Orders (this month)" value={bn(k.month_orders)} sub={`Total ${bn(k.total_orders)}`} />
        <Kpi label="Delivery rate (90 days)" value={k.delivered_rate === null ? '—' : `${bn(k.delivered_rate)}%`} sub={k.return_rate === null ? undefined : `Returns ${bn(k.return_rate)}%`} tone={k.delivered_rate === null ? undefined : k.delivered_rate >= 80 ? 'good' : 'bad'} />
        <Kpi label="Wallet (withdrawable)" value={taka(k.wallet)} sub={`Pending ${taka(k.pending)}`} />
        <Kpi label="Prepaid top-up" value={taka(k.prepaid)} sub="For delivery charges" />
        <Kpi label="Total withdrawn" value={taka(k.withdrawn)} sub={k.last_paid_at ? `Last: ${bdDate(k.last_paid_at)}` : undefined} />
      </div>

      <div className="flex flex-wrap gap-4">
        <section className="min-w-0 flex-[2_1_520px] rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Orders, last 30 days</h2><span className="text-xs text-muted-foreground"><span className="text-orange-500">■</span> Orders &nbsp;<span className="text-emerald-500">■</span> Delivered</span></div>
          <div className="mt-3 h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={4} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number, n: string) => [bn(v), n === 'orders' ? 'Orders' : 'Delivered']} labelFormatter={(l) => `Date ${l}`} />
                <Bar dataKey="orders" fill="#F59E5A" radius={[3, 3, 0, 0]} />
                <Bar dataKey="delivered" fill="#10B981" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="flex min-w-0 flex-[1_1_280px] flex-col gap-2 rounded-xl border bg-card p-4">
          <h2 className="text-sm font-semibold">Needs attention</h2>
          {data.attention.length === 0 && <p className="text-sm text-muted-foreground">All good.</p>}
          {data.attention.map((x, i) => (
            <div key={i} className={`rounded-lg p-2.5 text-sm ${x.kind === 'ticket' || x.kind === 'high_return' ? 'bg-red-50' : x.kind === 'withdrawal' || x.kind === 'approval' ? 'bg-amber-50' : 'bg-muted'}`}>
              {x.kind === 'withdrawal' && <button type="button" className="text-left" onClick={() => onTab('payments')}><strong>Withdrawal {taka(x.amount ?? 0)} Pending</strong><div className="text-muted-foreground">{METHOD_NAME[x.method ?? ''] ?? x.method} · {ago(x.since)}</div></button>}
              {x.kind === 'ticket' && <Link to={`/admin/resellers/support?ticket=${x.id}`}><strong>Open tickets: “{x.subject}”</strong><div className="text-muted-foreground">#T-{bn(x.number ?? 0)} · {ago(x.since)} · Not replied</div></Link>}
              {x.kind === 'nid' && <button type="button" className="text-left" onClick={() => onTab('courier')}><strong>NID not checked</strong><div className="text-muted-foreground">check it, then press “Mark NID verified”</div></button>}
              {x.kind === 'approval' && <strong>Awaiting approval</strong>}
              {x.kind === 'high_return' && <><strong>High returns: {bn(x.rate ?? 0)}%</strong><div className="text-muted-foreground">last 90 days</div></>}
            </div>
          ))}
        </section>
      </div>

      <div className="flex flex-wrap gap-4">
        <section className="min-w-0 flex-[2_1_520px] overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between p-4"><h2 className="text-sm font-semibold">Recent orders</h2><button type="button" className="text-sm text-primary hover:underline" onClick={() => onTab('orders')}>All orders →</button></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-muted/40 text-left text-muted-foreground"><tr><th scope="col" className="px-4 py-2 font-semibold">Orders</th><th scope="col" className="px-4 py-2 font-semibold">Customer</th><th scope="col" className="px-4 py-2 font-semibold">Sales</th><th scope="col" className="px-4 py-2 font-semibold">Reseller profit</th><th scope="col" className="px-4 py-2 font-semibold">Status</th></tr></thead>
              <tbody>
                {data.recent_orders.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">No orders yet</td></tr>}
                {data.recent_orders.map((o) => (
                  <tr key={o.id} className="border-t">
                    <td className="px-4 py-2.5"><Link to={`/admin/orders/${o.order_number}`} className="text-primary hover:underline">{o.order_number}</Link></td>
                    <td className="px-4 py-2.5">{o.customer_name}</td>
                    <td className="px-4 py-2.5">{taka(o.sale)}</td>
                    <td className={`px-4 py-2.5 ${o.profit < 0 || ['returned', 'cancelled'].includes(o.status) ? 'text-red-700' : 'text-emerald-700'}`}>{taka(o.profit)}</td>
                    <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${ORDER_STATUS_TONE[o.status] ?? ''}`}>{ORDER_STATUS_BN[o.status] ?? o.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="min-w-0 flex-[1_1_280px] rounded-xl border bg-card p-4">
          <h2 className="mb-2 text-sm font-semibold">Admin notes</h2>
          <div className="space-y-2">
            {data.notes.length === 0 && <p className="text-sm text-muted-foreground">No notes yet.</p>}
            {data.notes.map((n) => <div key={n.id} className="rounded-lg bg-muted/50 p-2.5 text-sm">{n.details}<div className="mt-1 text-xs text-muted-foreground">— {n.actor_name ?? 'Admin'} · {bdDate(n.created_at)}</div></div>)}
          </div>
          <Label htmlFor="ov-note" className="mt-3 block text-xs text-muted-foreground">New note (admins only)</Label>
          <Textarea id="ov-note" rows={2} className="mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button size="sm" className="mt-2" disabled={!note.trim() || addNote.isPending} onClick={() => addNote.mutate()}>Save note</Button>
        </section>
      </div>
    </div>
  );
}
