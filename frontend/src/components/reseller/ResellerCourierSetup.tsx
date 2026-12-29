import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Loader2, Truck } from 'lucide-react';
import { callManageResellers } from '@/components/admin/ResellerEditDialog';
import { rr, shortDate, tk, type Money } from '@/lib/resellerSelf';
import { PageHead } from './rui';

type Status = { use_own_courier: boolean; premium: boolean; default_courier_code: string | null; couriers: { code: string; store_id: string | null; is_active: boolean | number; updated_at: string }[];
  last_booking: { order_number: string; consignment_id: string; updated_at: string } | null; money: Money };
type Test = { ok: boolean; message: string; balance?: number | string };

const COURIERS = [
  { code: 'steadfast', label: 'Steadfast', key: 'API key', secret: 'Secret key', store: null, help: 'Steadfast merchant panel → API.' },
  { code: 'pathao', label: 'Pathao', key: 'Client ID', secret: 'Client secret', store: 'Store ID', help: 'Pathao merchant panel → Developers API. Store ID is under Stores.' },
  { code: 'redx', label: 'RedX', key: 'API access token', secret: null, store: 'Pickup store ID', help: 'RedX merchant panel → API. Pickup store ID is under Pickup stores.' },
];
const STEPS = ['Shipping mode', 'Connect courier', 'Default courier', 'Check & turn on'];
const label = (code: string | null) => COURIERS.find((c) => c.code === code)?.label ?? code ?? '—';

/** Courier setup wizard: Aziz Bazar courier or your own (Premium), connect + test, default courier, turn on. */
const ResellerCourierSetup = () => {
  const qc = useQueryClient();
  const { data: st, isLoading } = useQuery({ queryKey: ['reseller-courier-status'], queryFn: () => rr<Status>('reseller_courier_status') });
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<'aziz' | 'own'>('aziz');
  const [pick, setPick] = useState('steadfast');
  const [f, setF] = useState({ api_key: '', api_secret: '', store_id: '' });
  const [tests, setTests] = useState<Record<string, Test>>({});
  const [ack, setAck] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['reseller-courier-status'] }); qc.invalidateQueries({ queryKey: ['reseller-money'] }); };

  useEffect(() => { if (st) { setMode(st.use_own_courier ? 'own' : 'aziz'); if (st.couriers[0]) setPick(st.default_courier_code ?? st.couriers[0].code); } }, [st?.use_own_courier]); // eslint-disable-line react-hooks/exhaustive-deps

  const err = (e: Error) => toast.error(e.message || 'Something went wrong');
  const save = useMutation({
    mutationFn: async () => { await callManageResellers({ action: 'courier_credentials_upsert', code: pick, api_key: f.api_key.trim(), api_secret: f.api_secret.trim() || undefined, store_id: f.store_id.trim() || undefined }); return rr<Test>('reseller_courier_test', { _code: pick }); },
    onSuccess: (t) => { setTests((x) => ({ ...x, [pick]: t })); setF({ api_key: '', api_secret: '', store_id: '' }); refresh(); t.ok ? toast.success(`${label(pick)} connected`) : toast.error(t.message); },
    onError: err,
  });
  const test = useMutation({ mutationFn: (code: string) => rr<Test>('reseller_courier_test', { _code: code }), onSuccess: (t, code) => setTests((x) => ({ ...x, [code]: t })), onError: err });
  const remove = useMutation({ mutationFn: (code: string) => callManageResellers({ action: 'courier_credentials_delete', code }), onSuccess: () => { toast.success('Removed'); refresh(); }, onError: err });
  const setDefault = useMutation({ mutationFn: (code: string) => rr('reseller_set_default_courier', { _code: code }), onSuccess: () => { refresh(); setStep(4); }, onError: err });
  const toggle = useMutation({
    mutationFn: async (on: boolean) => { const r: any = await callManageResellers({ action: 'toggle_own_courier', on }); if (r?.success === false) throw new Error(r.error); },
    onSuccess: (_d, on) => { toast.success(on ? 'Own courier is on for new orders' : 'New orders ship by Aziz Bazar courier'); refresh(); },
    onError: err,
  });

  if (isLoading || !st) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-96" /></div>;
  const m = st.money;
  const connected = st.couriers.filter((c) => c.is_active);
  const conn = (code: string) => st.couriers.find((c) => c.code === code);
  const spec = COURIERS.find((c) => c.code === pick)!;
  const lowForOwn = st.use_own_courier && m.orders_covered < 1;

  return (
    <div className="space-y-5">
      <PageHead icon={Truck} tone="orange" title="Courier setup" sub="Choose who delivers your orders. You can change this any time; it applies to new orders." />
      <ol aria-label="Steps" className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s}><button type="button" aria-current={step === i + 1 ? 'step' : undefined} onClick={() => setStep(i + 1)} disabled={mode === 'aziz' && i > 0}
            className={`min-h-14 w-full rounded-xl border px-3 py-2 text-left text-sm disabled:opacity-50 ${step === i + 1 ? 'border-foreground bg-foreground text-background' : i + 1 < step ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'bg-card'}`}>
            <span className="block text-xs">Step {i + 1}</span><strong>{s}</strong></button></li>
        ))}
      </ol>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {step === 1 && <section aria-labelledby="s1" className="rounded-2xl border bg-card p-5">
            <h3 id="s1" className="mb-3 text-lg font-semibold">1. How should your orders ship?</h3>
            <div role="radiogroup" aria-label="Shipping mode" className="grid gap-3 md:grid-cols-2">
              <label className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-4 text-sm ${mode === 'aziz' ? 'border-2 border-primary bg-primary/5' : ''}`}>
                <span className="flex items-center gap-2 text-base font-bold"><input type="radio" name="mode" checked={mode === 'aziz'} onChange={() => setMode('aziz')} /> Aziz Bazar courier</span>
                <span className="text-muted-foreground">We pack, ship and collect cash. Each order holds delivery + packaging from prepaid ({tk(m.delivery_inside + m.packaging)} Dhaka / {tk(m.delivery_outside + m.packaging)} outside).</span>
                <span className="font-semibold text-emerald-700">Everyone · no setup</span>
              </label>
              <label className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-4 text-sm ${mode === 'own' ? 'border-2 border-primary bg-primary/5' : ''}`}>
                <span className="flex items-center gap-2 text-base font-bold"><input type="radio" name="mode" checked={mode === 'own'} onChange={() => setMode('own')} /> My own courier</span>
                <span className="text-muted-foreground">Parcels go out with your courier account and your cash collection. Each order holds the product cost + packaging from prepaid.</span>
                <span className="font-semibold text-orange-800">Premium plan{st.premium ? ' · you have it' : ''}</span>
              </label>
            </div>
            {mode === 'own' && !st.premium && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm">Your own courier needs an active Premium plan. Get Premium in Plan &amp; billing, then come back here.</p>}
            <div className="mt-4 flex justify-end gap-2">
              {mode === 'aziz'
                ? <Button disabled={toggle.isPending || !st.use_own_courier} onClick={() => toggle.mutate(false)}>{st.use_own_courier ? 'Use Aziz Bazar courier' : 'Aziz Bazar courier is on'}</Button>
                : <Button disabled={!st.premium} onClick={() => setStep(2)}>Continue</Button>}
            </div>
          </section>}

          {step === 2 && <section aria-labelledby="s2" className="space-y-4 rounded-2xl border bg-card p-5">
            <h3 id="s2" className="text-lg font-semibold">2. Connect your courier account</h3>
            <div role="group" aria-label="Courier" className="grid grid-cols-3 gap-2">
              {COURIERS.map((c) => <Button key={c.code} type="button" variant="outline" aria-pressed={pick === c.code} className={pick === c.code ? 'border-2 border-primary bg-primary/5' : ''} onClick={() => setPick(c.code)}>{c.label}{conn(c.code) ? ' · connected' : ''}</Button>)}
            </div>
            {conn(pick) && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/50 p-3 text-sm">
              <span className="flex-1">{label(pick)} is connected{conn(pick)?.store_id ? ` (store ${conn(pick)?.store_id})` : ''}. Enter new keys below only to replace them.</span>
              <Button size="sm" variant="outline" disabled={test.isPending} onClick={() => test.mutate(pick)}>{test.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Test connection</Button>
              <Button size="sm" variant="outline" className="text-destructive" disabled={remove.isPending} onClick={() => remove.mutate(pick)}>Remove</Button>
            </div>}
            {tests[pick] && <p role="status" className={`text-sm font-semibold ${tests[pick].ok ? 'text-emerald-700' : 'text-red-700'}`}>{tests[pick].ok ? '✓ ' : '✗ '}{tests[pick].message}{tests[pick].balance !== undefined && tests[pick].balance !== null ? ` — courier balance ${tk(tests[pick].balance)}` : ''}</p>}
            <div className="grid gap-3 md:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="ck">{spec.key}</Label><Input id="ck" autoComplete="off" value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} /></div>
              {spec.secret && <div className="space-y-1.5"><Label htmlFor="cs">{spec.secret}</Label><Input id="cs" type="password" autoComplete="off" value={f.api_secret} onChange={(e) => setF({ ...f, api_secret: e.target.value })} /></div>}
              {spec.store && <div className="space-y-1.5"><Label htmlFor="cst">{spec.store}</Label><Input id="cst" value={f.store_id} onChange={(e) => setF({ ...f, store_id: e.target.value })} /></div>}
            </div>
            <p className="text-xs text-muted-foreground">Find these in {spec.help} They are only used to book your parcels.</p>
            <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(1)}>Back</Button>
              <div className="flex gap-2"><Button variant="outline" disabled={!f.api_key.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save &amp; test</Button>
                <Button disabled={!connected.length} onClick={() => setStep(3)}>Continue</Button></div></div>
          </section>}

          {step === 3 && <section aria-labelledby="s3" className="space-y-4 rounded-2xl border bg-card p-5">
            <h3 id="s3" className="text-lg font-semibold">3. Default courier</h3>
            <p className="text-sm text-muted-foreground">Aziz Bazar books your parcels with this courier.</p>
            <div role="radiogroup" aria-label="Default courier" className="grid gap-2 md:grid-cols-3">
              {connected.map((c) => <label key={c.code} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${pick === c.code ? 'border-2 border-primary' : ''}`}><input type="radio" name="dc" checked={pick === c.code} onChange={() => setPick(c.code)} />{label(c.code)}</label>)}
            </div>
            <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(2)}>Back</Button><Button disabled={!conn(pick) || setDefault.isPending} onClick={() => setDefault.mutate(pick)}>Continue</Button></div>
          </section>}

          {step === 4 && <section aria-labelledby="s4" className="space-y-3 rounded-2xl border bg-card p-5">
            <h3 id="s4" className="text-lg font-semibold">4. Check and turn on</h3>
            <dl className="space-y-2 rounded-xl bg-muted/50 p-4 text-sm">
              <div className="flex justify-between gap-3"><dt>Ship with</dt><dd className="font-semibold">{label(st.default_courier_code ?? pick)} (your account)</dd></div>
              <div className="flex justify-between gap-3"><dt>Held from prepaid per order</dt><dd className="font-semibold">Full product cost (reseller price)</dd></div>
              <div className="flex justify-between gap-3"><dt>Cash from customer</dt><dd className="font-semibold">Collected by your courier</dd></div>
              <div className="flex justify-between gap-3"><dt>Cancelled before pickup</dt><dd className="font-semibold">Product cost back to prepaid</dd></div>
              <div className="flex justify-between gap-3"><dt>After pickup</dt><dd className="text-right font-semibold">The product is yours; returns come back to you</dd></div>
            </dl>
            <div className="flex items-center gap-2 text-sm"><Checkbox id="ack" checked={ack} onCheckedChange={(v) => setAck(v === true)} /><Label htmlFor="ack" className="font-normal">I understand how own-courier orders work (see Rules &amp; policies)</Label></div>
            <div className="flex justify-between"><Button variant="outline" onClick={() => setStep(3)}>Back</Button>
              {st.use_own_courier ? <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate(false)}>Turn off own courier</Button>
                : <Button disabled={!ack || toggle.isPending || !connected.length} onClick={() => toggle.mutate(true)}>{toggle.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Turn on own courier</Button>}</div>
          </section>}
        </div>

        <aside aria-label="Courier status" className="h-fit space-y-3 rounded-2xl border bg-card p-5 text-sm">
          <h3 className="text-base font-semibold">Status</h3>
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Mode</span><strong>{st.use_own_courier ? 'Own courier · On' : 'Aziz Bazar courier'}</strong></div>
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Connected</span><strong>{connected.length ? connected.map((c) => label(c.code)).join(', ') : 'None'}</strong></div>
          {st.default_courier_code && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Default</span><strong>{label(st.default_courier_code)}</strong></div>}
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Last booking</span><strong>{st.last_booking ? `${shortDate(st.last_booking.updated_at)} · ${st.last_booking.order_number}` : '—'}</strong></div>
          <div className="flex justify-between gap-2"><span className="text-muted-foreground">Prepaid</span><strong className={lowForOwn ? 'text-amber-700' : ''}>{tk(m.prepaid)}</strong></div>
          <p className="rounded-xl bg-amber-50 p-3 text-[13px]">If Premium ends, new orders ship by Aziz Bazar courier automatically, so you never lose an order.</p>
        </aside>
      </div>
    </div>
  );
};

export default ResellerCourierSetup;
