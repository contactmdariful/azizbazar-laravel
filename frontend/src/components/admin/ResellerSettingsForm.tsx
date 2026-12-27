import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Save } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { bdDate, rr } from '@/lib/resellerAdmin';

function MoneySettings() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [pack, setPack] = useState('');
  const [minimum, setMinimum] = useState('');
  const { data: settings, isLoading, error } = useQuery({
    queryKey: ['reseller-settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('reseller_settings').select('*').limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => { if (settings) { setPack(String(settings.packaging_cost)); setMinimum(String(settings.min_withdraw_amount)); } }, [settings]);
  const save = useMutation({
    mutationFn: async () => {
      if (!settings) throw new Error('Settings are unavailable');
      const { error } = await supabase.from('reseller_settings').update({ packaging_cost: Number(pack), min_withdraw_amount: Number(minimum) }).eq('id', settings.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['reseller-settings'] }); toast({ title: 'Settings saved' }); },
    onError: (e: Error) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });
  if (isLoading) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  if (error || !settings) return <p className="text-destructive">{error ? 'Unable to load reseller settings.' : 'No reseller settings found.'}</p>;
  const valid = pack.trim() !== '' && minimum.trim() !== '' && Number.isFinite(Number(pack)) && Number(pack) >= 0 && Number.isFinite(Number(minimum)) && Number(minimum) >= 0;
  return <form className="max-w-2xl space-y-6" onSubmit={e => { e.preventDefault(); if (valid) save.mutate(); }}>
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="packaging-cost">Packaging cost per order (৳)</Label><Input id="packaging-cost" type="number" min="0" step="any" required value={pack} onChange={e => setPack(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="minimum-withdrawal">Minimum withdraw (৳)</Label><Input id="minimum-withdrawal" type="number" min="0" step="any" required value={minimum} onChange={e => setMinimum(e.target.value)} /></div>
    </div>
    <Button type="submit" disabled={!valid || save.isPending}>{save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save settings</Button>
  </form>;
}
type RulesSettings = { rules_version: number; rules_updated_at: string | null; accepted_count: number; approved_count: number; credit_repay_days: number | null; plan_grace_days: number | null;
  withdraw_processing_text: string | null; rules_extra: string | null; rules_change_note: string | null; suspension_profit_text: string | null };

/** Rules, credit and plan settings shown to resellers (Rules & policies page, balance page, renewals). */
function RulesSettingsForm() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data } = useQuery({ queryKey: ['reseller-rules-settings'], queryFn: () => rr<RulesSettings>('admin_reseller_settings_get') });
  const [f, setF] = useState({ credit_repay_days: '15', plan_grace_days: '3', withdraw_processing_text: '', suspension_profit_text: '', rules_extra: '', rules_change_note: '' });
  const [publish, setPublish] = useState(false);
  useEffect(() => { if (data) setF({ credit_repay_days: String(data.credit_repay_days ?? 15), plan_grace_days: String(data.plan_grace_days ?? 3), withdraw_processing_text: data.withdraw_processing_text ?? '',
    suspension_profit_text: data.suspension_profit_text ?? '', rules_extra: data.rules_extra ?? '', rules_change_note: data.rules_change_note ?? '' }); }, [data]);
  const save = useMutation({
    mutationFn: () => rr<RulesSettings>('admin_reseller_settings_save', { _credit_repay_days: Number(f.credit_repay_days) || 15, _plan_grace_days: Number(f.plan_grace_days) || 0,
      _withdraw_processing_text: f.withdraw_processing_text, _suspension_profit_text: f.suspension_profit_text, _rules_extra: f.rules_extra, _rules_change_note: f.rules_change_note, _publish: publish }),
    onSuccess: (d) => { setPublish(false); qc.setQueryData(['reseller-rules-settings'], d); toast({ title: publish ? `Rules version ${d.rules_version} published` : 'Saved' }); },
    onError: (e: Error) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });
  if (!data) return <Loader2 className="h-6 w-6 animate-spin text-primary" />;
  return <form className="max-w-2xl space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
    <div className="rounded-xl border bg-muted/40 p-4 text-sm">Rules version <strong>{data.rules_version}</strong>{data.rules_updated_at ? ` · published ${bdDate(data.rules_updated_at)}` : ''} · accepted by <strong>{data.accepted_count}</strong> of {data.approved_count} active resellers. The rules page reads packaging, delivery charges, minimum withdraw and the values below live.</div>
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="rs-credit">Credit repay days</Label><Input id="rs-credit" inputMode="numeric" value={f.credit_repay_days} onChange={(e) => setF({ ...f, credit_repay_days: e.target.value.replace(/[^\d]/g, '') })} /><p className="text-xs text-muted-foreground">After the first use; overdue credit pauses new orders. Credit limits are set per reseller (profile → Wallet).</p></div>
      <div className="space-y-2"><Label htmlFor="rs-grace">Premium grace days</Label><Input id="rs-grace" inputMode="numeric" value={f.plan_grace_days} onChange={(e) => setF({ ...f, plan_grace_days: e.target.value.replace(/[^\d]/g, '') })} /><p className="text-xs text-muted-foreground">Premium keeps working this many days after the period ends.</p></div>
    </div>
    <div className="space-y-2"><Label htmlFor="rs-wd">Withdrawal processing time shown to resellers</Label><Input id="rs-wd" maxLength={200} placeholder="30 minutes to 24 hours" value={f.withdraw_processing_text} onChange={(e) => setF({ ...f, withdraw_processing_text: e.target.value })} /></div>
    <div className="space-y-2"><Label htmlFor="rs-susp">What happens to earned profit on suspension (optional)</Label><Input id="rs-susp" maxLength={500} value={f.suspension_profit_text} onChange={(e) => setF({ ...f, suspension_profit_text: e.target.value })} /></div>
    <div className="space-y-2"><Label htmlFor="rs-extra">Extra rules (optional, shown as a last section)</Label><Textarea id="rs-extra" rows={5} maxLength={8000} value={f.rules_extra} onChange={(e) => setF({ ...f, rules_extra: e.target.value })} /></div>
    <div className="space-y-2 rounded-xl border p-4">
      <div className="flex items-center gap-2"><Checkbox id="rs-pub" checked={publish} onCheckedChange={(v) => setPublish(v === true)} /><Label htmlFor="rs-pub">Publish as a new rules version — every reseller must accept again</Label></div>
      {publish && <><Label htmlFor="rs-note">What changed (resellers see this)</Label><Textarea id="rs-note" rows={3} maxLength={2000} value={f.rules_change_note} onChange={(e) => setF({ ...f, rules_change_note: e.target.value })} /></>}
    </div>
    <Button type="submit" disabled={save.isPending}>{save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{publish ? 'Save and publish' : 'Save'}</Button>
  </form>;
}

export default function ResellerSettingsForm() {
  return <div className="space-y-10">
    <MoneySettings />
    <section className="space-y-3 border-t pt-6"><h2 className="text-lg font-semibold">Rules, credit &amp; plans</h2><RulesSettingsForm /></section>
  </div>;
}
