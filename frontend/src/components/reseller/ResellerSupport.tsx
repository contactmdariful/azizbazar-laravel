import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, LifeBuoy, Loader2, Plus } from 'lucide-react';
import { ago, bdDate, bn, rr, TICKET_CATEGORY } from '@/lib/resellerAdmin';

interface Mine { id: string; number: number; subject: string; category: string; status: string; needs_reply: boolean; last_message_at: string }
interface Detail { id: string; number: number; subject: string; category: string; status: string; messages: { id: string; author_type: string; author_name: string | null; body: string; created_at: string }[] }
const STATUS: Record<string, string> = { open: 'খোলা — আমরা দেখছি', waiting: 'উত্তর দেওয়া হয়েছে', resolved: 'সমাধান হয়েছে' };

/** Reseller dashboard → Support: report a problem to Aziz Bazar and follow the replies. */
export default function ResellerSupport() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [view, setView] = useState<'list' | 'new' | string>('list');
  const [f, setF] = useState({ subject: '', category: 'payment', order: '', body: '' });
  const [reply, setReply] = useState('');
  const { data: list = [], isLoading } = useQuery({ queryKey: ['my-tickets'], queryFn: () => rr<Mine[]>('reseller_tickets_mine'), refetchInterval: 60_000 });
  const openId = view !== 'list' && view !== 'new' ? view : null;
  const { data: t } = useQuery({ queryKey: ['my-ticket', openId], queryFn: () => rr<Detail>('reseller_ticket_get', { _id: openId }), enabled: !!openId, refetchInterval: 30_000 });
  const create = useMutation({
    mutationFn: () => rr<{ id: string; number: number }>('reseller_ticket_create', { _subject: f.subject, _category: f.category, _order_number: f.order.trim(), _body: f.body }),
    onSuccess: (r) => { setF({ subject: '', category: 'payment', order: '', body: '' }); qc.invalidateQueries({ queryKey: ['my-tickets'] }); setView(r.id); toast({ title: `টিকিট #T-${bn(r.number)} খোলা হয়েছে`, description: 'আমরা যত দ্রুত সম্ভব উত্তর দেব।' }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const send = useMutation({
    mutationFn: () => rr<Detail>('reseller_ticket_reply', { _id: openId, _body: reply }),
    onSuccess: (d) => { setReply(''); qc.setQueryData(['my-ticket', openId], d); qc.invalidateQueries({ queryKey: ['my-tickets'] }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });

  if (view === 'new') {
    return (
      <Card className="max-w-2xl">
        <CardHeader><Button variant="ghost" size="sm" className="w-fit" onClick={() => setView('list')}><ArrowLeft className="mr-1 h-4 w-4" />ফিরে যান</Button><CardTitle>সমস্যা জানান</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5"><Label>বিষয়</Label>
            <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}><SelectTrigger aria-label="বিষয়"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(TICKET_CATEGORY).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="tk-subject">এক লাইনে সমস্যাটা</Label><Input id="tk-subject" maxLength={200} placeholder="যেমন: উইথড্রর টাকা আসেনি" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="tk-order">অর্ডার নম্বর (থাকলে)</Label><Input id="tk-order" placeholder="যেমন RS-20261227-1234" value={f.order} onChange={(e) => setF({ ...f, order: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="tk-body">বিস্তারিত</Label><Textarea id="tk-body" rows={5} maxLength={4000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
          <Button disabled={!f.subject.trim() || !f.body.trim() || create.isPending} onClick={() => create.mutate()}>{create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}পাঠান</Button>
        </CardContent>
      </Card>
    );
  }

  if (openId) {
    return (
      <Card className="max-w-3xl">
        <CardHeader>
          <Button variant="ghost" size="sm" className="w-fit" onClick={() => setView('list')}><ArrowLeft className="mr-1 h-4 w-4" />সব টিকিট</Button>
          {t && <><p className="text-xs text-muted-foreground">#T-{bn(t.number)} · {TICKET_CATEGORY[t.category] ?? t.category} · {STATUS[t.status] ?? t.status}</p><CardTitle>{t.subject}</CardTitle></>}
        </CardHeader>
        <CardContent className="space-y-3">
          {t?.messages.map((m) => (
            <div key={m.id} className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm ${m.author_type === 'reseller' ? 'ml-auto bg-primary/10' : 'border bg-card'}`}>
              <p className="whitespace-pre-wrap">{m.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">{m.author_type === 'reseller' ? 'আপনি' : 'Aziz Bazar সাপোর্ট'} · {bdDate(m.created_at, true)}</p>
            </div>
          ))}
          <div className="space-y-2 border-t pt-3">
            <Label htmlFor="tk-reply">{t?.status === 'resolved' ? 'আবার কিছু জানাতে চান? লিখলে টিকিট আবার খুলবে' : 'উত্তর লিখুন'}</Label>
            <Textarea id="tk-reply" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} />
            <Button disabled={!reply.trim() || send.isPending} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}পাঠান</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div><CardTitle className="flex items-center gap-2"><LifeBuoy className="h-5 w-5 text-primary" />সাপোর্ট</CardTitle><p className="mt-1 text-sm text-muted-foreground">পেমেন্ট, অর্ডার, কুরিয়ার বা অ্যাকাউন্টের যেকোনো সমস্যা আমাদের জানান।</p></div>
        <Button onClick={() => setView('new')}><Plus className="mr-1 h-4 w-4" />সমস্যা জানান</Button>
      </CardHeader>
      <CardContent>
        {isLoading && <p className="text-sm text-muted-foreground">লোড হচ্ছে…</p>}
        {!isLoading && !list.length && <p className="py-8 text-center text-sm text-muted-foreground">এখনো কোনো টিকিট নেই।</p>}
        <div className="divide-y">
          {list.map((x) => (
            <button key={x.id} type="button" onClick={() => setView(x.id)} className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left hover:bg-muted/40">
              <span><span className="block font-medium">{x.subject}</span><span className="text-xs text-muted-foreground">#T-{bn(x.number)} · {TICKET_CATEGORY[x.category] ?? x.category} · {ago(x.last_message_at)}</span></span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs ${x.status === 'resolved' ? 'bg-emerald-50 text-emerald-700' : x.status === 'waiting' ? 'bg-blue-50 text-blue-800' : 'bg-amber-50 text-amber-800'}`}>{STATUS[x.status] ?? x.status}</span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
