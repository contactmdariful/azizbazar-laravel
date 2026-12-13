import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Plus, Save, Trash2, Mail, Phone, ExternalLink } from 'lucide-react';
import { useFooterSettings, useUpdateFooterSettings } from '@/hooks/useFooterSettings';
import { ContactPageConfig, useContactPageConfig, useSaveContactPageConfig, safeMapUrl } from '@/hooks/useContactPage';

const ContactPageTab = () => {
  const { data: cfg, isLoading } = useContactPageConfig();
  const save = useSaveContactPageConfig();
  const { data: footer } = useFooterSettings();
  const updateFooter = useUpdateFooterSettings();
  const [form, setForm] = useState<ContactPageConfig | null>(null);
  const [info, setInfo] = useState({ contact_phone: '', whatsapp_number: '', contact_email: '', contact_address: '' });

  useEffect(() => { if (cfg) setForm(cfg); }, [cfg]);
  useEffect(() => {
    if (footer) setInfo({ contact_phone: footer.contact_phone || '', whatsapp_number: footer.whatsapp_number || '', contact_email: footer.contact_email || '', contact_address: footer.contact_address || '' });
  }, [footer]);

  if (isLoading || !form) return <Skeleton className="h-96 w-full" />;
  const set = (p: Partial<ContactPageConfig>) => setForm({ ...form, ...p });

  const handleSave = async () => {
    if (form.map_embed_url && !safeMapUrl(form.map_embed_url)) { toast.error('Map link must be a Google Maps embed link'); return; }
    try {
      await Promise.all([save.mutateAsync({ ...form, hours: form.hours.filter((h) => h.day.trim()) }), updateFooter.mutateAsync(info)]);
      toast.success('Contact page saved');
    } catch { toast.error('Failed to save'); }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div><CardTitle>Contact Page</CardTitle><CardDescription>Everything shown on the public Contact Us page</CardDescription></div>
          <Button variant="outline" size="sm" asChild><a href="/contact-us" target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4 mr-1" />View page</a></Button>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Phone</Label><Input value={info.contact_phone} onChange={(e) => setInfo({ ...info, contact_phone: e.target.value })} /></div>
            <div className="space-y-2"><Label>WhatsApp number</Label><Input value={info.whatsapp_number} placeholder="01XXXXXXXXX" onChange={(e) => setInfo({ ...info, whatsapp_number: e.target.value })} /></div>
            <div className="space-y-2"><Label>Email</Label><Input type="email" value={info.contact_email} onChange={(e) => setInfo({ ...info, contact_email: e.target.value })} /></div>
            <div className="space-y-2"><Label>Address</Label><Input value={info.contact_address} onChange={(e) => setInfo({ ...info, contact_address: e.target.value })} /></div>
          </div>
          <p className="text-xs text-muted-foreground -mt-3">These contact details are also used in the footer.</p>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2"><Label>Page title</Label><Input value={form.hero_title} onChange={(e) => set({ hero_title: e.target.value })} /></div>
            <div className="space-y-2"><Label>Subtitle</Label><Input value={form.hero_subtitle} onChange={(e) => set({ hero_subtitle: e.target.value })} /></div>
            <div className="space-y-2"><Label>Form title</Label><Input value={form.form_title} onChange={(e) => set({ form_title: e.target.value })} /></div>
            <div className="space-y-2"><Label>Message after sending</Label><Input value={form.success_message} onChange={(e) => set({ success_message: e.target.value })} /></div>
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm"><Switch checked={form.show_form} onCheckedChange={(v) => set({ show_form: v })} />Show message form</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={form.show_hours} onCheckedChange={(v) => set({ show_hours: v })} />Show business hours</label>
          </div>

          <div className="space-y-2">
            <Label>Business hours</Label>
            {form.hours.map((h, i) => (
              <div key={i} className="flex gap-2">
                <Input placeholder="Day(s)" value={h.day} onChange={(e) => set({ hours: form.hours.map((x, j) => j === i ? { ...x, day: e.target.value } : x) })} />
                <Input placeholder="Time" value={h.time} onChange={(e) => set({ hours: form.hours.map((x, j) => j === i ? { ...x, time: e.target.value } : x) })} />
                <Button variant="ghost" size="icon" onClick={() => set({ hours: form.hours.filter((_, j) => j !== i) })}><Trash2 className="w-4 h-4" /></Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => set({ hours: [...form.hours, { day: '', time: '' }] })}><Plus className="w-4 h-4 mr-1" />Add row</Button>
          </div>

          <div className="space-y-2">
            <Label>Google Map (optional)</Label>
            <Textarea rows={2} placeholder="Google Maps → Share → Embed a map → paste the code or link" value={form.map_embed_url} onChange={(e) => set({ map_embed_url: e.target.value })} />
          </div>

          <Button onClick={handleSave} disabled={save.isPending || updateFooter.isPending}><Save className="w-4 h-4 mr-2" />Save contact page</Button>
        </CardContent>
      </Card>
      <ContactMessages />
    </div>
  );
};

const ContactMessages = () => {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: ['contact-messages'],
    queryFn: async () => {
      const { data, error } = await supabase.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      return data;
    },
  });
  const mutate = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'read' | 'unread' | 'delete' }) => {
      const q = supabase.from('contact_messages');
      const { error } = action === 'delete' ? await q.delete().eq('id', id) : await q.update({ is_read: action === 'read' }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contact-messages'] }),
    onError: () => toast.error('Action failed'),
  });
  const unread = data.filter((m) => !m.is_read).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">Messages {unread > 0 && <Badge variant="destructive">{unread} new</Badge>}</CardTitle>
        <CardDescription>Messages sent from the Contact Us form, newest first</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? <Skeleton className="h-32" /> : data.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : data.map((m) => (
          <div key={m.id} className={`rounded-lg border p-4 space-y-2 ${m.is_read ? 'border-border' : 'border-primary/40 bg-primary/5'}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-foreground">{m.name} {!m.is_read && <Badge className="ml-1">New</Badge>}</p>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground mt-1">
                  {m.phone && <a href={`tel:${m.phone}`} className="flex items-center gap-1 hover:text-foreground"><Phone className="w-3 h-3" />{m.phone}</a>}
                  {m.email && <a href={`mailto:${m.email}`} className="flex items-center gap-1 hover:text-foreground"><Mail className="w-3 h-3" />{m.email}</a>}
                  <span>{new Date(m.created_at).toLocaleString()}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => mutate.mutate({ id: m.id, action: m.is_read ? 'unread' : 'read' })}>{m.is_read ? 'Mark unread' : 'Mark read'}</Button>
                <Button size="sm" variant="ghost" onClick={() => confirm('Delete this message?') && mutate.mutate({ id: m.id, action: 'delete' })}><Trash2 className="w-4 h-4" /></Button>
              </div>
            </div>
            {m.subject && <p className="text-sm font-medium text-foreground">{m.subject}</p>}
            <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">{m.message}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

export default ContactPageTab;
