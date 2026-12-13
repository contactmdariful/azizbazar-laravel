import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Mail, Send, KeyRound } from 'lucide-react';

async function callEmail(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('email-service', { body });
  if (error) {
    let msg = error.message;
    if (error instanceof FunctionsHttpError) {
      try { msg = (await error.context.json()).error || msg; } catch { /* keep */ }
    }
    throw new Error(msg);
  }
  return data;
}

const EmailSettings = () => {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['email-settings'], queryFn: () => callEmail({ action: 'get_settings' }) });
  const s = data?.settings;

  const [form, setForm] = useState({
    enabled: false, from_name: '', from_email: '', reply_to: '', resend_api_key: '',
    send_password_reset: true, send_order_updates: true, send_reseller_notices: true,
  });
  useEffect(() => {
    if (s) setForm((f) => ({
      ...f, enabled: s.enabled, from_name: s.from_name || '', from_email: s.from_email || '', reply_to: s.reply_to || '',
      send_password_reset: s.send_password_reset, send_order_updates: s.send_order_updates, send_reseller_notices: s.send_reseller_notices,
      resend_api_key: '',
    }));
  }, [s]);

  const save = useMutation({
    mutationFn: () => callEmail({ action: 'save_settings', settings: form }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['email-settings'] }); toast({ title: 'Email settings saved' }); },
    onError: (e: Error) => toast({ title: 'Error', description: e.message, variant: 'destructive' }),
  });

  const [testTo, setTestTo] = useState('');
  const test = useMutation({
    mutationFn: () => callEmail({ action: 'send_test', to: testTo }),
    onSuccess: () => { toast({ title: 'Test email sent', description: testTo }); qc.invalidateQueries({ queryKey: ['email-logs'] }); },
    onError: (e: Error) => { toast({ title: 'Send failed', description: e.message, variant: 'destructive' }); qc.invalidateQueries({ queryKey: ['email-logs'] }); },
  });

  const [msg, setMsg] = useState({ to: '', subject: '', message: '' });
  const sendMsg = useMutation({
    mutationFn: () => callEmail({ action: 'send_message', ...msg }),
    onSuccess: () => { toast({ title: 'Email sent', description: msg.to }); setMsg({ to: '', subject: '', message: '' }); qc.invalidateQueries({ queryKey: ['email-logs'] }); },
    onError: (e: Error) => toast({ title: 'Send failed', description: e.message, variant: 'destructive' }),
  });

  const { data: logs } = useQuery({
    queryKey: ['email-logs'],
    queryFn: async () => (await (supabase as any).from('email_logs').select('*').order('created_at', { ascending: false }).limit(50)).data || [],
  });

  const toggle = (k: 'send_password_reset' | 'send_order_updates' | 'send_reseller_notices', label: string, desc: string) => (
    <div className="flex items-center justify-between gap-4 rounded-md border p-3">
      <div><p className="font-medium text-sm">{label}</p><p className="text-xs text-muted-foreground">{desc}</p></div>
      <Switch checked={form[k]} onCheckedChange={(v) => setForm({ ...form, [k]: v })} />
    </div>
  );

  return (
    <AdminLayout>
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Mail className="h-6 w-6" /> Email (Resend)</h1>
          <p className="text-muted-foreground text-sm">Send password resets, order updates, reseller notices and messages through Resend.</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Resend connection
              {s?.has_api_key && s?.enabled ? <Badge>Active</Badge> : <Badge variant="secondary">Not active</Badge>}
            </CardTitle>
            <CardDescription>Get your API key from resend.com → API Keys. The sender email must use a domain verified in Resend.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (
              <>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div><p className="font-medium">Enable email sending</p><p className="text-xs text-muted-foreground">When off, password reset falls back to the default system email.</p></div>
                  <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} />
                </div>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Resend API key</Label>
                  <Input type="password" autoComplete="off" placeholder={s?.has_api_key ? `Saved: ${s.api_key_hint} — enter a new key to replace` : 're_xxxxxxxxx'}
                    value={form.resend_api_key} onChange={(e) => setForm({ ...form, resend_api_key: e.target.value })} />
                  <p className="text-xs text-muted-foreground">The key is stored on the server and never shown again.</p>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Sender name</Label><Input value={form.from_name} onChange={(e) => setForm({ ...form, from_name: e.target.value })} placeholder="Aziz Bazar" /></div>
                  <div className="space-y-2"><Label>Sender email</Label><Input type="email" value={form.from_email} onChange={(e) => setForm({ ...form, from_email: e.target.value })} placeholder="noreply@azizbazar.com" /></div>
                  <div className="space-y-2 sm:col-span-2"><Label>Reply-to email (optional)</Label><Input type="email" value={form.reply_to} onChange={(e) => setForm({ ...form, reply_to: e.target.value })} placeholder="support@azizbazar.com" /></div>
                </div>
                <div className="space-y-2">
                  <Label>Which emails to send</Label>
                  {toggle('send_password_reset', 'Password reset', 'Forgot-password emails for admins and resellers')}
                  {toggle('send_order_updates', 'Order updates', 'Confirmed / shipped / delivered emails to customers who have an email on file')}
                  {toggle('send_reseller_notices', 'Reseller notices', 'Approval, rejection and suspension emails to resellers')}
                </div>
                <Button onClick={() => save.mutate()} disabled={save.isPending}>
                  {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save settings
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Send test email</CardTitle><CardDescription>Save settings first, then send a test.</CardDescription></CardHeader>
          <CardContent className="flex flex-col sm:flex-row gap-2">
            <Input type="email" placeholder="you@example.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <Button onClick={() => test.mutate()} disabled={!testTo || test.isPending}>
              {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send test
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Send message to a customer</CardTitle><CardDescription>One email to one customer or reseller.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Input type="email" placeholder="customer@example.com" value={msg.to} onChange={(e) => setMsg({ ...msg, to: e.target.value })} />
            <Input placeholder="Subject" value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} />
            <Textarea rows={6} placeholder="Message" value={msg.message} onChange={(e) => setMsg({ ...msg, message: e.target.value })} />
            <Button onClick={() => sendMsg.mutate()} disabled={!msg.to || !msg.subject || !msg.message || sendMsg.isPending}>
              {sendMsg.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send email
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Recent emails</CardTitle></CardHeader>
          <CardContent>
            {!logs?.length ? <p className="text-sm text-muted-foreground">No emails sent yet.</p> : (
              <div className="divide-y text-sm">
                {logs.map((l: any) => (
                  <div key={l.id} className="py-2 flex flex-wrap items-center gap-2 justify-between">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{l.subject}</p>
                      <p className="text-xs text-muted-foreground">{l.to_email} · {l.category} · {new Date(l.created_at).toLocaleString()}</p>
                      {l.error && <p className="text-xs text-destructive">{l.error}</p>}
                    </div>
                    <Badge variant={l.status === 'sent' ? 'default' : 'destructive'}>{l.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
};

export default EmailSettings;
