import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Check, Loader2, Minus } from 'lucide-react';
import { rr, shortDate, tk, type Go, type Money } from '@/lib/resellerSelf';

type Plan = { id: string; slug: string; name: string; price: string | number; billing_period_days: number; landing_page_limit: number | null; is_premium: boolean | number; features: string[] };
type Sub = { id: string; plan_id: string; status: string; current_period_end: string | null; auto_renew: boolean | number; price: string | number | null } | null;
type Hist = { id: string; name: string; price: number; gateway: string; invoice_id: string | null; status: string; started_at: string | null; current_period_end: string | null; created_at: string };

const fn = async <T,>(name: string, body: Record<string, unknown>): Promise<T> => {
  const { data, error } = await (supabase as any).functions.invoke(name, { body });
  if (error) throw error;
  if (data?.success === false) throw new Error(data?.message || data?.error || 'Something went wrong');
  return data as T;
};
const BASE = ['All Aziz Bazar products at reseller price', 'Orders shipped by Aziz Bazar courier', 'Profit wallet, withdraw to bKash / Nagad / bank', 'Fraud checker, reports and support'];
const premiumDefaults = (p: Plan) => [`${p.landing_page_limit === null ? 'Unlimited' : p.landing_page_limit} landing pages with your own checkout`, 'Ship with your own Pathao / Steadfast / RedX account', 'API key for your own website'];
const PAID_EXTRAS = ['Landing pages', 'Your own courier account', 'API for your own website'];

/** Plan & billing: current plan, compare plans, pay online or from profit, auto-renew, history. */
const ResellerSubscription = (_props: { go?: Go }) => {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [yearly, setYearly] = useState(false);
  const [pay, setPay] = useState<Plan | null>(null);
  const [method, setMethod] = useState<'online' | 'balance'>('online');

  const { data: plans = [], isLoading } = useQuery({ queryKey: ['subscription-plans'], queryFn: async () => (await fn<{ plans: Plan[] }>('manage-subscriptions', { action: 'plans' })).plans || [] });
  const { data: mine } = useQuery({ queryKey: ['my-subscription'], queryFn: () => fn<{ subscription: Sub; plan: Plan | null; grace_days: number }>('manage-subscriptions', { action: 'my_subscription' }) });
  const { data: money } = useQuery({ queryKey: ['reseller-money'], queryFn: () => rr<Money>('reseller_money_summary') });
  const { data: history = [] } = useQuery({ queryKey: ['reseller-plan-history'], queryFn: () => rr<Hist[]>('reseller_plan_history') });
  const refresh = () => ['my-subscription', 'reseller-plan-history', 'reseller-money', 'reseller-home'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  useEffect(() => {
    const invoiceId = params.get('invoice_id');
    if (!invoiceId) return;
    (async () => {
      try {
        const data = await fn<{ success: boolean; message?: string }>('uddoktapay', { action: 'verify', invoice_id: invoiceId });
        if (data?.success) { toast.success('Plan payment received — your plan is active.'); refresh(); }
      } catch (e: any) { toast.error(e.message || 'Payment not confirmed yet'); } finally {
        const next = new URLSearchParams(params); next.delete('invoice_id'); setParams(next, { replace: true });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sub = mine?.subscription ?? null;
  const cur = mine?.plan ?? null;
  const isPremium = !!cur?.is_premium && sub?.status === 'active';
  const ends = sub?.current_period_end ?? null;
  const daysLeft = ends ? Math.ceil((new Date(ends.replace(' ', 'T') + (ends.includes('Z') ? '' : 'Z')).getTime() - Date.now()) / 86400000) : null;
  const premiumPlans = plans.filter((p) => p.is_premium);
  const hasYearly = premiumPlans.some((p) => p.billing_period_days >= 300);
  const hasMonthly = premiumPlans.some((p) => p.billing_period_days < 300);
  const shown = useMemo(() => premiumPlans.filter((p) => !(hasYearly && hasMonthly) || (yearly ? p.billing_period_days >= 300 : p.billing_period_days < 300)), [premiumPlans, yearly, hasYearly, hasMonthly]);
  const free = plans.find((p) => !p.is_premium);
  const lockedPrice = (p: Plan) => (sub && sub.plan_id === p.id && sub.price !== null ? Number(sub.price) : Number(p.price));

  const autoRenew = useMutation({ mutationFn: (on: boolean) => fn('manage-subscriptions', { action: on ? 'resume_auto_renew' : 'cancel_auto_renew' }), onSuccess: () => { toast.success('Saved'); refresh(); }, onError: (e: Error) => toast.error(e.message) });
  const payNow = useMutation({
    mutationFn: async (p: Plan) => {
      if (method === 'balance') return rr<{ current_period_end: string }>('reseller_plan_pay_from_balance', { _plan_id: p.id, _auto_renew: true });
      const redirect_url = `${window.location.origin}/reseller?section=subscription`;
      const d = await fn<{ payment_url: string }>('uddoktapay', { action: 'subscription_checkout_create', plan_id: p.id, redirect_url, cancel_url: redirect_url });
      window.location.href = d.payment_url;
      return null;
    },
    onSuccess: (d) => { if (d) { toast.success(`Paid from profit — active until ${shortDate(d.current_period_end)}`); setPay(null); refresh(); } },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-28" /><div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div></div>;

  const payPrice = pay ? lockedPrice(pay) : 0;
  const running = isPremium && daysLeft !== null && daysLeft > 0;
  const newEnd = pay ? new Date((running && ends ? new Date(ends.replace(' ', 'T') + 'Z').getTime() : Date.now()) + pay.billing_period_days * 86400000).toISOString() : null;
  const canBalance = (money?.wallet ?? 0) >= payPrice;

  return (
    <div className="space-y-5">
      <div><h2 className="text-2xl font-bold">Plan &amp; billing</h2><p className="text-sm text-muted-foreground">Every reseller can sell on Free. Premium adds your own brand tools.</p></div>

      <section aria-label="Current plan" className="flex flex-wrap items-center gap-5 rounded-2xl border bg-card p-5">
        <div className="min-w-[260px] flex-1">
          <div className="flex flex-wrap items-center gap-2"><span className="text-xl font-bold">{cur?.name ?? 'Free'}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${isPremium && (daysLeft ?? 1) > 0 ? 'bg-emerald-50 text-emerald-800' : isPremium ? 'bg-amber-50 text-amber-800' : 'bg-muted text-foreground'}`}>{isPremium ? ((daysLeft ?? 1) > 0 ? 'Active' : 'Grace period') : 'Free'}</span></div>
          {isPremium && ends && <p className="mt-1.5 text-sm text-muted-foreground">{(daysLeft ?? 0) > 0 ? `${sub?.auto_renew ? 'Renews' : 'Ends'} ${shortDate(ends)} · ${tk(sub?.price ?? cur?.price)} · ${daysLeft} days left` : `Ended ${shortDate(ends)} — renew within ${mine?.grace_days ?? 0} days of that date to keep Premium`}</p>}
          {!isPremium && <p className="mt-1.5 text-sm text-muted-foreground">Upgrade to sell with landing pages, your own courier and API.</p>}
        </div>
        {isPremium && <div className="min-w-[280px] flex-1 space-y-2 rounded-xl bg-muted/50 p-4 text-sm">
          <div className="flex items-center gap-2"><Checkbox id="ar" checked={!!sub?.auto_renew} disabled={autoRenew.isPending} onCheckedChange={(v) => autoRenew.mutate(v === true)} /><Label htmlFor="ar" className="font-semibold">Auto-renew from my profit balance</Label></div>
          <p className="text-muted-foreground">On the last day we take {tk(sub?.price ?? cur?.price)} from your withdrawable profit. Reminders on WhatsApp/SMS 3 days and 1 day before. If there is not enough, you keep Premium for {mine?.grace_days ?? 0} more days, then landing pages go offline and orders ship by Aziz Bazar courier. Nothing is deleted.</p>
        </div>}
      </section>

      {hasYearly && hasMonthly && (
        <div className="flex justify-center"><div role="group" aria-label="Billing period" className="inline-flex rounded-full bg-muted p-1">
          <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)} className={`min-h-10 rounded-full px-5 text-sm font-semibold ${!yearly ? 'bg-background shadow' : ''}`}>Monthly</button>
          <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)} className={`min-h-10 rounded-full px-5 text-sm font-semibold ${yearly ? 'bg-background shadow' : ''}`}>Yearly</button>
        </div></div>
      )}

      <div className="mx-auto grid max-w-4xl gap-4 md:grid-cols-2">
        {free && <PlanCard name={free.name} price={tk(0)} note="Start selling today" features={free.features.length ? free.features : BASE} missing={PAID_EXTRAS} current={!isPremium} />}
        {shown.map((p) => {
          const curPlan = isPremium && sub?.plan_id === p.id;
          const monthly = p.billing_period_days >= 300 ? Math.round(lockedPrice(p) / 12) : null;
          return <PlanCard key={p.id} name={p.name} price={tk(lockedPrice(p))} per={p.billing_period_days >= 300 ? '/ year' : p.billing_period_days === 30 ? '/ month' : `/ ${p.billing_period_days} days`}
            note={monthly ? `About ${tk(monthly)} a month` : 'Cancel auto-renew any time'} features={['Everything in Free', ...(p.features.length ? p.features : premiumDefaults(p))]} current={curPlan} highlight
            action={<Button className="w-full" onClick={() => { setMethod((money?.wallet ?? 0) >= lockedPrice(p) ? 'balance' : 'online'); setPay(p); }}>{curPlan ? 'Renew now' : isPremium ? `Switch to ${p.name}` : `Get ${p.name}`}</Button>} />;
        })}
      </div>
      {isPremium && free && <p className="text-center text-sm text-muted-foreground">Want to go back to Free? Turn off auto-renew above — you move to Free when the period ends.</p>}

      <section aria-labelledby="hist-h" className="rounded-2xl border bg-card p-5">
        <h3 id="hist-h" className="text-lg font-semibold">Payment history</h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th scope="col" className="py-2 font-semibold">Date</th><th scope="col" className="py-2 font-semibold">Plan</th><th scope="col" className="py-2 font-semibold">Paid with</th><th scope="col" className="py-2 font-semibold">Period ends</th><th scope="col" className="py-2 text-right font-semibold">Amount</th></tr></thead>
            <tbody>
              {history.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">No plan payments yet</td></tr>}
              {history.map((h) => <tr key={h.id} className="border-t"><td className="py-2.5">{shortDate(h.started_at ?? h.created_at)}</td><td className="py-2.5">{h.name}</td>
                <td className="py-2.5">{h.gateway === 'balance' ? 'Profit balance' : h.gateway === 'manual' ? 'Given by Aziz Bazar' : `Online${h.invoice_id ? ` · ${h.invoice_id}` : ''}`}</td>
                <td className="py-2.5">{shortDate(h.current_period_end)}</td><td className="py-2.5 text-right">{h.gateway === 'manual' ? '—' : tk(h.price)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{pay?.name}</DialogTitle><DialogDescription>{running ? 'Your unused days carry over — the new period starts when the current one ends.' : 'Starts right after payment.'}</DialogDescription></DialogHeader>
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between"><span>Price</span><strong>{tk(payPrice)}</strong></div>
            {running && <div className="flex justify-between text-muted-foreground"><span>Unused days carried over</span><span>+{daysLeft} days</span></div>}
            <div className="flex justify-between border-t pt-2"><span>Active until</span><strong>{shortDate(newEnd)}</strong></div>
          </div>
          <div role="radiogroup" aria-label="Pay with" className="space-y-2">
            <label className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${method === 'balance' ? 'border-2 border-primary' : ''} ${!canBalance ? 'opacity-60' : ''}`}><input type="radio" name="pm" checked={method === 'balance'} disabled={!canBalance} onChange={() => setMethod('balance')} /> From profit balance ({tk(money?.wallet ?? 0)}){!canBalance && ' — not enough'}</label>
            <label className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${method === 'online' ? 'border-2 border-primary' : ''}`}><input type="radio" name="pm" checked={method === 'online'} onChange={() => setMethod('online')} /> Online (bKash, Nagad, card)</label>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setPay(null)}>Cancel</Button><Button disabled={payNow.isPending || (method === 'balance' && !canBalance)} onClick={() => pay && payNow.mutate(pay)}>{payNow.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Pay {tk(payPrice)}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const PlanCard = ({ name, price, per, note, features, missing = [], current, highlight, action }: { name: string; price: string; per?: string; note: string; features: string[]; missing?: string[]; current: boolean; highlight?: boolean; action?: React.ReactNode }) => (
  <div className={`relative flex flex-col gap-1.5 rounded-2xl border bg-card p-6 ${highlight ? 'border-2 border-primary' : ''}`}>
    {current && <span className="absolute -top-3 left-5 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">Your plan</span>}
    <p className="text-lg font-bold">{name}</p>
    <p className="text-3xl font-bold">{price} {per && <span className="text-sm font-medium text-muted-foreground">{per}</span>}</p>
    <p className="text-sm text-muted-foreground">{note}</p>
    <ul className="my-3 space-y-2 border-t pt-3 text-sm">
      {features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />{f}</li>)}
      {missing.map((f) => <li key={f} className="flex gap-2 text-muted-foreground"><Minus className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span><span className="sr-only">Not included: </span>{f}</span></li>)}
    </ul>
    <div className="mt-auto">{action}</div>
  </div>
);

export default ResellerSubscription;
