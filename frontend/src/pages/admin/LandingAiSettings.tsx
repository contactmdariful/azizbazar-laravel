import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-ai', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export interface AiSettings {
  enabled: boolean; model: string; monthly_budget_usd: number; daily_limit: number;
  in_per_mtok: number; out_per_mtok: number; has_key: boolean; key_hint: string | null;
  month_spent_usd: number; runs_today: number; runs_month: number;
}

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <div className="space-y-1"><Label className="text-sm">{label}</Label>{children}{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
);

/**
 * "AI Builder Settings" — matches Zabely's admin nav item of the same name: an Anthropic API key
 * the admin pastes in (stored encrypted server-side, never shown again), plus the model/budget/
 * daily-limit knobs that gate the "Generate with AI" option on the New Page screen.
 */
export default function LandingAiSettings() {
  const { isAdmin, isSuperAdmin } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['admin-landing-ai'], queryFn: () => fn('settings_get').then((r) => r.settings as AiSettings), retry: false });
  const [s, setS] = useState<AiSettings | null>(null);
  const [key, setKey] = useState('');
  useEffect(() => { if (data) setS(data); }, [data]);

  const done = (r: { settings: AiSettings }, msg: string) => {
    setS(r.settings); setKey('');
    qc.invalidateQueries({ queryKey: ['admin-landing-ai'] });
    qc.invalidateQueries({ queryKey: ['landing-ai-status'] });
    toast.success(msg);
  };
  const save = useMutation({
    mutationFn: (extra: { clear_key?: boolean } = {}) => fn('settings_save', {
      settings: {
        ...(key.trim() ? { api_key: key.trim() } : {}),
        enabled: s!.enabled, model: s!.model, monthly_budget_usd: s!.monthly_budget_usd,
        daily_limit: s!.daily_limit, in_per_mtok: s!.in_per_mtok, out_per_mtok: s!.out_per_mtok, ...extra,
      },
    }),
    onSuccess: (r) => done(r, 'Saved'), onError: (e: Error) => toast.error(e.message),
  });
  const test = useMutation({
    mutationFn: () => fn('test'),
    onSuccess: () => { toast.success('The key works'); qc.invalidateQueries({ queryKey: ['admin-landing-ai'] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!isAdmin && !isSuperAdmin) {
    return (
      <AdminLayout>
        <AdminPageHeader title="AI Builder settings" description="Only an admin can change the AI builder settings." />
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <AdminPageHeader title="AI Builder settings" description="Use your own Anthropic API key to turn on AI-assisted landing page creation." />
      <div className="mx-auto max-w-2xl">
        {isLoading || !s ? (
          <Card><CardContent className="p-6"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></CardContent></Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4" />AI builder <Badge variant={s.enabled && s.has_key ? 'default' : 'secondary'}>{s.enabled && s.has_key ? 'On' : 'Off'}</Badge>
              </CardTitle>
              <CardDescription>
                Once a key is saved and enabled, "Generate with AI" appears on the New Page screen: describe the page you want and the AI writes a full starting page in your product's existing block types — fully editable afterward, exactly like a template. You pay Anthropic directly for what you use.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label={s.has_key ? `API key (saved, ends in ${s.key_hint})` : 'Anthropic API key'} hint="Stored encrypted on the server and never shown again. Paste a new key to replace it.">
                <Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={s.has_key ? '••••••••••••' : 'sk-ant-…'} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Model"><Input value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })} /></Field>
                <Field label="Monthly budget (USD)" hint="AI stops when the estimate reaches this.">
                  <Input type="number" min={0} step="0.5" value={s.monthly_budget_usd} onChange={(e) => setS({ ...s, monthly_budget_usd: Number(e.target.value) || 0 })} />
                </Field>
                <Field label="Max AI runs per day"><Input type="number" min={1} value={s.daily_limit} onChange={(e) => setS({ ...s, daily_limit: Number(e.target.value) || 0 })} /></Field>
              </div>
              <div className="rounded-lg border p-3">
                <div className="flex justify-between text-xs">
                  <span>This month (estimate)</span>
                  <span>${s.month_spent_usd.toFixed(2)} of ${s.monthly_budget_usd.toFixed(2)} · {s.runs_month} runs · {s.runs_today} today</span>
                </div>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">Enable the AI builder</p>
                  <p className="text-xs text-muted-foreground">{s.has_key || key ? 'Turns on "Generate with AI" on the New Page screen.' : 'Add an API key first.'}</p>
                </div>
                <Switch checked={s.enabled} onCheckedChange={(v) => setS({ ...s, enabled: v })} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button disabled={save.isPending || (s.enabled && !s.has_key && !key.trim())} onClick={() => save.mutate({})}>
                  {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save
                </Button>
                <Button variant="outline" disabled={!s.has_key || test.isPending} onClick={() => test.mutate()}>
                  {test.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Test key
                </Button>
                {s.has_key && (
                  <Button variant="ghost" className="text-destructive" onClick={() => { if (confirm('Remove the saved API key? The AI builder will switch off.')) save.mutate({ clear_key: true }); }}>
                    Remove key
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">The AI only writes text and page layout. It only sees public product details — never cost price, stock, or customer data.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}
