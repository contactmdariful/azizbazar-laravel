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

const AUDIENCE_LABEL: Record<string, string> = { all: 'সবাই', customer: 'কাস্টমার', reseller: 'রিসেলার', staff: 'স্টাফ' };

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
      toast.success(`পাঠানো হয়েছে — ${data.sent}/${data.total} জনকে, ${data.failed} ব্যর্থ`);
      setF({ title: '', body: '', url: '', audience: 'all' });
      qc.invalidateQueries({ queryKey: ['push-broadcast-history'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const valid = f.title.trim().length > 0 && f.title.length <= 150 && f.body.trim().length > 0 && f.body.length <= 500;

  return (
    <AdminLayout>
      <AdminPageHeader title="Push Notifications" description="সাইট ভিজিটর, রিসেলার ও স্টাফদের কাছে ব্রাউজার পুশ নোটিফিকেশন পাঠান।" />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader><CardTitle className="text-base">নতুন ব্রডকাস্ট পাঠান</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>টাইটেল *</Label>
              <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={150} placeholder="যেমন: নতুন অফার!" />
            </div>
            <div>
              <Label>মেসেজ *</Label>
              <Textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={500} rows={3} placeholder="যেমন: আজই ৩০% ছাড়ে কিনুন, সীমিত সময়ের জন্য!" />
            </div>
            <div>
              <Label>লিংক (ঐচ্ছিক)</Label>
              <Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="/shop অথবা /product/slug" />
            </div>
            <div>
              <Label>টার্গেট</Label>
              <Select value={f.audience} onValueChange={(v) => setF({ ...f, audience: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">সবাই (কাস্টমার + রিসেলার + স্টাফ)</SelectItem>
                  <SelectItem value="customer">শুধু কাস্টমার</SelectItem>
                  <SelectItem value="reseller">শুধু রিসেলার</SelectItem>
                  <SelectItem value="staff">শুধু স্টাফ</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button className="w-full" disabled={!valid || send.isPending} onClick={() => send.mutate()}>
              {send.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              পাঠান
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">হিস্টরি</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
            {!isLoading && !history?.length && <p className="text-sm text-muted-foreground">এখনো কোনো ব্রডকাস্ট পাঠানো হয়নি।</p>}
            {history?.map((b) => (
              <div key={b.id} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{b.title}</p>
                  <Badge variant="secondary">{AUDIENCE_LABEL[b.audience] || b.audience}</Badge>
                </div>
                <p className="mt-1 text-muted-foreground">{b.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(b.created_at).toLocaleString()} · পাঠানো হয়েছে {b.sent_count}
                  {b.failed_count > 0 && `, ব্যর্থ ${b.failed_count}`}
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
