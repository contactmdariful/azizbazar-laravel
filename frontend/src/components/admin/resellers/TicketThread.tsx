import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';
import { ago, bdDate, bn, METHOD_NAME, rr, taka, TICKET_CATEGORY, TICKET_STATUS } from '@/lib/resellerAdmin';
import type { TicketDetail } from './types';

const CANNED = [
  'দেখছি, আজকের মধ্যে সমাধান করে জানাচ্ছি।',
  'আপনার উইথড্র পাঠানো হয়েছে, TrxID দেখে নিন।',
  'অর্ডার নম্বরটা দিন, আমরা কুরিয়ারের সাথে কথা বলছি।',
  'সমস্যাটা ঠিক হয়েছে। আর কিছু লাগলে জানাবেন।',
];

/** One ticket for staff: the conversation, reply or internal note, priority, owner, resolve; reseller facts on the side. */
export default function TicketThread({ id, compact }: { id: string; compact?: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const { data: t, isLoading } = useQuery({ queryKey: ['reseller-ticket', id], queryFn: () => rr<TicketDetail>('admin_ticket_get', { _id: id }), refetchInterval: 30_000 });
  const [mode, setMode] = useState<'reply' | 'note'>('reply');
  const [body, setBody] = useState('');
  const [notify, setNotify] = useState(true);
  const refresh = (d: TicketDetail) => { qc.setQueryData(['reseller-ticket', id], d); qc.invalidateQueries({ queryKey: ['reseller-tickets'] }); qc.invalidateQueries({ queryKey: ['reseller-profile'] }); };
  const send = useMutation({
    mutationFn: () => rr<TicketDetail>('admin_ticket_reply', { _id: id, _body: body, _internal: mode === 'note', _notify: notify }),
    onSuccess: (d) => { setBody(''); refresh(d); toast({ title: mode === 'note' ? 'নোট রাখা হয়েছে' : 'উত্তর পাঠানো হয়েছে' }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const update = useMutation({
    mutationFn: (args: Record<string, unknown>) => rr<TicketDetail>('admin_ticket_update', { _id: id, ...args }),
    onSuccess: (d) => refresh(d),
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  if (isLoading || !t) return <Skeleton className="h-96 w-full" />;
  const mine = t.assigned_to && user?.id && t.assigned_to === user.id;

  return (
    <div className="flex min-h-[560px] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">#T-{bn(t.number)} · {TICKET_CATEGORY[t.category] ?? t.category} · খুলেছে {bdDate(t.created_at, true)}{t.order_number ? ` · অর্ডার ${t.order_number}` : ''}</p>
          <h2 className="text-lg font-semibold">{t.subject}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ _assigned_to: mine ? null : user?.id ?? null })}>{mine ? 'দায়িত্ব: আমি ✓' : t.assigned_to ? 'দায়িত্ব নিন (অন্য কেউ আছে)' : 'দায়িত্ব নিন'}</Button>
          <Select value={t.priority} onValueChange={(v) => update.mutate({ _priority: v })}>
            <SelectTrigger className="h-9 w-[150px]" aria-label="অগ্রাধিকার"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="normal">অগ্রাধিকার: সাধারণ</SelectItem><SelectItem value="urgent">অগ্রাধিকার: জরুরি</SelectItem></SelectContent>
          </Select>
          {t.status !== 'resolved'
            ? <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={update.isPending} onClick={() => update.mutate({ _status: 'resolved' })}>সমাধান হয়েছে</Button>
            : <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ _status: 'open' })}>আবার খুলুন</Button>}
        </div>
      </div>
      <div className="flex flex-1 flex-wrap">
        <div className="flex min-w-0 flex-[2_1_380px] flex-col gap-3 bg-muted/20 p-4">
          <p className="text-xs text-muted-foreground">স্ট্যাটাস: {TICKET_STATUS[t.status] ?? t.status}</p>
          {t.messages.map((m) => (
            <div key={m.id} className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm ${m.is_internal ? 'self-end border border-dashed border-yellow-400 bg-yellow-50' : m.author_type === 'admin' ? 'self-end bg-orange-100' : 'self-start border bg-card'}`}>
              {m.is_internal && <p className="mb-1 text-xs font-semibold text-yellow-800">ভেতরের নোট — রিসেলার দেখবে না</p>}
              <p className="whitespace-pre-wrap">{m.body}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">{m.author_name ?? (m.author_type === 'admin' ? 'Admin' : t.reseller?.business_name ?? 'রিসেলার')} · {bdDate(m.created_at, true)}</p>
            </div>
          ))}
          <div className="mt-auto rounded-xl border bg-card p-2.5">
            <div className="mb-2 flex flex-wrap gap-1.5 text-sm">
              <button type="button" aria-pressed={mode === 'reply'} onClick={() => setMode('reply')} className={`rounded-md px-2.5 py-1 ${mode === 'reply' ? 'bg-foreground text-background' : 'bg-muted'}`}>উত্তর</button>
              <button type="button" aria-pressed={mode === 'note'} onClick={() => setMode('note')} className={`rounded-md px-2.5 py-1 ${mode === 'note' ? 'bg-foreground text-background' : 'bg-muted'}`}>ভেতরের নোট</button>
              <Select value="" onValueChange={(v) => setBody((b) => (b ? `${b}\n${v}` : v))}>
                <SelectTrigger className="h-8 w-[150px]" aria-label="তৈরি উত্তর"><SelectValue placeholder="তৈরি উত্তর" /></SelectTrigger>
                <SelectContent>{CANNED.map((c) => <SelectItem key={c} value={c}>{c.slice(0, 40)}…</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Textarea aria-label={mode === 'note' ? 'ভেতরের নোট' : 'উত্তর'} rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={mode === 'note' ? 'শুধু অ্যাডমিনরা দেখবে…' : 'রিসেলারকে উত্তর লিখুন…'} className="resize-none border-0 p-1 shadow-none focus-visible:ring-0" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              {mode === 'reply' ? <label className="flex items-center gap-2 text-xs"><Checkbox checked={notify} onCheckedChange={(v) => setNotify(v === true)} />SMS / WhatsApp-এও জানান</label> : <span />}
              <Button size="sm" disabled={!body.trim() || send.isPending} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{mode === 'note' ? 'নোট রাখুন' : 'পাঠান'}</Button>
            </div>
          </div>
        </div>
        {!compact && t.reseller && (
          <aside className="flex min-w-0 flex-[1_1_220px] flex-col gap-3 border-l p-4 text-sm">
            <div><p className="font-semibold">{t.reseller.business_name}</p><p className="text-muted-foreground">{t.reseller.full_name} · {t.reseller.phone}</p><Link to={`/admin/resellers/${t.reseller.id}`} className="text-primary hover:underline">প্রোফাইল খুলুন →</Link></div>
            <div className="grid gap-1.5 rounded-lg bg-muted/50 p-2.5">
              <div className="flex justify-between"><span className="text-muted-foreground">ওয়ালেট</span><strong>{taka(t.reseller.wallet_balance)}</strong></div>
              {t.pending_withdrawal && <div className="flex justify-between"><span className="text-muted-foreground">উইথড্র অপেক্ষায়</span><strong>{taka(t.pending_withdrawal.amount)}</strong></div>}
            </div>
            <div className="flex flex-col gap-1.5"><span className="font-semibold">দ্রুত সমাধান</span>
              {t.pending_withdrawal && <Link to={`/admin/resellers/withdrawals?open=${t.pending_withdrawal.id}`} className="rounded-lg border px-2.5 py-2 hover:bg-muted">উইথড্রটা খুলুন ({METHOD_NAME[t.pending_withdrawal.method] ?? t.pending_withdrawal.method}, {ago(t.pending_withdrawal.created_at)})</Link>}
              <Link to={`/admin/resellers/${t.reseller.id}?tab=wallet`} className="rounded-lg border px-2.5 py-2 hover:bg-muted">ব্যালেন্স সমন্বয়</Link>
              <Link to={`/admin/resellers/${t.reseller.id}?tab=orders`} className="rounded-lg border px-2.5 py-2 hover:bg-muted">তার অর্ডার দেখুন</Link>
            </div>
            {!!t.past_tickets?.length && <div><span className="font-semibold">আগের টিকিট</span>{t.past_tickets.map((p) => <p key={p.id} className="text-muted-foreground">#T-{bn(p.number)} {p.subject} · {TICKET_STATUS[p.status] ?? p.status}</p>)}</div>}
          </aside>
        )}
      </div>
    </div>
  );
}
