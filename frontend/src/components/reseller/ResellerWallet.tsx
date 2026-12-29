import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { ArrowDownToLine, CreditCard, Hourglass, Loader2, PiggyBank, ReceiptText, Wallet } from 'lucide-react';
import { IconTile, Masked, PageHead, RevealButton, useRevealBalance } from './rui';
import { METHOD_LABEL } from '@/components/admin/AdminWithdrawals';
import ResellerPayoutAccounts, { payoutSummary } from './ResellerPayoutAccounts';
import { BUCKET_LABEL, BUCKET_TONE, plural, rr, shortDate, tk, TX_LABEL, type Go, type Money, type Tx } from '@/lib/resellerSelf';

const QUICK = [500, 1000, 2000, 5000];
const FILTERS: [string, string][] = [['all', 'All'], ['orders', 'Orders'], ['topup', 'Top ups'], ['withdraw', 'Withdrawals'], ['transfer', 'Moves'], ['credit', 'Credit'], ['plan', 'Plan'], ['adjustment', 'Adjustments']];
const amountOf = (s: string) => Number(String(s).replace(/[^\d.]/g, '')) || 0;

/** Balance & top up: prepaid, profit, credit, top up, move profit to prepaid, withdraw, transactions. */
const ResellerWallet = ({ reseller }: { reseller: any; go?: Go }) => {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [topAmt, setTopAmt] = useState('1000');
  const [filter, setFilter] = useState('all');
  const [dialog, setDialog] = useState<'' | 'move' | 'withdraw'>('');
  const [moveAmt, setMoveAmt] = useState('');
  const [wd, setWd] = useState({ amount: '', account_id: '', note: '' });
  const [alertOn, setAlertOn] = useState<boolean | null>(null);
  const [alertAmt, setAlertAmt] = useState('');
  const { shown, toggle } = useRevealBalance();

  const { data: m, isLoading } = useQuery({ queryKey: ['reseller-money'], queryFn: () => rr<Money>('reseller_money_summary') });
  const { data: tx = [], isLoading: txLoading } = useQuery({ queryKey: ['reseller-tx', filter], queryFn: () => rr<Tx[]>('reseller_transactions', { _type: filter }) });
  const { data: accounts = [] } = useQuery({
    queryKey: ['reseller-payout-accounts'],
    queryFn: async () => { const { data, error } = await (supabase as any).from('reseller_payout_accounts').select('*').eq('reseller_id', reseller.id).order('created_at'); if (error) throw error; return data || []; },
  });
  const { data: withdrawals = [] } = useQuery({
    queryKey: ['reseller-withdrawals'], refetchInterval: 60000,
    queryFn: async () => { const { data, error } = await (supabase as any).from('reseller_withdrawals').select('*').eq('reseller_id', reseller.id).order('created_at', { ascending: false }).limit(50); if (error) throw error; return data || []; },
  });
  const refresh = () => ['reseller-money', 'reseller-tx', 'reseller-withdrawals', 'reseller-home', 'my-reseller'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  useEffect(() => {
    if (m && alertOn === null) { setAlertOn(m.low_balance_alert !== null); setAlertAmt(String(m.low_balance_alert ?? 300)); }
  }, [m, alertOn]);

  // Back from the payment page: confirm the top up with the gateway.
  useEffect(() => {
    const invoiceId = params.get('invoice_id');
    if (!invoiceId) return;
    (async () => {
      try {
        const { data, error } = await (supabase as any).functions.invoke('uddoktapay', { body: { action: 'verify', invoice_id: invoiceId } });
        if (error) throw error;
        if (data?.success) { toast.success(`Top up of ${tk(data.amount)} added to prepaid.`); refresh(); } else { toast.error(data?.message || 'Payment not confirmed yet.'); }
      } catch (e: any) { toast.error(e.message || 'Could not check the payment'); } finally {
        const next = new URLSearchParams(params); next.delete('invoice_id'); setParams(next, { replace: true });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const topup = useMutation({
    mutationFn: async () => {
      const redirect_url = `${window.location.origin}/reseller?section=wallet`;
      const { data, error } = await (supabase as any).functions.invoke('uddoktapay', { body: { action: 'reseller_topup_create', amount: amountOf(topAmt), redirect_url, cancel_url: redirect_url } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || 'Could not start the payment');
      return data;
    },
    onSuccess: (d) => { window.location.href = d.payment_url; },
    onError: (e: Error) => toast.error(e.message),
  });
  const move = useMutation({
    mutationFn: (amt: number) => rr<Money>('reseller_move_to_prepaid', { _amount: amt }),
    onSuccess: (_d, amt) => { toast.success(`${tk(amt)} moved to prepaid`); setDialog(''); setMoveAmt(''); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const saveAlert = useMutation({
    mutationFn: (v: number | null) => rr('reseller_set_low_alert', { _amount: v }),
    onSuccess: () => { toast.success('Alert saved'); qc.invalidateQueries({ queryKey: ['reseller-money'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const withdraw = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc('request_reseller_withdrawal', { _amount: amountOf(wd.amount), _account_id: wd.account_id || accounts[0]?.id, _note: wd.note });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`Withdraw request sent. Paid within ${m?.withdraw_processing}.`); setDialog(''); setWd({ amount: '', account_id: '', note: '' }); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const csv = useMemo(() => () => {
    const rows = [['Date', 'What happened', 'Balance', 'Amount', 'After', 'Order', 'Note'], ...tx.map((t) => [shortDate(t.created_at, true), TX_LABEL[t.type] ?? t.type, BUCKET_LABEL[t.bucket] ?? t.bucket, t.amount, t.balance_after, t.order_number ?? '', t.note ?? ''])];
    const blob = new Blob(['\ufeff' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'transactions.csv'; a.click(); URL.revokeObjectURL(a.href);
  }, [tx]);

  if (isLoading || !m) return <div className="space-y-4"><div className="grid gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44" />)}</div><Skeleton className="h-96" /></div>;

  const top = amountOf(topAmt);
  const afterTop = m.prepaid + top;
  const covers = m.per_order > 0 ? Math.floor(afterTop / m.per_order) : 0;
  const mv = amountOf(moveAmt);
  const repay = Math.min(m.credit_used, mv);
  const hasPending = withdrawals.some((w: any) => w.status === 'pending');
  const wAmt = amountOf(wd.amount);
  const prepaidPct = m.per_order > 0 ? Math.min(100, (100 * m.orders_covered) / 10) : 0;

  return (
    <div className="space-y-5">
      <PageHead icon={Wallet} tone="sky" title="Balance & top up" sub="Prepaid for new orders, profit you earned, and credit from Aziz Bazar." actions={<RevealButton shown={shown} toggle={toggle} />} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <section aria-label="Prepaid" className="rounded-3xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-5">
          <div className="flex items-center justify-between gap-2"><IconTile icon={Wallet} tone="blue" /><span className="text-xs font-semibold text-slate-500">for new orders</span></div>
          <p className="mt-3 text-sm font-bold text-blue-800">Prepaid</p>
          <p className="mt-0.5 text-3xl font-extrabold tabular-nums"><Masked shown={shown} value={tk(m.prepaid)} /></p>
          <p className="mt-1 text-[13px] text-muted-foreground">Each order holds delivery + packaging ({tk(m.delivery_inside + m.packaging)} Dhaka / {tk(m.delivery_outside + m.packaging)} outside){m.own_courier ? ', or the product cost + packaging with your own courier' : ''}. Given back if cancelled before pickup.</p>
          <div className="mt-3 h-2 rounded-full bg-blue-100"><div className="h-2 rounded-full bg-blue-600" style={{ width: `${prepaidPct}%` }} /></div>
          <p className={`mt-1.5 text-xs font-semibold ${m.orders_covered <= 3 ? 'text-amber-700' : 'text-muted-foreground'}`}>Covers about {plural(m.orders_covered, 'more order')}</p>
        </section>
        <section aria-label="Pending profit" className="rounded-3xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-5">
          <div className="flex items-center justify-between gap-2"><IconTile icon={Hourglass} tone="amber" /><span className="text-xs font-semibold text-slate-500">waiting for delivery</span></div>
          <p className="mt-3 text-sm font-bold text-amber-800">Pending profit</p>
          <p className="mt-0.5 text-3xl font-extrabold tabular-nums"><Masked shown={shown} value={tk(m.pending)} /></p>
          <p className="mt-1 text-[13px] text-slate-600">Moves to withdrawable when the customer receives the order. Reversed if it is returned.</p>
        </section>
        <section aria-label="Withdrawable profit" className="rounded-3xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-5">
          <div className="flex items-center justify-between gap-2"><IconTile icon={PiggyBank} tone="green" /><span className="text-xs font-semibold text-slate-500">min. withdraw {tk(m.min_withdraw)}</span></div>
          <p className="mt-3 text-sm font-bold text-emerald-800">Withdrawable</p>
          <p className="mt-0.5 text-3xl font-extrabold tabular-nums"><Masked shown={shown} value={tk(m.wallet)} /></p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button className="rounded-xl bg-emerald-600 font-bold hover:bg-emerald-700" onClick={() => setDialog('withdraw')}>Withdraw</Button>
            <Button variant="outline" className="rounded-xl bg-white font-bold" disabled={m.wallet <= 0} onClick={() => { setMoveAmt(String(m.wallet)); setDialog('move'); }}>Move to prepaid</Button>
          </div>
          {m.pending_withdrawal && <p className="mt-2 text-xs text-muted-foreground">Withdrawal of {tk(m.pending_withdrawal)} is being processed.</p>}
        </section>
        <section aria-label="Credit" className="rounded-3xl border border-violet-100 bg-gradient-to-br from-violet-50 to-white p-5">
          <div className="flex items-center justify-between gap-2"><IconTile icon={CreditCard} tone="violet" /><span className="text-xs font-semibold text-slate-500">{m.credit_limit > 0 ? `limit ${tk(m.credit_limit)}` : 'not active'}</span></div>
          <p className="mt-3 text-sm font-bold text-violet-800">Credit</p>
          {m.credit_limit > 0 ? <>
            <p className="mt-0.5 text-3xl font-extrabold tabular-nums">{tk(m.credit_used)} <span className="text-sm font-medium text-slate-500">used</span></p>
            <div className="mt-2.5 h-2 rounded-full bg-violet-100"><div className="h-2 rounded-full bg-violet-700" style={{ width: `${Math.min(100, (100 * m.credit_used) / m.credit_limit)}%` }} /></div>
            <p className={`mt-2 text-[13px] ${m.credit_overdue ? 'font-semibold text-red-700' : 'text-muted-foreground'}`}>
              {m.credit_overdue ? 'Overdue — new orders are paused until it is repaid.' : 'Used when prepaid runs short. Repaid automatically from your next delivered profit or top up.'}
              {m.credit_due_at && m.credit_used > 0 && !m.credit_overdue && <> Due by <strong className="text-foreground">{shortDate(m.credit_due_at)}</strong>.</>}
            </p>
          </> : <p className="mt-2 text-[13px] text-muted-foreground">Aziz Bazar can give trusted resellers a credit limit. When it is on, an order can go through even if prepaid is a little short; it is repaid from your next profit. Ask in Support if you need it.</p>}
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-[400px_1fr]">
        <section aria-labelledby="tu-h" className="h-fit space-y-4 rounded-3xl border border-[#E8EAF0] bg-white p-5">
          <div className="flex items-center gap-2.5"><IconTile icon={ArrowDownToLine} tone="orange" /><h3 id="tu-h" className="text-lg font-extrabold">Top up prepaid</h3></div>
          <div role="group" aria-label="Quick amounts" className="grid grid-cols-4 gap-2">
            {QUICK.map((v) => <Button key={v} type="button" variant="outline" aria-pressed={top === v} className={`rounded-xl font-bold ${top === v ? 'border-2 border-orange-500 bg-orange-50 text-orange-800' : ''}`} onClick={() => setTopAmt(String(v))}>{tk(v)}</Button>)}
          </div>
          <div><Label htmlFor="tu-amt">Amount (৳)</Label><Input id="tu-amt" inputMode="numeric" value={topAmt} onChange={(e) => setTopAmt(e.target.value.replace(/[^\d]/g, ''))} className="mt-1.5" /></div>
          <div className="rounded-2xl bg-blue-50 p-3 text-sm"><div aria-hidden="true" className="mb-2 flex flex-wrap gap-1">{Array.from({ length: Math.min(20, Math.max(covers, 0)) }).map((_, i) => <span key={i} className="h-2.5 w-2.5 rounded-full bg-blue-500" />)}{covers > 20 && <span className="text-xs font-bold text-blue-700">+{covers - 20}</span>}</div>After top up: <strong>{tk(afterTop)}</strong> prepaid · covers about <strong>{plural(covers, 'order')}</strong>{m.credit_used > 0 && <> · credit {tk(Math.min(m.credit_used, top))} repaid first</>}</div>
          <Button className="h-12 w-full rounded-xl bg-orange-500 text-base font-bold text-[#0B1120] hover:bg-orange-400" disabled={top <= 0 || topup.isPending} onClick={() => topup.mutate()}>{topup.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Top up {tk(top)} online</Button>
          <p className="text-xs text-muted-foreground">Pay by bKash, Nagad or card on the payment page. Have profit? <button type="button" className="font-semibold text-primary" onClick={() => { setMoveAmt(String(Math.min(m.wallet, top || m.wallet))); setDialog('move'); }} disabled={m.wallet <= 0}>Use profit instead</button> — instant and free.</p>
          <div className="space-y-2 border-t pt-3 text-sm">
            <div className="flex items-center gap-2"><Checkbox id="lb-on" checked={!!alertOn} onCheckedChange={(v) => { setAlertOn(v === true); if (v !== true) saveAlert.mutate(null); }} /><Label htmlFor="lb-on" className="font-normal">Alert me on WhatsApp/SMS when prepaid is below</Label></div>
            {alertOn && <div className="flex gap-2"><Input aria-label="Alert amount" inputMode="numeric" value={alertAmt} onChange={(e) => setAlertAmt(e.target.value.replace(/[^\d]/g, ''))} className="w-32" /><Button variant="outline" disabled={saveAlert.isPending} onClick={() => saveAlert.mutate(amountOf(alertAmt))}>Save</Button></div>}
          </div>
        </section>

        <section aria-labelledby="tx-h" className="min-w-0 rounded-3xl border border-[#E8EAF0] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5"><IconTile icon={ReceiptText} tone="violet" /><h3 id="tx-h" className="text-lg font-extrabold">Transactions</h3></div>
            <Button variant="outline" size="sm" disabled={!tx.length} onClick={csv}>Download CSV</Button>
          </div>
          <div role="group" aria-label="Filter transactions" className="mt-3 flex flex-wrap gap-1.5">
            {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`min-h-9 rounded-full px-3 text-sm font-medium ${filter === k ? 'bg-[#0B1120] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{l}</button>)}
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="text-left text-xs text-muted-foreground"><tr><th scope="col" className="py-2 font-semibold">Date</th><th scope="col" className="py-2 font-semibold">What happened</th><th scope="col" className="py-2 font-semibold">Balance</th><th scope="col" className="py-2 text-right font-semibold">Amount</th><th scope="col" className="py-2 text-right font-semibold">After</th></tr></thead>
              <tbody>
                {txLoading && <tr><td colSpan={5} className="py-6"><Skeleton className="h-6 w-full" /></td></tr>}
                {!txLoading && tx.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">No transactions here yet</td></tr>}
                {tx.map((t) => (
                  <tr key={t.id} className="border-t align-top">
                    <td className="whitespace-nowrap py-2.5 text-muted-foreground">{shortDate(t.created_at, true)}</td>
                    <td className="py-2.5"><span className="font-medium">{TX_LABEL[t.type] ?? t.type}</span>{(t.order_number || t.note) && <div className="text-xs text-muted-foreground">{[t.order_number, t.note].filter(Boolean).join(' · ')}</div>}</td>
                    <td className="py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${BUCKET_TONE[t.bucket] ?? 'bg-muted'}`}>{BUCKET_LABEL[t.bucket] ?? t.bucket}</span></td>
                    <td className={`py-2.5 text-right font-semibold tabular-nums ${t.bucket === 'credit' ? 'text-violet-800' : t.amount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{t.amount > 0 && t.bucket !== 'credit' ? '+' : ''}{tk(t.amount)}</td>
                    <td className="py-2.5 text-right tabular-nums text-muted-foreground">{t.bucket === 'credit' ? `${tk(t.balance_after)} used` : tk(t.balance_after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-[400px_1fr]">
        <ResellerPayoutAccounts accounts={accounts} />
        <section aria-labelledby="wh-h" className="rounded-2xl border bg-card p-5">
          <h3 id="wh-h" className="mb-3 text-lg font-semibold">Withdrawals</h3>
          {withdrawals.length === 0 && <p className="text-sm text-muted-foreground">No withdrawals yet.</p>}
          <ul className="space-y-2">
            {withdrawals.map((w: any) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
                <div><p className="font-semibold">{tk(w.amount)} → {METHOD_LABEL[w.method] ?? w.method} {w.account_number}</p><p className="text-xs text-muted-foreground">{shortDate(w.created_at, true)}{w.transaction_ref ? ` · TrxID ${w.transaction_ref}` : ''}{w.admin_note ? ` · ${w.admin_note}` : ''}</p></div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${w.status === 'paid' ? 'bg-emerald-50 text-emerald-800' : w.status === 'rejected' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'}`}>{w.status === 'paid' ? 'Paid' : w.status === 'rejected' ? 'Rejected' : 'Processing'}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <Dialog open={dialog === 'move'} onOpenChange={(o) => !o && setDialog('')}>
        <DialogContent>
          <DialogHeader><DialogTitle>Move profit to prepaid</DialogTitle><DialogDescription>Instant and free — no need to withdraw and top up again.{m.credit_used > 0 ? ' Credit used is repaid first.' : ''}</DialogDescription></DialogHeader>
          <div className="space-y-2"><Label htmlFor="mv-amt">Amount (৳) — you have {tk(m.wallet)}</Label><Input id="mv-amt" inputMode="numeric" value={moveAmt} onChange={(e) => setMoveAmt(e.target.value.replace(/[^\d.]/g, ''))} /></div>
          {mv > 0 && <p className="rounded-lg bg-muted/60 p-3 text-sm">{repay > 0 && <>Credit repaid <strong>{tk(repay)}</strong> · </>}prepaid +<strong>{tk(Math.max(0, mv - repay))}</strong></p>}
          <DialogFooter><Button variant="outline" onClick={() => setDialog('')}>Cancel</Button><Button disabled={mv <= 0 || mv > m.wallet || move.isPending} onClick={() => move.mutate(mv)}>{move.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Move {tk(mv)}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === 'withdraw'} onOpenChange={(o) => !o && setDialog('')}>
        <DialogContent>
          <DialogHeader><DialogTitle>Withdraw profit</DialogTitle><DialogDescription>Paid within {m.withdraw_processing}. You get the transaction ID on WhatsApp/SMS.</DialogDescription></DialogHeader>
          {accounts.length === 0 ? <p className="rounded-lg border border-dashed p-3 text-sm">Add and verify a payout account first (below on this page).</p> : <div className="space-y-3">
            <div className="space-y-1.5"><Label>Send to</Label>
              <Select value={wd.account_id || accounts[0]?.id} onValueChange={(v) => setWd({ ...wd, account_id: v })}><SelectTrigger aria-label="Send to"><SelectValue /></SelectTrigger><SelectContent>{accounts.map((a: any) => <SelectItem key={a.id} value={a.id}>{payoutSummary(a)}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="wd-amt">Amount (৳) — minimum {tk(m.min_withdraw)}, you have {tk(m.wallet)}</Label><Input id="wd-amt" inputMode="numeric" value={wd.amount} onChange={(e) => setWd({ ...wd, amount: e.target.value.replace(/[^\d.]/g, '') })} /></div>
            <div className="space-y-1.5"><Label htmlFor="wd-note">Note (optional)</Label><Input id="wd-note" maxLength={500} value={wd.note} onChange={(e) => setWd({ ...wd, note: e.target.value })} /></div>
            {hasPending && <p className="text-sm text-amber-800">You already have a withdrawal being processed.</p>}
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setDialog('')}>Cancel</Button><Button className="bg-emerald-700 hover:bg-emerald-800" disabled={!accounts.length || hasPending || wAmt <= 0 || wAmt < m.min_withdraw || wAmt > m.wallet || withdraw.isPending} onClick={() => withdraw.mutate()}>{withdraw.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Request {tk(wAmt)}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ResellerWallet;
