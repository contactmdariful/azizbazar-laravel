import CopyOrderId from '@/components/CopyOrderId';
import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Globe, AlertTriangle, Ban, Bike, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Clock, Hand, Loader2, MessageSquarePlus, PackageCheck, Phone, Search, Truck, Undo2, Warehouse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import ResellerDateFilter, { type DateFilterValue } from './ResellerDateFilter';
import { IconTile, PageHead, TONES, type Tone } from './rui';
import { rr, shortDate, tk, type Go } from '@/lib/resellerSelf';

/** Same lifecycle buckets as the admin orders page (backend ResellerSelfRpc::ORDER_BUCKETS). */
export const ORDER_BUCKETS: { id: string; label: string; icon: any; tone: Tone }[] = [
  { id: 'all', label: 'All', icon: ClipboardList, tone: 'slate' },
  { id: 'pending_confirmation', label: 'Pending', icon: Clock, tone: 'orange' },
  { id: 'on_hold', label: 'On hold', icon: Hand, tone: 'rose' },
  { id: 'ready_to_ship', label: 'Ready to book', icon: PackageCheck, tone: 'blue' },
  { id: 'pickup_pending', label: 'Awaiting pickup', icon: Warehouse, tone: 'sky' },
  { id: 'in_transit', label: 'In transit', icon: Truck, tone: 'violet' },
  { id: 'delivery_pending', label: 'Delivery pending', icon: AlertTriangle, tone: 'amber' },
  { id: 'delivered', label: 'Delivered', icon: CheckCircle2, tone: 'green' },
  { id: 'return_in_transit', label: 'Returning', icon: Undo2, tone: 'pink' },
  { id: 'returned', label: 'Returned', icon: Undo2, tone: 'red' },
  { id: 'cancelled', label: 'Cancelled', icon: Ban, tone: 'gray' },
];

interface Note { id: string; mine: boolean; for_rider: boolean; text: string; created_at: string }
export interface ROrder {
  id: string; order_number: string; created_at: string; status: string;
  customer_name: string; customer_phone: string; customer_address: string; zone: string | null;
  history: { delivered: number; returned: number; orders: number };
  items: { name: string; qty: number; size: string | null; color: string | null; image: string | null }[];
  money: { customer_pays: number; items: number; delivery: number; cost: number; packaging: number; profit: number; profit_state: string | null; held: number; customer_paid?: number; courier_collects?: number; profit_on_delivery?: number };
  source?: { type: string | null; site: string | null; number: string | null; external_id: string | null };
  next: { bucket: string; text: string; tone: Tone };
  courier: { name: string | null; consignment_id: string | null; tracking_code: string | null; status: string | null; updated_at: string | null; rider_note: string | null };
  return_reason: string | null; notes: Note[]; can_rider_note: boolean;
}
interface Res { counts: Record<string, number>; rows: ROrder[]; total: number; page: number; page_size: number }

const cap = (v: string) => v ? v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, ' ') : v;
const bucketLabel = (o: ROrder) => (o.next.bucket === 'all' ? cap(o.status) : ORDER_BUCKETS.find((b) => b.id === o.next.bucket)?.label ?? cap(o.status));
const phone = (p: string) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? `0${d.slice(-10)}` : p; };
const ZONE: Record<string, string> = { inside_dhaka: 'Inside Dhaka', outside_dhaka: 'Outside Dhaka', sub_dhaka: 'Dhaka suburbs' };
const isoDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
function rangeOf(f: DateFilterValue): { from?: string; to?: string } {
  const now = new Date();
  if (f.range === 'today') return { from: isoDay(now) };
  if (f.range === '7d') return { from: isoDay(new Date(now.getTime() - 6 * 864e5)) };
  if (f.range === '30d') return { from: isoDay(new Date(now.getTime() - 29 * 864e5)) };
  if (f.range === 'custom') return { from: f.from || undefined, to: f.to || undefined };
  return {};
}

const profitText = (o: ROrder) => {
  const s = o.money.profit_state;
  if (o.status === 'cancelled') return { text: '—', note: 'Order cancelled', cls: 'text-slate-500' };
  if (s === 'none') return { text: tk(o.money.profit), note: 'You collect this money yourself', cls: 'text-emerald-700' };
  if (o.status === 'returned' || s === 'void') return { text: tk(o.money.profit), note: 'Reversed — order returned', cls: 'text-red-700 line-through' };
  if (s === 'credited') return { text: tk(o.money.profit), note: 'Added to withdrawable', cls: 'text-emerald-700' };
  return { text: tk(o.money.profit), note: 'Pending until delivered', cls: 'text-emerald-700' };
};

const HistoryChip = ({ h }: { h: ROrder['history'] }) => {
  if (h.orders <= 0) return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">New customer</span>;
  const risky = h.returned > 0 && h.returned >= h.delivered;
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${risky ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>{h.delivered} delivered · {h.returned} returned</span>;
};

const Product = ({ o }: { o: ROrder }) => {
  const first = o.items[0];
  return <div className="flex min-w-0 items-start gap-2.5">
    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-100">{first?.image && <img src={first.image} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
    <div className="min-w-0 text-[13px]">{o.items.map((i, k) => <p key={k} className="truncate"><strong>{i.name}</strong>{(i.size || i.color) && <span className="text-slate-500"> · {[i.size, i.color].filter(Boolean).join(' / ')}</span>} <span className="text-slate-500">× {i.qty}</span></p>)}</div>
  </div>;
};

const SOURCE: Record<string, string> = { api: 'Website', shopify: 'Shopify', csv: 'File import', landing: 'Landing page', panel: 'Panel' };
/** Where the order came from — website orders show the site and the site's own order number. */
export const SourceChip = ({ o }: { o: ROrder }) => {
  const t = o.source?.type;
  if (!t || t === 'panel') return null;
  const web = t === 'api' || t === 'shopify' || t === 'csv';
  return <span className={`inline-flex max-w-full items-start gap-1 rounded-xl px-2 py-0.5 text-[11px] font-bold leading-snug ${web ? 'bg-violet-100 text-violet-800' : 'bg-pink-100 text-pink-800'}`} title={o.source?.external_id ?? undefined}>
    <Globe className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /><span className="break-all">{SOURCE[t] ?? t}{o.source?.site ? ` · ${o.source.site}` : ''}{o.source?.number ? ` #${o.source.number}` : ''}</span>
  </span>;
};

const Money = ({ o }: { o: ROrder }) => {
  const p = profitText(o);
  return <dl className="space-y-0.5 text-[13px]">
    <div className="flex justify-between gap-3"><dt className="text-slate-500">Customer pays</dt><dd className="font-extrabold">{tk(o.money.customer_pays)}</dd></div>
    <div className="flex justify-between gap-3"><dt className="text-slate-500">Items</dt><dd>{tk(o.money.items)}</dd></div>
    <div className="flex justify-between gap-3"><dt className="text-slate-500">Delivery</dt><dd>{tk(o.money.delivery)}</dd></div>
    <div className="flex justify-between gap-3"><dt className="text-slate-500">Your cost</dt><dd>−{tk(o.money.cost)}</dd></div>
    {o.money.packaging > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-500">Packaging</dt><dd>−{tk(o.money.packaging)}</dd></div>}
    {(o.money.customer_paid ?? 0) > 0 && <>
      <div className="flex justify-between gap-3"><dt className="text-slate-500">Customer paid you</dt><dd>{tk(o.money.customer_paid ?? 0)}</dd></div>
      <div className="flex justify-between gap-3"><dt className="text-slate-500">Courier collects</dt><dd className="font-bold">{tk(o.money.courier_collects ?? 0)}</dd></div>
    </>}
    <div className="mt-1 flex justify-between gap-3 border-t border-dashed pt-1"><dt className="font-bold">Your profit</dt><dd className={`font-extrabold ${p.cls}`}>{p.text}</dd></div>
    <p className="text-right text-[11px] text-slate-500">{p.note}</p>
    {(o.money.customer_paid ?? 0) > 0 && o.status !== 'cancelled' && <p className="text-right text-[11px] text-slate-500">{tk(o.money.profit_on_delivery ?? 0)} paid to you on delivery — the rest is the advance you already have</p>}
  </dl>;
};

const Status = ({ o }: { o: ROrder }) => {
  const b = ORDER_BUCKETS.find((x) => x.id === o.next.bucket);
  const t = TONES[o.next.tone] ?? TONES.slate;
  return <div className="space-y-1.5 text-[13px]">
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${t.chip}`}>{b && o.next.bucket !== 'all' && <b.icon className="h-3.5 w-3.5" aria-hidden="true" />}{bucketLabel(o)}</span>
    <p className="font-semibold">{o.next.text}</p>
    {o.courier.name && <p className="text-slate-600">{o.courier.name}{o.courier.consignment_id && <> · CID <span className="font-mono">{o.courier.consignment_id}</span></>}</p>}
    {o.courier.tracking_code && <p className="text-slate-600">Tracking <span className="font-mono">{o.courier.tracking_code}</span></p>}
    {o.courier.status && <p className="text-slate-600">Courier: {o.courier.status}</p>}
    {o.courier.rider_note && <p className="flex gap-1.5 rounded-lg bg-amber-50 p-2 text-amber-900"><Bike className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span><strong>Rider:</strong> {o.courier.rider_note}</span></p>}
    {o.return_reason && <p className="text-red-700">Return reason: {o.return_reason}</p>}
    {o.courier.updated_at && <p className="text-[11px] text-slate-500">Updated {shortDate(o.courier.updated_at, true)}</p>}
  </div>;
};

const Notes = ({ o, onAdd }: { o: ROrder; onAdd: () => void }) => (
  <div className="space-y-1.5 text-[13px]">
    {o.notes.length === 0 && <p className="text-slate-400">No notes yet</p>}
    {o.notes.map((n) => <div key={n.id} className={`rounded-xl px-2.5 py-1.5 ${n.mine ? 'bg-orange-50' : 'bg-blue-50'}`}>
      <p className={`text-[11px] font-bold ${n.mine ? 'text-orange-800' : 'text-blue-800'}`}>{n.mine ? (n.for_rider ? 'You → rider' : 'You') : 'Aziz Bazar'} · {shortDate(n.created_at, true)}</p>
      <p className="whitespace-pre-wrap break-words">{n.text}</p>
    </div>)}
    <button type="button" onClick={onAdd} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1 font-bold text-orange-700 hover:underline"><MessageSquarePlus className="h-4 w-4" aria-hidden="true" />Add note</button>
  </div>
);

/** Reseller Orders: the same lifecycle view as the admin orders page, scoped to this reseller, with two-way notes. */
const ResellerOrders = ({ go }: { go?: Go }) => {
  const qc = useQueryClient();
  const [bucket, setBucket] = useState('all');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [dates, setDates] = useState<DateFilterValue>({ range: 'all', from: '', to: '' });
  const [notesF, setNotesF] = useState('any');
  const [sourceF, setSourceF] = useState('any');
  const [page, setPage] = useState(1);
  const [noteFor, setNoteFor] = useState<ROrder | null>(null);
  const [target, setTarget] = useState<'team' | 'rider'>('team');
  const [text, setText] = useState('');

  useEffect(() => { const t = window.setTimeout(() => setQ(search.trim()), 300); return () => window.clearTimeout(t); }, [search]);
  useEffect(() => { setPage(1); }, [bucket, q, dates, notesF, sourceF]);

  const r = rangeOf(dates);
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['reseller-orders-v2', bucket, q, r.from, r.to, notesF, sourceF, page], refetchInterval: 60000, placeholderData: keepPreviousData,
    queryFn: () => rr<Res>('reseller_orders', { _status: bucket, _search: q, _from: r.from, _to: r.to, _notes: notesF === 'any' ? '' : notesF, _source: sourceF === 'any' ? '' : sourceF, _page: page }),
  });
  const add = useMutation({
    mutationFn: () => rr<{ sent_to_courier: boolean }>('reseller_order_note_add', { _order_id: noteFor?.id, _note: text.trim(), _for: target }),
    onSuccess: (d) => { toast.success(d.sent_to_courier ? 'Note added — it goes to the rider with the parcel.' : 'Note sent to the Aziz Bazar team.'); setNoteFor(null); setText(''); qc.invalidateQueries({ queryKey: ['reseller-orders-v2'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const openNote = (o: ROrder) => { setNoteFor(o); setTarget('team'); setText(''); };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const rows = data?.rows ?? [];

  return (
    <div className="space-y-5">
      <PageHead icon={ClipboardList} tone="blue" title="Orders" sub="Every order you placed, where it is now, and notes with the Aziz Bazar team." actions={go && <Button className="hidden h-11 rounded-xl md:inline-flex bg-orange-500 font-bold text-[#0B1120] hover:bg-orange-400" onClick={() => go('new-order')}>+ New order</Button>} />

      <div role="group" aria-label="Order status" className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-6 md:overflow-visible md:px-0 xl:grid-cols-11">
        {ORDER_BUCKETS.map((b) => {
          const on = bucket === b.id;
          return <button key={b.id} type="button" aria-pressed={on} onClick={() => setBucket(b.id)} className={`flex min-w-[118px] shrink-0 flex-col gap-2 rounded-2xl border p-3 text-left transition md:min-w-0 ${on ? `border-transparent bg-white ring-2 ${TONES[b.tone].ring} shadow-sm` : 'border-[#E8EAF0] bg-white hover:bg-slate-50'}`}>
            <IconTile icon={b.icon} tone={b.tone} size="sm" />
            <span><span className="block text-xl font-extrabold tabular-nums">{data ? (data.counts[b.id] ?? 0).toLocaleString('en-IN') : '…'}</span><span className="block text-xs font-semibold text-slate-600">{b.label}</span></span>
          </button>;
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" /><Input aria-label="Search orders" className="h-10 rounded-xl bg-white pl-9" placeholder="Search order, your website order #, customer, phone or tracking" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <ResellerDateFilter value={dates} onChange={setDates} />
        <Select value={notesF} onValueChange={setNotesF}><SelectTrigger aria-label="Notes filter" className="w-[190px] bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="any">All notes</SelectItem><SelectItem value="team">Notes from Aziz Bazar</SelectItem><SelectItem value="mine">Orders with my notes</SelectItem></SelectContent></Select>
        <Select value={sourceF} onValueChange={setSourceF}><SelectTrigger aria-label="Order source" className="w-[170px] bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="any">All sources</SelectItem><SelectItem value="website">From my website</SelectItem><SelectItem value="panel">Placed in this panel</SelectItem><SelectItem value="landing">Landing pages</SelectItem></SelectContent></Select>
        {isFetching && !isLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-label="Updating" />}
      </div>

      {isLoading && <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-36 rounded-3xl" />)}</div>}

      {!isLoading && rows.length === 0 && <div className="rounded-3xl border border-dashed border-[#D9DDE7] bg-white py-14 text-center"><p className="font-semibold">No orders here.</p><p className="text-sm text-slate-500">Try another status or clear the search.</p></div>}

      {rows.length > 0 && <>
        <div className="hidden overflow-hidden rounded-3xl border border-[#E8EAF0] bg-white lg:block">
          <table className="w-full table-fixed text-left">
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500">
              <tr><th scope="col" className="w-[11%] px-4 py-3">Order</th><th scope="col" className="w-[17%] px-3 py-3">Product</th><th scope="col" className="w-[17%] px-3 py-3">Customer</th><th scope="col" className="w-[15%] px-3 py-3">Money &amp; profit</th><th scope="col" className="w-[20%] px-3 py-3">Status &amp; next step</th><th scope="col" className="w-[20%] px-3 py-3">Notes</th></tr>
            </thead>
            <tbody>
              {rows.map((o) => <tr key={o.id} className="border-t border-[#EEF0F5] align-top">
                <td className="px-4 py-4 text-[13px]"><p className="whitespace-nowrap font-extrabold">{o.order_number} <CopyOrderId value={o.order_number} /></p><p className="text-slate-500">{shortDate(o.created_at, true)}</p><div className="mt-1"><SourceChip o={o} /></div></td>
                <td className="px-3 py-4"><Product o={o} /></td>
                <td className="px-3 py-4 text-[13px]">
                  <p className="font-bold">{o.customer_name}</p>
                  <a href={`tel:${phone(o.customer_phone)}`} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"><Phone className="h-3.5 w-3.5" aria-hidden="true" />{phone(o.customer_phone)}</a>
                  <div className="mt-1 flex flex-wrap gap-1">{o.zone && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800">{ZONE[o.zone] ?? o.zone}</span>}<HistoryChip h={o.history} /></div>
                  <p className="mt-1 line-clamp-2 text-slate-500">{o.customer_address}</p>
                </td>
                <td className="px-3 py-4"><Money o={o} /></td>
                <td className="px-3 py-4"><Status o={o} /></td>
                <td className="px-3 py-4"><Notes o={o} onAdd={() => openNote(o)} /></td>
              </tr>)}
            </tbody>
          </table>
        </div>

        <ul className="space-y-3 lg:hidden">
          {rows.map((o) => <li key={o.id} className="space-y-3 rounded-3xl border border-[#E8EAF0] bg-white p-4">
            <div className="flex items-start justify-between gap-2"><div><p className="font-extrabold">{o.order_number} <CopyOrderId value={o.order_number} /></p><p className="text-xs text-slate-500">{shortDate(o.created_at, true)}</p><div className="mt-1"><SourceChip o={o} /></div></div><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${(TONES[o.next.tone] ?? TONES.slate).chip}`}>{bucketLabel(o)}</span></div>
            <Product o={o} />
            <div className="rounded-2xl bg-slate-50 p-3 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold">{o.customer_name}</p><a href={`tel:${phone(o.customer_phone)}`} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-2.5 font-bold text-blue-700"><Phone className="h-3.5 w-3.5" aria-hidden="true" />Call</a></div>
              <p className="text-slate-600">{phone(o.customer_phone)}</p>
              <div className="mt-1 flex flex-wrap gap-1">{o.zone && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800">{ZONE[o.zone] ?? o.zone}</span>}<HistoryChip h={o.history} /></div>
              <p className="mt-1 text-slate-500">{o.customer_address}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2"><Money o={o} /><Status o={o} /></div>
            <div className="border-t pt-2"><Notes o={o} onAdd={() => openNote(o)} /></div>
          </li>)}
        </ul>

        {pages > 1 && <nav aria-label="Pages" className="flex items-center justify-center gap-3">
          <Button variant="outline" className="rounded-xl bg-white" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
          <span className="text-sm font-semibold text-slate-600">Page {page} of {pages}</span>
          <Button variant="outline" className="rounded-xl bg-white" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
        </nav>}
      </>}

      <Dialog open={!!noteFor} onOpenChange={(v) => !v && setNoteFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add a note · {noteFor?.order_number}</DialogTitle><DialogDescription>Aziz Bazar staff see it on the order and reply here.</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div role="radiogroup" aria-label="Who is this note for" className="grid grid-cols-2 gap-2">
              {([['team', 'For Aziz Bazar team'], ['rider', 'For the delivery rider']] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={target === k} onClick={() => setTarget(k)} className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${target === k ? 'border-orange-500 bg-orange-50 text-orange-800' : 'border-[#E8EAF0] bg-white text-slate-700'}`}>{l}</button>)}
            </div>
            <p className="text-xs text-slate-500">{target === 'rider' ? (noteFor?.can_rider_note ? 'Not booked yet — this note goes to the courier with the parcel.' : 'Already booked — the Aziz Bazar team will pass it to the rider.') : 'For changes, questions or problems with this order. The team will reply on the order.'}</p>
            <div><Label htmlFor="rn-text">Note</Label><Textarea id="rn-text" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="mt-1.5" placeholder={target === 'rider' ? 'e.g. Call before coming, customer is at the office until 5 pm' : 'e.g. Customer wants size L instead of M'} /></div>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setNoteFor(null)}>Cancel</Button><Button className="bg-orange-500 font-bold text-[#0B1120] hover:bg-orange-400" disabled={!text.trim() || add.isPending} onClick={() => add.mutate()}>{add.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send note</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ResellerOrders;
