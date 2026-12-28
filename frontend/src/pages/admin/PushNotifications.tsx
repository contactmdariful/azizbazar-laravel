import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2, Send } from 'lucide-react';

type Broadcast = { id: string; title: string; body: string; url: string | null; audience: string; sent_count: number; failed_count: number; created_at: string };

const AUDIENCE_LABEL: Record<string, string> = { all: 'Everyone', customer: 'Customers', reseller: 'Resellers', staff: 'Staff' };

const PushNotifications = () => {
  const qc = useQueryClient();
  const [f, setF] = useState({ title: '', body: '', url: '', audience: 'all' });

  const { data: history, isLoading } = useQuery({
    queryKey: ['push-broadcast-history'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).functions.invoke('push-notifications', { body: { action: 'history' } });
      if (error) throw error;
      return (data?.broadcasts || []) as Broadcast[];
    },
  });

  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).functions.invoke('push-notifications', {
        body: { action: 'broadcast', title: f.title.trim(), body: f.body.trim(), url: f.url.trim() || undefined, audience: f.audience },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Failed to send');
      return data;
    },
    onSuccess: (data) => {
      toast.success(`Sent — to ${data.sent}/${data.total}, failed ${data.failed}`);
      setF({ title: '', body: '', url: '', audience: 'all' });
      qc.invalidateQueries({ queryKey: ['push-broadcast-history'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const valid = f.title.trim().length > 0 && f.title.length <= 150 && f.body.trim().length > 0 && f.body.length <= 500;

  return (
    <AdminLayout>
      <AdminPageHeader title="Push Notifications" description="Send browser push notifications to site visitors, resellers and staff." />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader><CardTitle className="text-base">Send a new broadcast</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Title *</Label>
              <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={150} placeholder="e.g. New offer!" />
            </div>
            <div>
              <Label>Message *</Label>
              <Textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={500} rows={3} placeholder="e.g. 30% off today, for a limited time!" />
            </div>
            <div>
              <Label>Link (optional)</Label>
              <Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="/shop or /product/slug" />
            </div>
            <div>
              <Label>Target</Label>
              <Select value={f.audience} onValueChange={(v) => setF({ ...f, audience: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Everyone (customers + resellers + staff)</SelectItem>
                  <SelectItem value="customer">Customers only</SelectItem>
                  <SelectItem value="reseller">Resellers only</SelectItem>
                  <SelectItem value="staff">Staff only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button className="w-full" disabled={!valid || send.isPending} onClick={() => send.mutate()}>
              {send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Send
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">History</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
            {!isLoading && !history?.length && <p className="text-sm text-muted-foreground">No broadcasts sent yet.</p>}
            {history?.map((b) => (
              <div key={b.id} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{b.title}</p>
                  <Badge variant="secondary">{AUDIENCE_LABEL[b.audience] || b.audience}</Badge>
                </div>
                <p className="mt-1 text-muted-foreground">{b.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(b.created_at).toLocaleString()} · sent {b.sent_count}
                  {b.failed_count > 0 && `, failed ${b.failed_count}`}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
};

export default PushNotifications;
