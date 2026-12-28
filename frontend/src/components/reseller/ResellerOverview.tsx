import CopyOrderId from '@/components/CopyOrderId';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertTriangle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Coins, CreditCard, Crown, Hourglass, PackageCheck, ReceiptText, ShoppingBag, TrendingUp, Undo2, Wallet } from 'lucide-react';
import { Card, IconTile, Masked, RevealButton, TONES, useRevealBalance, type Tone } from './rui';
import { ORDER_STATUS_LABEL } from './reseller-utils';
import { ORDER_TONE, pct, plural, rr, shortDate, tk, type Go, type Home } from '@/lib/resellerSelf';

type Alert = { tone: string; title: string; text: string; action: string; go: () => void };

/** Reseller Home: balances, what needs attention, this month, recent orders. */
const ResellerOverview = ({ go }: { go: Go }) => {
  const { data: h, isLoading } = useQuery({ queryKey: ['reseller-home'], queryFn: () => rr<Home>('reseller_home'), refetchInterval: 60000 });
  const { shown, toggle } = useRevealBalance();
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

  const total = m.prepaid + m.pending + m.wallet;
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Dhaka' });
  const deliveredPct = h.month.finished ? Math.round((100 * h.month.delivered) / h.month.finished) : null;
  const tiles: { label: string; value: string; icon: any; tone: Tone; chip?: string; chipTone?: Tone }[] = [
    { label: 'Sales this month', value: tk(h.month.sales), icon: TrendingUp, tone: 'orange', chip: salesCh === null ? undefined : `${salesCh >= 0 ? '+' : ''}${salesCh}%`, chipTone: salesCh !== null && salesCh < 0 ? 'red' : 'green' },
    { label: 'Profit this month', value: tk(h.month.profit), icon: Coins, tone: 'green', chip: profitCh === null ? undefined : `${profitCh >= 0 ? '+' : ''}${profitCh}%`, chipTone: profitCh !== null && profitCh < 0 ? 'red' : 'green' },
    { label: 'Orders this month', value: h.month.orders.toLocaleString('en-IN'), icon: ShoppingBag, tone: 'blue' },
    { label: 'Delivered', value: deliveredPct === null ? '—' : `${deliveredPct}%`, icon: PackageCheck, tone: 'teal', chip: `${h.month.delivered} of ${h.month.finished}`, chipTone: 'slate' },
    { label: 'Return rate · 90 days', value: rr90 === null ? '—' : `${rr90}%`, icon: Undo2, tone: rr90 !== null && rr90 >= 25 ? 'red' : 'pink', chip: rr90 !== null && rr90 >= 25 ? 'High' : 'Limit 25%', chipTone: rr90 !== null && rr90 >= 25 ? 'red' : 'slate' },
    { label: h.plan.name || 'Plan', value: h.plan.premium && h.plan.days_left !== null ? plural(Math.max(0, h.plan.days_left), 'day') : 'Free', icon: Crown, tone: 'violet', chip: h.plan.premium ? (h.plan.auto_renew ? 'Auto-renew' : 'Left') : 'Upgrade', chipTone: 'violet' },
  ];
  const mini: { label: string; value: number; icon: any; cls: string }[] = [
    { label: 'Prepaid', value: m.prepaid, icon: Wallet, cls: 'bg-blue-50 text-blue-700' },
    { label: 'Pending profit', value: m.pending, icon: Hourglass, cls: 'bg-amber-50 text-amber-700' },
    { label: 'Withdrawable', value: m.wallet, icon: Coins, cls: 'bg-emerald-50 text-emerald-700' },
  ];
  const actions: { label: string; icon: any; cls: string; to: Parameters<Go>[0] }[] = [
    { label: 'Top up', icon: ArrowDownToLine, cls: 'bg-orange-400', to: 'wallet' },
    { label: 'Withdraw', icon: ArrowUpFromLine, cls: 'bg-emerald-300', to: 'wallet' },
    { label: 'Move to prepaid', icon: ArrowLeftRight, cls: 'bg-sky-300', to: 'wallet' },
    { label: 'History', icon: ReceiptText, cls: 'bg-violet-300', to: 'wallet' },
  ];
  const creditPct = m.credit_limit > 0 ? Math.min(100, Math.round((100 * m.credit_used) / m.credit_limit)) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm font-semibold text-slate-500">{today}</p><h2 className="text-[26px] font-extrabold leading-tight md:text-[28px]">{greet}, {h.name.split(' ')[0]}</h2></div>
        <div className="hidden gap-2 md:flex"><Button variant="outline" className="h-11 rounded-xl border-[#E8EAF0] bg-white font-bold" onClick={() => go('wallet')}>Top up</Button><Button className="h-11 rounded-xl bg-orange-500 font-bold text-[#0B1120] hover:bg-orange-400" onClick={() => go('new-order')}>+ New order</Button></div>
      </div>

      <section aria-label="Your balance" className="grid gap-4 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-3xl bg-[#0B1120] p-5 text-white md:p-6 lg:col-span-2">
          <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-orange-500 opacity-20" />
          <div aria-hidden="true" className="absolute -bottom-24 right-16 h-52 w-52 rounded-full bg-indigo-500 opacity-25" />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-[13px] font-semibold text-slate-300">Total balance</p><p className={`mt-1.5 text-[34px] font-extrabold md:text-[38px] ${shown ? 'tracking-tight' : 'tracking-[0.2em]'}`} aria-live="polite"><Masked shown={shown} value={tk(total)} /></p></div>
            <RevealButton shown={shown} toggle={toggle} dark />
          </div>
          <div className="relative mt-5 grid grid-cols-3 gap-2 sm:gap-2.5">
            {mini.map(({ label, value, icon: Icon, cls }) => <div key={label} className="flex flex-col gap-2 rounded-2xl bg-white/[0.08] p-2.5 sm:flex-row sm:items-center sm:gap-2.5 sm:px-3.5 sm:py-3"><span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] ${cls}`}><Icon className="h-[18px] w-[18px]" strokeWidth={2.2} /></span><div className="min-w-0"><div className="truncate text-[11px] text-slate-300 sm:text-xs">{label}</div><div className="truncate text-[15px] font-extrabold sm:text-[17px]"><Masked shown={shown} value={tk(value)} /></div></div></div>)}
          </div>
          <div role="group" aria-label="Money actions" className="relative mt-5 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap sm:gap-5">
            {actions.map(({ label, icon: Icon, cls, to }) => <button type="button" key={label} onClick={() => go(to)} className="flex min-w-0 flex-col items-center gap-1.5 text-center text-[11px] font-semibold leading-tight text-white sm:min-w-16 sm:text-xs"><span aria-hidden="true" className={`flex h-12 w-12 items-center justify-center rounded-2xl text-[#0B1120] ${cls}`}><Icon className="h-[22px] w-[22px]" strokeWidth={2.3} /></span>{label}</button>)}
          </div>
        </div>
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex items-center gap-2.5"><IconTile icon={CreditCard} tone="violet" /><div><div className="font-bold">Credit</div><div className="text-xs text-slate-500">From Aziz Bazar</div></div></div>
          {m.credit_limit > 0 ? <>
            <div className="text-[26px] font-extrabold">{tk(m.credit_used)} <span className="text-sm font-semibold text-slate-500">used of {tk(m.credit_limit)}</span></div>
            <div className="h-2.5 rounded-full bg-violet-100" role="progressbar" aria-valuenow={creditPct} aria-valuemin={0} aria-valuemax={100} aria-label="Credit used"><div className="h-2.5 rounded-full bg-violet-600" style={{ width: `${creditPct}%` }} /></div>
            <p className={`text-[13px] ${m.credit_overdue ? 'font-bold text-red-700' : 'text-slate-600'}`}>{m.credit_used > 0 ? <>Repaid from your next profit{m.credit_due_at && <> · due <strong>{shortDate(m.credit_due_at)}</strong></>}{m.credit_overdue && ' · overdue'}</> : `Up to ${tk(m.credit_available)} ready if prepaid runs short.`}</p>
          </> : <p className="text-sm text-slate-600">Not active. Aziz Bazar can give trusted resellers a credit line that covers orders when prepaid runs short.</p>}
          <div className={`mt-auto flex items-center gap-2.5 rounded-2xl p-3 ${m.orders_covered <= 3 ? 'bg-orange-50' : 'bg-blue-50'}`}>
            <IconTile icon={m.orders_covered <= 3 ? AlertTriangle : Wallet} tone={m.orders_covered <= 3 ? 'orange' : 'blue'} size="sm" />
            <div className="text-[13px]"><strong>Prepaid covers ~{plural(m.orders_covered, 'order')}</strong><br /><button type="button" className="font-bold text-orange-700 hover:underline" onClick={() => go('wallet')}>Top up now →</button></div>
          </div>
        </Card>
      </section>

      <section aria-label="This month" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => <Card key={t.label} className="flex flex-col gap-2.5 p-4">
          <div className="flex items-center justify-between gap-2"><IconTile icon={t.icon} tone={t.tone} />{t.chip && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TONES[t.chipTone ?? 'slate'].chip}`}>{t.chip}</span>}</div>
          <div><div className="text-[22px] font-extrabold tabular-nums">{t.value}</div><div className="text-[13px] font-semibold text-slate-500">{t.label}</div></div>
        </Card>)}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="att-h" className="rounded-3xl border border-[#E8EAF0] bg-white p-5">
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

        <section aria-labelledby="mon-h" className="rounded-3xl border border-[#E8EAF0] bg-white p-5">
          <div className="flex items-baseline justify-between"><h3 id="mon-h" className="font-semibold">This month</h3><span className="text-xs text-muted-foreground">vs last month</span></div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div><p className="text-xs text-muted-foreground">Sales</p><p className="text-xl font-bold">{tk(h.month.sales)}</p>{salesCh !== null && <p className={`text-xs ${salesCh >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{salesCh >= 0 ? '+' : ''}{salesCh}%</p>}</div>
            <div><p className="text-xs text-muted-foreground">Profit</p><p className="text-xl font-bold">{tk(h.month.profit)}</p>{profitCh !== null && <p className={`text-xs ${profitCh >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{profitCh >= 0 ? '+' : ''}{profitCh}%</p>}</div>
            <div><p className="text-xs text-muted-foreground">Delivered</p><p className="text-xl font-bold">{h.month.finished ? `${Math.round((100 * h.month.delivered) / h.month.finished)}%` : '—'}</p><p className="text-xs text-muted-foreground">{h.month.delivered} of {h.month.orders} orders</p></div>
          </div>
          <div aria-label="Sales, last 14 days" role="img" className="mt-4 flex h-28 items-end gap-1.5 border-b">
            {h.series.map((d) => <div key={d.day} title={`${d.day}: ${tk(d.sales)}`} className="flex-1 rounded-t-md bg-orange-400" style={{ height: `${Math.max(2, (100 * d.sales) / max)}%` }} />)}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{shortDate(h.series[0]?.day)}</span><span>Today</span></div>
          <div className="mt-4 text-sm">
            <div className="flex justify-between"><span>Return rate (90 days)</span><strong>{rr90 === null ? '—' : `${rr90}%`}</strong></div>
            <div className="relative mt-1.5 h-2 rounded-full bg-muted"><div className={`h-2 rounded-full ${rr90 !== null && rr90 >= 25 ? 'bg-red-600' : 'bg-emerald-600'}`} style={{ width: `${Math.min(100, rr90 ?? 0)}%` }} /><div aria-hidden="true" className="absolute top-[-3px] h-3.5 w-0.5 bg-red-700" style={{ left: '25%' }} /></div>
            <p className="mt-1 text-xs text-muted-foreground">Red line = 25% warning level in the rules</p>
          </div>
        </section>
      </div>

      <section aria-labelledby="rec-h" className="rounded-3xl border border-[#E8EAF0] bg-white p-5">
        <div className="flex items-center justify-between"><h3 id="rec-h" className="font-semibold">Recent orders</h3><Button variant="link" className="px-0" onClick={() => go('orders')}>All orders →</Button></div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th scope="col" className="py-2 font-semibold">Order</th><th scope="col" className="py-2 font-semibold">Customer</th><th scope="col" className="py-2 font-semibold">Sale</th><th scope="col" className="py-2 font-semibold">Your profit</th><th scope="col" className="py-2 font-semibold">Held from prepaid</th><th scope="col" className="py-2 font-semibold">Status</th></tr></thead>
            <tbody>
              {h.recent_orders.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">No orders yet. <button type="button" className="font-semibold text-primary" onClick={() => go('new-order')}>Place your first order</button></td></tr>}
              {h.recent_orders.map((o) => (
                <tr key={o.order_number} className="border-t">
                  <td className="whitespace-nowrap py-2.5 font-semibold">{o.order_number} <CopyOrderId value={o.order_number} /></td><td className="py-2.5">{o.customer_name}</td><td className="py-2.5">{tk(o.sale)}</td>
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
