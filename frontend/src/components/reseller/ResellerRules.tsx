import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { rr, shortDate, tk, type Money } from '@/lib/resellerSelf';

type Rules = { version: number; updated_at: string | null; accepted_version: number | null; accepted_at: string | null; extra: string | null; change_note: string | null;
  suspension_profit_text: string | null; grace_days: number; money: Money };

const useRules = () => useQuery({ queryKey: ['reseller-rules'], queryFn: () => rr<Rules>('reseller_rules'), staleTime: 60000 });

/** Shown on every dashboard page while the reseller hasn't accepted the current rules version. */
export const RulesBanner = ({ onOpen }: { onOpen: () => void }) => {
  const { data } = useRules();
  if (!data || (data.accepted_version ?? 0) >= data.version) return null;
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm">
      <span><strong>{data.accepted_version ? 'The rules were updated.' : 'Please read the reseller rules.'}</strong> Read them and accept to keep using your dashboard smoothly.</span>
      <Button size="sm" onClick={onOpen}>Read the rules</Button>
    </div>
  );
};

const V = ({ children }: { children: React.ReactNode }) => <span className="rounded bg-blue-50 px-1.5 font-semibold text-blue-800">{children}</span>;

/** Rules & policies. Numbers come live from settings, so the page always matches what the system does. */
const ResellerRules = () => {
  const qc = useQueryClient();
  const { data: r, isLoading } = useRules();
  const [agree, setAgree] = useState(false);
  const accept = useMutation({
    mutationFn: () => rr('reseller_rules_accept', { _version: r?.version }),
    onSuccess: () => { toast.success('Thank you — rules accepted'); ['reseller-rules', 'reseller-home'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); },
    onError: (e: Error) => { toast.error(e.message); qc.invalidateQueries({ queryKey: ['reseller-rules'] }); },
  });
  if (isLoading || !r) return <div className="space-y-3"><Skeleton className="h-12 w-80" />{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>;
  const m = r.money;
  const accepted = (r.accepted_version ?? 0) >= r.version;
  const sections: { id: string; title: string; items: React.ReactNode[] }[] = [
    { id: 'r1', title: 'Prices & profit', items: [
      'You buy at the reseller price shown on each product and set your own selling price.',
      <>Selling price must be at least reseller price + packaging <V>{tk(m.packaging)} per order</V>.</>,
      'Your profit = selling price − reseller price − packaging. It shows as pending until the order is delivered.'] },
    { id: 'r2', title: 'Prepaid & orders', items: [
      <>Each new order holds delivery + packaging from prepaid: <V>{tk(m.delivery_inside)} + {tk(m.packaging)} inside Dhaka</V>, <V>{tk(m.delivery_outside)} + {tk(m.packaging)} outside</V>.</>,
      'Not enough prepaid (and no credit left) means the order can’t be placed. Top up or move profit to prepaid.',
      'Cancelled before the courier picks it up: the held amount comes back to prepaid.'] },
    { id: 'r3', title: 'Delivery & returns', items: [
      'Delivered: profit moves to withdrawable.',
      'Returned after pickup: profit is reversed and the held delivery charge is not given back.',
      'Check the customer with Fraud checker before ordering when you are unsure.'] },
    { id: 'r4', title: 'Withdrawals', items: [
      <>Minimum withdrawal <V>{tk(m.min_withdraw)}</V>, only to a payout account you added with an OTP code.</>,
      'A payout account added or changed recently gets an extra check by our team.',
      <>Paid within <V>{m.withdraw_processing}</V>; you get the transaction ID on WhatsApp/SMS.</>] },
    { id: 'r5', title: 'Credit', items: [
      'Aziz Bazar may give a credit limit to trusted resellers. It is used only when prepaid is short.',
      'Credit is repaid first from your next delivered profit or top up.',
      <>Repay within <V>{m.credit_repay_days} days</V> of first use, or new orders pause until it is repaid.</>] },
    { id: 'r6', title: 'Plans & own courier', items: [
      'Premium unlocks landing pages, your own courier and API access.',
      <>If a Premium payment is missed, you keep Premium for <V>{r.grace_days} days</V>; then landing pages go offline and new orders ship by Aziz Bazar courier. Nothing is deleted.</>,
      'With your own courier, each order holds the product cost + packaging (no delivery charge); after we hand the parcel over, the product is yours and returns come back to you.'] },
    { id: 'r7', title: 'Not allowed', items: [
      'Fake or test orders, or orders to your own number to earn profit.',
      'False claims about products, prices or warranty.',
      'Sharing or selling customers’ phone numbers and addresses.',
      'Presenting yourself as Aziz Bazar.'] },
    { id: 'r8', title: 'Warnings & suspension', items: [
      <>Return rate over <V>25% in 90 days</V> (with 10 or more finished orders) gets a warning.</>,
      'Breaking the “Not allowed” rules can lead to suspension.',
      ...(r.suspension_profit_text ? [r.suspension_profit_text] : []),
      'Questions or disagreement: open a ticket in Support.'] },
  ];

  return (
    <div className="space-y-5 pb-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-2xl font-bold">Rules &amp; policies</h2><p className="text-sm text-muted-foreground">Version {r.version}{r.updated_at ? ` · updated ${shortDate(r.updated_at)}` : ''} · <V>blue values</V> come live from Aziz Bazar settings</p></div>
        <Button variant="outline" onClick={() => window.print()}>Print / save PDF</Button>
      </div>
      {!accepted && r.accepted_version && r.change_note && <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm"><strong>What changed in version {r.version}:</strong> <span className="whitespace-pre-line">{r.change_note}</span></div>}
      {accepted && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">You accepted version {r.version}{r.accepted_at ? ` on ${shortDate(r.accepted_at)}` : ''}.</p>}
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Sections" className="h-fit space-y-0.5 rounded-2xl border bg-card p-3 text-sm lg:sticky lg:top-20">
          {sections.map((s, i) => <a key={s.id} href={`#${s.id}`} className="block rounded-lg px-3 py-2 hover:bg-muted">{i + 1}. {s.title}</a>)}
          {r.extra && <a href="#r9" className="block rounded-lg px-3 py-2 hover:bg-muted">{sections.length + 1}. More from Aziz Bazar</a>}
        </nav>
        <div className="space-y-3 text-sm leading-relaxed">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-20 rounded-2xl border bg-card p-5">
              <h3 className="mb-2 text-base font-semibold">{i + 1}. {s.title}</h3>
              <ol className="list-decimal space-y-1.5 pl-5">{s.items.map((it, j) => <li key={j}>{it}</li>)}</ol>
            </section>
          ))}
          {r.extra && <section id="r9" className="scroll-mt-20 rounded-2xl border bg-card p-5"><h3 className="mb-2 text-base font-semibold">{sections.length + 1}. More from Aziz Bazar</h3><p className="whitespace-pre-line">{r.extra}</p></section>}
        </div>
      </div>
      {!accepted && (
        <div role="region" aria-label="Accept rules" className="sticky bottom-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 p-4 text-white md:bottom-4">
          <div className="flex items-center gap-2"><Checkbox id="agree" checked={agree} onCheckedChange={(v) => setAgree(v === true)} className="border-white data-[state=checked]:bg-orange-500" /><Label htmlFor="agree" className="text-white">I have read and accept the rules (version {r.version})</Label></div>
          <Button disabled={!agree || accept.isPending} onClick={() => accept.mutate()} className="bg-orange-500 text-slate-900 hover:bg-orange-400">Accept</Button>
        </div>
      )}
    </div>
  );
};

export default ResellerRules;
