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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
    enabled: false, from_name: '', from_email: '', reply_to: '',
    smtp_host: '', smtp_port: '', smtp_username: '', smtp_password: '', smtp_encryption: 'tls',
    send_password_reset: true, send_order_updates: true, send_reseller_notices: true,
  });
  useEffect(() => {
    if (s) setForm((f) => ({
      ...f, enabled: s.enabled, from_name: s.from_name || '', from_email: s.from_email || '', reply_to: s.reply_to || '',
      smtp_host: s.smtp_host || '', smtp_port: s.smtp_port ? String(s.smtp_port) : '', smtp_username: s.smtp_username || '',
      smtp_encryption: s.smtp_encryption || 'tls', smtp_password: '',
      send_password_reset: s.send_password_reset, send_order_updates: s.send_order_updates, send_reseller_notices: s.send_reseller_notices,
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
          <h1 className="text-2xl font-bold flex items-center gap-2"><Mail className="h-6 w-6" /> ইমেইল (SMTP)</h1>
          <p className="text-muted-foreground text-sm">পাসওয়ার্ড রিসেট, অর্ডার আপডেট, রিসেলার নোটিশ এবং মেসেজ পাঠান আপনার নিজের SMTP দিয়ে — cPanel-এর মেইল সার্ভার বা যেকোনো বাইরের মেইল হোস্টিং।</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              SMTP সংযোগ
              {s?.smtp_host && s?.enabled ? <Badge>Active</Badge> : <Badge variant="secondary">Not active</Badge>}
            </CardTitle>
            <CardDescription>আপনার cPanel হোস্টিং-এর মেইল অ্যাকাউন্ট (উদাহরণ: mail.azizbazar.com) অথবা যেকোনো বাইরের SMTP সার্ভিসের হোস্ট/ইউজারনেম/পাসওয়ার্ড/পোর্ট এখানে দিন।</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (
              <>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div><p className="font-medium">ইমেইল পাঠানো চালু করুন</p><p className="text-xs text-muted-foreground">বন্ধ থাকলে কোনো ইমেইলই পাঠানো হবে না।</p></div>
                  <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2 sm:col-span-2">
                    <Label className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> SMTP হোস্ট</Label>
                    <Input value={form.smtp_host} onChange={(e) => setForm({ ...form, smtp_host: e.target.value })} placeholder="mail.azizbazar.com" />
                  </div>
                  <div className="space-y-2">
                    <Label>পোর্ট</Label>
                    <Input value={form.smtp_port} onChange={(e) => setForm({ ...form, smtp_port: e.target.value })} placeholder="587" inputMode="numeric" />
                  </div>
                  <div className="space-y-2">
                    <Label>এনক্রিপশন</Label>
                    <Select value={form.smtp_encryption} onValueChange={(v) => setForm({ ...form, smtp_encryption: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="tls">TLS / STARTTLS (৫৮৭)</SelectItem>
                        <SelectItem value="ssl">SSL (৪৬৫)</SelectItem>
                        <SelectItem value="none">None</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>ইউজারনেম</Label>
                    <Input value={form.smtp_username} onChange={(e) => setForm({ ...form, smtp_username: e.target.value })} placeholder="noreply@azizbazar.com" />
                  </div>
                  <div className="space-y-2">
                    <Label>পাসওয়ার্ড</Label>
                    <Input type="password" autoComplete="off" placeholder={s?.has_password ? 'সংরক্ষিত আছে — পরিবর্তন করতে নতুন পাসওয়ার্ড দিন' : 'মেইল অ্যাকাউন্টের পাসওয়ার্ড'}
                      value={form.smtp_password} onChange={(e) => setForm({ ...form, smtp_password: e.target.value })} />
                    <p className="text-xs text-muted-foreground">পাসওয়ার্ডটি সার্ভারে সংরক্ষিত থাকে এবং আর দেখানো হয় না।</p>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>প্রেরকের নাম</Label><Input value={form.from_name} onChange={(e) => setForm({ ...form, from_name: e.target.value })} placeholder="Aziz Bazar" /></div>
                  <div className="space-y-2"><Label>প্রেরকের ইমেইল</Label><Input type="email" value={form.from_email} onChange={(e) => setForm({ ...form, from_email: e.target.value })} placeholder="noreply@azizbazar.com" /></div>
                  <div className="space-y-2 sm:col-span-2"><Label>রিপ্লাই-টু ইমেইল (ঐচ্ছিক)</Label><Input type="email" value={form.reply_to} onChange={(e) => setForm({ ...form, reply_to: e.target.value })} placeholder="support@azizbazar.com" /></div>
                </div>
                <div className="space-y-2">
                  <Label>কোন ইমেইলগুলো পাঠানো হবে</Label>
                  {toggle('send_password_reset', 'পাসওয়ার্ড রিসেট', 'অ্যাডমিন ও রিসেলারদের জন্য ভুলে যাওয়া পাসওয়ার্ড ইমেইল')}
                  {toggle('send_order_updates', 'অর্ডার আপডেট', 'কনফার্মড / শিপড / ডেলিভারড ইমেইল, যাদের ইমেইল আছে তাদের')}
                  {toggle('send_reseller_notices', 'রিসেলার নোটিশ', 'অনুমোদন, বাতিল ও স্থগিত হওয়ার ইমেইল রিসেলারদের')}
                </div>
                <Button onClick={() => save.mutate()} disabled={save.isPending}>
                  {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}সংরক্ষণ করুন
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>টেস্ট ইমেইল পাঠান</CardTitle><CardDescription>প্রথমে সেটিংস সংরক্ষণ করুন, তারপর টেস্ট পাঠান।</CardDescription></CardHeader>
          <CardContent className="flex flex-col sm:flex-row gap-2">
            <Input type="email" placeholder="you@example.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <Button onClick={() => test.mutate()} disabled={!testTo || test.isPending}>
              {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}টেস্ট পাঠান
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>কাস্টমারকে মেসেজ পাঠান</CardTitle><CardDescription>একজন কাস্টমার বা রিসেলারকে একটি ইমেইল।</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Input type="email" placeholder="customer@example.com" value={msg.to} onChange={(e) => setMsg({ ...msg, to: e.target.value })} />
            <Input placeholder="বিষয়" value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} />
            <Textarea rows={6} placeholder="মেসেজ" value={msg.message} onChange={(e) => setMsg({ ...msg, message: e.target.value })} />
            <Button onClick={() => sendMsg.mutate()} disabled={!msg.to || !msg.subject || !msg.message || sendMsg.isPending}>
              {sendMsg.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}পাঠান
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>সাম্প্রতিক ইমেইল</CardTitle></CardHeader>
          <CardContent>
            {!logs?.length ? <p className="text-sm text-muted-foreground">এখনও কোনো ইমেইল পাঠানো হয়নি।</p> : (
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
