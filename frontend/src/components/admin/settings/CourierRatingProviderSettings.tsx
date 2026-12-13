import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Loader2, PlugZap, Save, ShieldCheck } from 'lucide-react';
import { DEFAULT_RATING_CONFIG, PROVIDER_LABELS, readRatingConfig, type RatingConfig, type RatingProviderId } from '../../../../supabase/functions/_shared/courier-rating';

type ProviderStatus = { label: string; enabled: boolean; configured: boolean; verifiedAdapter: boolean; cooldown: { kind: string; message: string; until?: string; resetSource?: string } | null };
const ORDER: RatingProviderId[] = ['steadfast', 'bdcourier', 'pathao'];
const CRED_HINT: Record<RatingProviderId, string> = {
  steadfast: 'Uses the Steadfast API key/secret saved in Settings → Couriers (same as parcel booking).',
  bdcourier: 'Uses the BD Courier API key saved below. Kept saved while disabled.',
  pathao: 'Not available yet — waiting for verified Pathao merchant documentation and a live test.',
};

export default function CourierRatingProviderSettings() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [config, setConfig] = useState<RatingConfig>(DEFAULT_RATING_CONFIG);
  const [saving, setSaving] = useState(false);
  const [testPhone, setTestPhone] = useState('');
  const [testing, setTesting] = useState<RatingProviderId | null>(null);
  const [results, setResults] = useState<Partial<Record<RatingProviderId, { ok: boolean; text: string }>>>({});

  const status = useQuery({
    queryKey: ['courier-rating-provider-status'],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('check-courier-history', { body: { action: 'provider_status' } });
      if (error || !data?.success) throw new Error(data?.message || error?.message || 'Could not load provider status');
      return data as { config: RatingConfig; providers: Record<RatingProviderId, ProviderStatus> };
    },
  });
  useEffect(() => { if (status.data?.config) setConfig(readRatingConfig(status.data.config)); }, [status.data]);

  const setEnabled = (p: RatingProviderId, enabled: boolean) => setConfig(c => ({
    ...c, providers: { ...c.providers, [p]: { enabled } },
    primary: !enabled && c.primary === p ? null : c.primary, fallback: !enabled && c.fallback === p ? null : c.fallback,
  }));

  const save = async () => {
    if (config.primary && !config.providers[config.primary].enabled) return toast({ title: 'Primary provider must be enabled', variant: 'destructive' });
    setSaving(true);
    const value = readRatingConfig(config) as unknown as Json;
    const { error } = await supabase.from('site_settings').upsert({ key: 'courier_rating_config', value }, { onConflict: 'key' });
    setSaving(false);
    if (error) return toast({ title: 'Could not save rating providers', description: error.message, variant: 'destructive' });
    toast({ title: 'Courier rating providers saved' });
    queryClient.invalidateQueries({ queryKey: ['courier-rating-provider-status'] });
  };

  const test = async (p: RatingProviderId) => {
    setTesting(p);
    try {
      const { data, error } = await supabase.functions.invoke('check-courier-history', { body: { action: 'test_provider', provider: p, phone: testPhone } });
      let body = data;
      if (error && 'context' in error && error.context instanceof Response) body = await error.context.json().catch(() => null);
      if (body?.success) {
        const n = body.normalized;
        setResults(r => ({ ...r, [p]: { ok: true, text: `Connected (HTTP ${body.httpStatus}). Delivered ${n.delivered_parcels ?? '—'}, cancelled ${n.cancelled_parcels ?? '—'}, success ${n.success_rate ?? '—'}%. Fields: ${body.fieldsDetected.join(', ')}` } }));
      } else {
        setResults(r => ({ ...r, [p]: { ok: false, text: body?.providerMessage || body?.message || 'Test failed' } }));
      }
    } finally {
      setTesting(null);
      queryClient.invalidateQueries({ queryKey: ['courier-rating-provider-status'] });
    }
  };

  const enabledList = ORDER.filter(p => config.providers[p].enabled);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" />Courier rating providers</CardTitle>
        <CardDescription>Which service checks a customer's delivery history. This never changes the courier used to book parcels.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {status.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : status.error ? <p className="text-sm text-destructive">{(status.error as Error).message}</p> : null}
        <div className="space-y-3">
          {ORDER.map(p => {
            const st = status.data?.providers?.[p];
            const result = results[p];
            return (
              <div key={p} className="rounded-lg border p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{PROVIDER_LABELS[p]}</span>
                    {config.primary === p && <Badge>Primary</Badge>}
                    {config.fallback === p && <Badge variant="secondary">Fallback</Badge>}
                    {st && (p === 'pathao' ? <Badge variant="outline">Not verified</Badge> : st.configured ? <Badge variant="outline">Credentials saved</Badge> : <Badge variant="destructive">No credentials</Badge>)}
                    {st?.cooldown && <Badge variant="destructive">{st.cooldown.kind === 'rate_limited' ? 'Search limit reached — not a rating' : `Paused: ${st.cooldown.kind.replace('_', ' ')}`}</Badge>}
                  </div>
                  <Switch aria-label={`Enable ${PROVIDER_LABELS[p]} rating`} checked={config.providers[p].enabled} disabled={p === 'pathao'} onCheckedChange={v => setEnabled(p, v)} />
                </div>
                <p className="text-xs text-muted-foreground">{CRED_HINT[p]}</p>
                {st?.cooldown && <p className="text-xs text-destructive break-words">{st.cooldown.message}{st.cooldown.until ? ` — no requests until ${new Date(st.cooldown.until).toLocaleString('en-GB')}${st.cooldown.resetSource === 'provider' ? ' (Steadfast reset time)' : ' (our retry time; Steadfast gave no reset time)'}` : ''}</p>}
                {p !== 'pathao' && (
                  <Button size="sm" variant="outline" disabled={!!testing || !status.data?.providers?.[p]?.enabled || !testPhone.trim()} onClick={() => test(p)}>
                    {testing === p ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <PlugZap className="mr-2 h-3.5 w-3.5" />}Test connection
                  </Button>
                )}
                {result && <p className={`text-xs break-words ${result.ok ? 'text-primary' : 'text-destructive'}`}>{result.text}</p>}
              </div>
            );
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Primary provider</Label>
            <Select value={config.primary ?? 'none'} onValueChange={v => setConfig(c => ({ ...c, primary: v === 'none' ? null : v as RatingProviderId, fallback: c.fallback === v ? null : c.fallback }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">None (ratings off)</SelectItem>{enabledList.map(p => <SelectItem key={p} value={p}>{PROVIDER_LABELS[p]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Fallback provider</Label>
            <Select value={config.fallback ?? 'none'} onValueChange={v => setConfig(c => ({ ...c, fallback: v === 'none' ? null : v as RatingProviderId }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">None</SelectItem>{enabledList.filter(p => p !== config.primary).map(p => <SelectItem key={p} value={p}>{PROVIDER_LABELS[p]}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Used only when the primary times out, is down or hits its limit — never for wrong keys or invalid numbers.</p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="rating-test-phone">Test phone number</Label>
          <Input id="rating-test-phone" type="tel" className="max-w-xs" placeholder="01XXXXXXXXX" value={testPhone} onChange={e => setTestPhone(e.target.value)} />
          <p className="text-xs text-muted-foreground">Save first, then test an enabled provider. Each test uses one real lookup.</p>
        </div>
        <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save rating providers</Button>
      </CardContent>
    </Card>
  );
}
