import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { bdDate, bn, rr, taka } from '@/lib/resellerAdmin';

interface Sub { id: string; status: string; started_at: string | null; current_period_end: string | null; gateway: string; auto_renew: number | boolean; created_at: string; price: number; name: string; is_premium: number | boolean; plan_id: string }
interface Plan { id: string; name: string; price: number; billing_period_days: number; is_active: number | boolean }

async function subs(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('manage-subscriptions', { body });
  const msg = (data as { error?: string } | null)?.error;
  if (error || msg) throw new Error(msg || error?.message);
  return data;
}

const isLive = (s: Sub) => s.status === 'active' && (!s.current_period_end || Date.parse(s.current_period_end.replace(' ', 'T') + 'Z') > Date.now());

/** Plan of one reseller: give a plan, add days, stop auto-renew; payment history. */
export default function SubscriptionTab({ id }: { id: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data } = useQuery({ queryKey: ['reseller-profile', id, 'account'], queryFn: () => rr<{ subscriptions: Sub[] }>('admin_reseller_account', { _id: id }) });
  const { data: plans = [] } = useQuery({ queryKey: ['reseller-plans-admin'], queryFn: async () => ((await subs({ action: 'plans_admin' })) as { plans: Plan[] }).plans });
  const [plan, setPlan] = useState('');
  const [days, setDays] = useState('30');
  const ok = (t: string) => { qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); qc.invalidateQueries({ queryKey: ['admin-resellers'] }); toast({ title: t }); };
  const err = (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' });
  const assign = useMutation({ mutationFn: () => subs({ action: 'admin_assign', reseller_id: id, plan_id: plan }), onSuccess: () => ok('Plan assigned'), onError: err });
  const extend = useMutation({ mutationFn: () => rr('admin_reseller_extend_plan', { _id: id, _days: Number(days) }), onSuccess: () => ok('Plan extended'), onError: err });
  const cancel = useMutation({ mutationFn: (sid: string) => subs({ action: 'admin_cancel', subscription_id: sid }), onSuccess: () => ok('Auto-renew off'), onError: err });
  const list = data?.subscriptions ?? [];
  const current = list.find(isLive);
  const left = current?.current_period_end ? Math.ceil((Date.parse(current.current_period_end.replace(' ', 'T') + 'Z') - Date.now()) / 86400000) : null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">Current plan</h2>
        <div className={`rounded-lg p-3 ${current?.is_premium ? 'bg-amber-50' : 'bg-muted/50'}`}>
          <strong>{current?.name ?? 'Free'}</strong>
          <p className="text-sm text-muted-foreground">{current?.current_period_end ? `Valid until ${bdDate(current.current_period_end)} · ${bn(Math.max(0, left ?? 0))} days left` : current ? 'Never expires' : 'No paid plan'}{current && current.auto_renew ? ' · Auto-renew on' : ''}</p>
          {current && !!current.auto_renew && <Button size="sm" variant="outline" className="mt-2" disabled={cancel.isPending} onClick={() => cancel.mutate(current.id)}>Turn off auto-renew</Button>}
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-1.5"><Label htmlFor="ext-days">Extend (days)</Label><Input id="ext-days" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} /></div>
          <Button variant="outline" disabled={!current?.current_period_end || !Number(days) || extend.isPending} onClick={() => extend.mutate()}>Extend plan</Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <div className="space-y-1.5"><Label>Change / assign plan</Label>
            <Select value={plan} onValueChange={setPlan}><SelectTrigger aria-label="Plan"><SelectValue placeholder="Choose a plan" /></SelectTrigger><SelectContent>{plans.filter((p) => p.is_active).map((p) => <SelectItem key={p.id} value={p.id}>{p.name} · {taka(p.price)}{p.billing_period_days ? ` / ${bn(p.billing_period_days)} days` : ''}</SelectItem>)}</SelectContent></Select>
          </div>
          <Button disabled={!plan || assign.isPending} onClick={() => assign.mutate()}>Assign plan</Button>
        </div>
        <p className="text-xs text-muted-foreground">Plans given from here are not charged (gateway: manual).</p>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 font-semibold">History</h2>
        <div className="divide-y text-sm">
          {list.length === 0 && <p className="text-muted-foreground">No subscriptions.</p>}
          {list.map((s) => (
            <div key={s.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>{bdDate(s.started_at ?? s.created_at)} · {s.name}<span className="ml-1 text-xs text-muted-foreground">({s.status})</span></span>
              <span>{taka(s.price)} · {s.gateway === 'manual' ? 'Given by admin' : s.gateway}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
