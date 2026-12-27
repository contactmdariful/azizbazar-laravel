import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ORDER_STATUS_LABEL } from './reseller-utils';
import { ORDER_TONE, pct, plural, rr, shortDate, tk, type Go, type Home } from '@/lib/resellerSelf';

const Kpi = ({ label, value, sub, tone, onClick, action }: { label: string; value: string; sub?: React.ReactNode; tone: string; onClick?: () => void; action?: string }) => (
  <div className="rounded-2xl border bg-card p-4" style={{ borderTop: `4px solid ${tone}` }}>
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    {sub && <div className="mt-1.5 text-xs text-muted-foreground">{sub}</div>}
    {onClick && <button type="button" onClick={onClick} className="mt-1 text-xs font-semibold text-primary hover:underline">{action}</button>}
  </div>
);

type Alert = { tone: string; title: string; text: string; action: string; go: () => void };

/** Reseller Home: balances, what needs attention, this month, recent orders. */
const ResellerOverview = ({ go }: { go: Go }) => {
  const { data: h, isLoading } = useQuery({ queryKey: ['reseller-home'], queryFn: () => rr<Home>('reseller_home'), refetchInterval: 60000 });
  if (isLoading || !h) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><div className="grid gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-80" /></div>;
  const m = h.money;
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Dhaka' }));
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const alerts: Alert[] = [];
  if (h.rules_need_accept) alerts.push({ tone: 'bg-orange-50', title: 'Read and accept the reseller rules', text: 'They explain prepaid, credit, withdrawals and plans.', action: 'Read', go: () => go('rules') });
  if (m.credit_overdue) alerts.push({ tone: 'bg-red-50', title: `Credit ${tk(m.credit_used)} is overdue`, text: 'New orders are paused until it is repaid. Top up or move profit to prepaid.', action: 'Repay', go: () => go('wallet') });
  if (m.orders_covered <= 3) alerts.push({ tone: 'bg-amber-50', title: m.orders_covered === 0 ? 'Prepaid is empty' : 'Prepaid is low', text: `Each order holds about ${tk(m.per_order)} (delivery + packaging${m.own_courier ? ' or product cost' : ''}).`, action: 'Top up', go: () => go('wallet') });
  if (h.plan.premium && h.plan.days_left !== null && h.plan.days_left <= 7) alerts.push({ tone: 'bg-orange-50', title: h.plan.days_left > 0 ? `${h.plan.name} ends in ${plural(h.plan.days_left, 'day')}` : `${h.plan.name} has ended`, text: h.plan.auto_renew ? `Auto-renew is on — ${tk(h.plan.price)} will be taken from your profit balance.` : 'Renew to keep landing pages and your own courier.', action: 'Manage', go: () => go('subscription') });
  if (h.returned_month > 0) alerts.push({ tone: 'bg-red-50', title: `${plural(h.returned_month, 'order')} returned this month`, text: `Profit ${tk(h.profit_reversed_month)} reversed.${h.return_rate_90 !== null ? ` Return rate ${h.return_rate_90}% (warning at 25%).` : ''}`, action: 'View', go: () => go('orders') });
  if (h.support_reply) alerts.push({ tone: 'bg-sky-50', title: `Support replied to #T-${h.support_reply.number}`, text: h.support_reply.subject, action: 'Open', go: () => go('support') });
  if (!h.phone_verified || !h.email_verified) alerts.push({ tone: 'bg-amber-50', title: 'Verify your phone and email', text: 'Needed for payouts and account safety.', action: 'Verify', go: () => go('account') });
  const max = Math.max(1, ...h.series.map((d) => d.sales));
  const salesCh = pct(h.month.sales, h.month.prev_sales);
  const profitCh = pct(h.month.profit, h.month.prev_profit);
  const rr90 = h.return_rate_90;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-2xl font-bold">{greet}, {h.name.split(' ')[0]}</h2><p className="text-sm text-muted-foreground">Here is your business today and what needs you.</p></div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => go('wallet')}>Top up</Button><Button onClick={() => go('new-order')}>+ New order</Button></div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Prepaid balance" value={tk(m.prepaid)} tone="#2563EB" sub={<span className={m.orders_covered <= 3 ? 'font-semibold text-amber-700' : ''}>Covers about {plural(m.orders_covered, 'more order')}</span>} onClick={() => go('wallet')} action="Top up →" />
        <Kpi label="Pending profit" value={tk(m.pending)} tone="#D97706" sub="Becomes withdrawable when delivered" />
        <Kpi label="Withdrawable" value={tk(m.wallet)} tone="#047857" sub={`Minimum withdraw ${tk(m.min_withdraw)}`} onClick={() => go('wallet')} action="Withdraw or move to prepaid →" />
        <Kpi label="Credit" value={m.credit_limit > 0 ? `${tk(m.credit_used)} used` : 'Not active'} tone="#6D28D9" sub={m.credit_limit > 0 ? `of ${tk(m.credit_limit)} · repaid from profit` : 'Aziz Bazar can give trusted resellers credit'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="att-h" className="rounded-2xl border bg-card p-5">
          <h3 id="att-h" className="mb-3 font-semibold">Needs your attention</h3>
          {alerts.length === 0 && <p className="text-sm text-muted-foreground">All good. Nothing needs you right now.</p>}
          <ul className="space-y-2.5">
            {alerts.map((a) => (
              <li key={a.title} className={`flex items-center gap-3 rounded-xl p-3 text-sm ${a.tone}`}>
                <div className="min-w-0 flex-1"><strong>{a.title}</strong><p className="text-[13px] text-muted-foreground">{a.text}</p></div>
                <Button size="sm" variant="outline" className="shrink-0 bg-white" onClick={a.go}>{a.action}</Button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="mon-h" className="rounded-2xl border bg-card p-5">
          <div className="flex items-baseline justify-between"><h3 id="mon-h" className="font-semibold">This month</h3><span className="text-xs text-muted-foreground">vs last month</span></div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div><p className="text-xs text-muted-foreground">Sales</p><p className="text-xl font-bold">{tk(h.month.sales)}</p>{salesCh !== null && <p className={`text-xs ${salesCh >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{salesCh >= 0 ? '+' : ''}{salesCh}%</p>}</div>
            <div><p className="text-xs text-muted-foreground">Profit</p><p className="text-xl font-bold">{tk(h.month.profit)}</p>{profitCh !== null && <p className={`text-xs ${profitCh >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{profitCh >= 0 ? '+' : ''}{profitCh}%</p>}</div>
            <div><p className="text-xs text-muted-foreground">Delivered</p><p className="text-xl font-bold">{h.month.finished ? `${Math.round((100 * h.month.delivered) / h.month.finished)}%` : '—'}</p><p className="text-xs text-muted-foreground">{h.month.delivered} of {h.month.orders} orders</p></div>
          </div>
          <div aria-label="Sales, last 14 days" role="img" className="mt-4 flex h-28 items-end gap-1.5 border-b">
            {h.series.map((d) => <div key={d.day} title={`${d.day}: ${tk(d.sales)}`} className="flex-1 rounded-t bg-orange-500" style={{ height: `${Math.max(2, (100 * d.sales) / max)}%` }} />)}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{shortDate(h.series[0]?.day)}</span><span>Today</span></div>
          <div className="mt-4 text-sm">
            <div className="flex justify-between"><span>Return rate (90 days)</span><strong>{rr90 === null ? '—' : `${rr90}%`}</strong></div>
            <div className="relative mt-1.5 h-2 rounded-full bg-muted"><div className={`h-2 rounded-full ${rr90 !== null && rr90 >= 25 ? 'bg-red-600' : 'bg-emerald-600'}`} style={{ width: `${Math.min(100, rr90 ?? 0)}%` }} /><div aria-hidden="true" className="absolute top-[-3px] h-3.5 w-0.5 bg-red-700" style={{ left: '25%' }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">Red line = 25% warning level in the rules</p>
          </div>
        </section>
      </div>

      <section aria-labelledby="rec-h" className="rounded-2xl border bg-card p-5">
        <div className="flex items-center justify-between"><h3 id="rec-h" className="font-semibold">Recent orders</h3><Button variant="link" className="px-0" onClick={() => go('orders')}>All orders →</Button></div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th scope="col" className="py-2 font-semibold">Order</th><th scope="col" className="py-2 font-semibold">Customer</th><th scope="col" className="py-2 font-semibold">Sale</th><th scope="col" className="py-2 font-semibold">Your profit</th><th scope="col" className="py-2 font-semibold">Held from prepaid</th><th scope="col" className="py-2 font-semibold">Status</th></tr></thead>
            <tbody>
              {h.recent_orders.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No orders yet. <button type="button" className="font-semibold text-primary" onClick={() => go('new-order')}>Place your first order</button></td></tr>}
              {h.recent_orders.map((o) => (
                <tr key={o.order_number} className="border-t">
                  <td className="py-2.5 font-semibold">{o.order_number}</td><td className="py-2.5">{o.customer_name}</td><td className="py-2.5">{tk(o.sale)}</td>
                  <td className={`py-2.5 ${o.status === 'returned' || o.status === 'cancelled' ? 'text-red-700' : 'text-emerald-700'}`}>{o.status === 'returned' ? 'Reversed' : o.status === 'cancelled' ? '—' : tk(o.profit)}</td>
                  <td className="py-2.5 text-muted-foreground">{tk(o.reserved)}</td>
                  <td className="py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ORDER_TONE[o.status] ?? 'bg-muted'}`}>{ORDER_STATUS_LABEL[o.status] ?? o.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default ResellerOverview;
