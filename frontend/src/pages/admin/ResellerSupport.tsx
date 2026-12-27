import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import AdminLayout from '@/components/admin/AdminLayout';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ago, bn, rr, TICKET_CATEGORY } from '@/lib/resellerAdmin';
import TicketThread from '@/components/admin/resellers/TicketThread';
import type { TicketListRow } from '@/components/admin/resellers/types';

interface Res { counts: { open: number; needs_reply: number }; avg_first_reply_minutes: number | null; tickets: TicketListRow[] }

/** Tickets from resellers ("Report a problem" on their dashboard), in one inbox. */
export default function ResellerSupport({ resellerId }: { resellerId?: string }) {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState(resellerId ? 'all' : 'open');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['reseller-tickets', status, category, search, resellerId ?? ''],
    queryFn: () => rr<Res>('admin_tickets_list', { _status: status, _category: category === 'all' ? '' : category, _search: search, _reseller_id: resellerId ?? '' }),
    refetchInterval: 30_000,
  });
  const list = data?.tickets ?? [];
  const current = params.get('ticket') && (list.some((t) => t.id === params.get('ticket')) || !isLoading) ? params.get('ticket')! : list[0]?.id;
  const open = (id: string) => { const p = new URLSearchParams(params); p.set('ticket', id); setParams(p, { replace: true }); };
  const avg = data?.avg_first_reply_minutes;

  const body = (
    <div className="space-y-4">
      {!resellerId && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="text-2xl font-bold">Support Inbox</h1><p className="text-sm text-muted-foreground">Resellers open tickets from “Report a problem” on their dashboard</p></div>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="rounded-lg bg-red-50 px-3 py-2 font-semibold text-red-700">Needs reply {bn(data?.counts.needs_reply ?? 0)}</span>
            {avg !== null && avg !== undefined && <span className="rounded-lg border bg-card px-3 py-2">Avg first reply {avg >= 60 ? `${bn(Math.floor(avg / 60))} h ${bn(avg % 60)} m` : `${bn(avg)} m`}</span>}
          </div>
        </div>
      )}
      <div className="flex min-h-[600px] flex-wrap overflow-hidden rounded-xl border bg-card">
        <section aria-label="Tickets" className="flex min-w-0 flex-[1_1_300px] flex-col border-r">
          <div className="space-y-2 border-b p-3">
            <Input aria-label="Search tickets" placeholder="Search tickets or resellers" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="flex flex-wrap gap-1.5 text-xs">
              {([['open', `Open ${bn(data?.counts.open ?? 0)}`], ['needs_reply', `Needs reply ${bn(data?.counts.needs_reply ?? 0)}`], ['resolved', 'Resolved'], ['all', 'All']] as const).map(([k, l]) => (
                <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)} className={`rounded-full px-2.5 py-1 ${status === k ? 'bg-foreground text-background' : 'bg-muted'}`}>{l}</button>
              ))}
              <Select value={category} onValueChange={setCategory}><SelectTrigger className="h-7 w-[120px] text-xs" aria-label="Topic"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Topic: all</SelectItem>{Object.entries(TICKET_CATEGORY).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {isLoading && <div className="p-3"><Skeleton className="h-40 w-full" /></div>}
            {!isLoading && !list.length && <p className="p-6 text-center text-sm text-muted-foreground">No tickets</p>}
            {list.map((t) => (
              <button key={t.id} type="button" onClick={() => open(t.id)} aria-current={current === t.id ? 'true' : undefined}
                className={`block w-full border-b px-3.5 py-3 text-left ${current === t.id ? 'border-l-[3px] border-l-primary bg-orange-50/60' : 'hover:bg-muted/40'}`}>
                <span className="flex justify-between text-xs text-muted-foreground"><span>#T-{bn(t.number)} · {TICKET_CATEGORY[t.category] ?? t.category}</span><span>{ago(t.last_message_at)}</span></span>
                <span className="mt-0.5 block text-sm font-semibold">{t.subject}</span>
                <span className="block text-xs text-muted-foreground">{t.business_name}{t.priority === 'urgent' ? <span className="text-red-700"> · Urgent</span> : ''}{t.status === 'resolved' ? <span className="text-emerald-700"> · Resolved</span> : t.needs_reply ? <span className="text-red-700"> · Needs reply</span> : ''}</span>
              </button>
            ))}
          </div>
        </section>
        <section aria-label="Ticket conversation" className="min-w-0 flex-[3_1_560px]">
          {current ? <TicketThread id={current} compact={!!resellerId} /> : <p className="p-8 text-center text-sm text-muted-foreground">Pick a ticket on the left</p>}
        </section>
      </div>
    </div>
  );
  return resellerId ? body : <AdminLayout>{body}</AdminLayout>;
}
