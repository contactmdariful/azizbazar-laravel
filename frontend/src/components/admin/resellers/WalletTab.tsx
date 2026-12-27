import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Download, Loader2 } from 'lucide-react';
import { BUCKET_LABEL, bdDate, downloadText, LEDGER_LABEL, rr, signedTaka, taka } from '@/lib/resellerAdmin';
import type { LedgerRow } from './types';

interface Res { balances: { wallet: number; pending: number; prepaid: number; withdrawn: number; withdrawal_pending: number }; rows: LedgerRow[] }
const FILTERS = [['all', 'সব'], ['orders', 'অর্ডারের লাভ'], ['withdrawals', 'উইথড্র'], ['prepaid', 'প্রিপেইড'], ['returns', 'রিটার্ন কাটা'], ['adjustments', 'হাতে সমন্বয়']] as const;
const REASONS = ['ভুল কুরিয়ার চার্জ ফেরত', 'বোনাস', 'ক্ষতিপূরণ', 'ভুল লাভ সংশোধন'];
const TONE: Record<string, string> = { adjustment: 'bg-purple-50 text-purple-800', order_credit: 'bg-emerald-50 text-emerald-700', order_pending: 'bg-emerald-50 text-emerald-700',
  order_clawback: 'bg-red-50 text-red-700', order_void: 'bg-red-50 text-red-700', withdrawal_paid: 'bg-blue-50 text-blue-800', withdrawal_request: 'bg-blue-50 text-blue-800',
  withdrawal_rejected: 'bg-blue-50 text-blue-800', prepaid_topup: 'bg-orange-50 text-orange-800', prepaid_reserve: 'bg-orange-50 text-orange-800', prepaid_refund: 'bg-orange-50 text-orange-800' };

/** Every money movement of one reseller, and the admin's balance adjustment. */
export default function WalletTab({ id }: { id: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [type, setType] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['reseller-profile', id, 'ledger', type, from, to], queryFn: () => rr<Res>('admin_reseller_ledger', { _id: id, _type: type, _from: from, _to: to }) });
  const [f, setF] = useState({ direction: 'add', bucket: 'wallet', amount: '', reason: REASONS[0], other: '', order: '', notify: true });
  const reason = f.reason === 'other' ? f.other.trim() : f.reason;
  const amount = Number(f.amount) || 0;
  const current = f.bucket === 'prepaid' ? data?.balances.prepaid ?? 0 : data?.balances.wallet ?? 0;
  const after = current + (f.direction === 'add' ? amount : -amount);
  const adjust = useMutation({
    mutationFn: () => rr('admin_reseller_adjust', { _id: id, _direction: f.direction, _bucket: f.bucket, _amount: amount, _reason: reason, _order_number: f.order.trim(), _notify: f.notify }),
    onSuccess: () => { setF({ ...f, amount: '', order: '', other: '' }); qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); qc.invalidateQueries({ queryKey: ['admin-resellers'] }); toast({ title: 'ব্যালেন্স সমন্বয় হয়েছে' }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const b = data?.balances;
  const csv = () => downloadText('reseller-ledger.csv', ['Date,Type,Balance,Amount,Balance after,Order,Note,By', ...(data?.rows ?? []).map((r) =>
    [r.created_at, LEDGER_LABEL[r.type] ?? r.type, BUCKET_LABEL[r.bucket] ?? r.bucket, r.amount, r.balance_after, r.order_number ?? '', r.note ?? '', r.actor_name ?? ''].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n'));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">তোলা যায়</p><p className="mt-1 text-2xl font-bold">{b ? taka(b.wallet) : '…'}</p><p className="text-xs text-muted-foreground">ডেলিভার হওয়া অর্ডারের লাভ</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">পেন্ডিং</p><p className="mt-1 text-2xl font-bold">{b ? taka(b.pending) : '…'}</p><p className="text-xs text-muted-foreground">ডেলিভার হলে তোলা যাবে</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">প্রিপেইড জমা</p><p className="mt-1 text-2xl font-bold">{b ? taka(b.prepaid) : '…'}</p><p className="text-xs text-muted-foreground">ডেলিভারি চার্জ আগাম</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">উইথড্র অপেক্ষায়</p><p className="mt-1 text-2xl font-bold text-orange-700">{b ? taka(b.withdrawal_pending) : '…'}</p><Link to="/admin/resellers/withdrawals" className="text-xs text-primary hover:underline">কিউতে দেখুন →</Link></div>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <section className="min-w-0 flex-[2_1_560px] overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-1.5 border-b p-3 text-sm">
            {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={`rounded-full px-3 py-1.5 ${type === k ? 'bg-foreground text-background' : 'bg-muted'}`}>{l}</button>)}
            <div className="ml-auto flex items-center gap-1.5">
              <Input type="date" aria-label="থেকে" className="h-9 w-[140px]" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span className="text-muted-foreground">–</span>
              <Input type="date" aria-label="পর্যন্ত" className="h-9 w-[140px]" value={to} onChange={(e) => setTo(e.target.value)} />
              <Button size="sm" variant="outline" onClick={csv} aria-label="CSV ডাউনলোড"><Download className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-muted/40 text-left text-muted-foreground"><tr><th scope="col" className="px-4 py-2 font-semibold">তারিখ</th><th scope="col" className="px-4 py-2 font-semibold">বিবরণ</th><th scope="col" className="px-4 py-2 font-semibold">ধরন</th><th scope="col" className="px-4 py-2 font-semibold">পরিমাণ</th><th scope="col" className="px-4 py-2 font-semibold">ব্যালেন্স</th></tr></thead>
              <tbody>
                {isLoading && <tr><td colSpan={5} className="p-4"><Skeleton className="h-24 w-full" /></td></tr>}
                {!isLoading && !data?.rows.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">এই সময়ে কোনো লেনদেন নেই</td></tr>}
                {data?.rows.map((r) => (
                  <tr key={r.id} className="border-t align-top">
                    <td className="px-4 py-2.5 text-muted-foreground">{bdDate(r.created_at, true)}</td>
                    <td className="px-4 py-2.5"><strong>{LEDGER_LABEL[r.type] ?? r.type}{r.order_number ? `: ${r.order_number}` : ''}</strong>
                      {(r.note || r.actor_name) && <div className="text-xs text-muted-foreground">{r.note}{r.note && r.actor_name ? ' · ' : ''}{r.actor_name ? `করেছেন ${r.actor_name}` : ''}</div>}</td>
                    <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${TONE[r.type] ?? 'bg-muted'}`}>{BUCKET_LABEL[r.bucket] ?? r.bucket}</span></td>
                    <td className={`px-4 py-2.5 font-semibold ${r.bucket === 'withdrawn' ? '' : r.amount >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{signedTaka(r.amount)}</td>
                    <td className="px-4 py-2.5">{taka(r.balance_after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="adj-title" className="flex min-w-0 flex-[1_1_300px] flex-col gap-3 rounded-xl border border-orange-200 bg-card p-4 shadow-sm">
          <h2 id="adj-title" className="font-semibold">ব্যালেন্স সমন্বয়</h2>
          <p className="text-sm text-muted-foreground">ভুল চার্জ ফেরত, বোনাস বা ক্ষতিপূরণ। প্রতিটা সমন্বয় লেজারে আর লগে থাকে, মোছা যায় না।</p>
          <div className="grid grid-cols-2 gap-1.5">
            <Button type="button" variant="outline" aria-pressed={f.direction === 'add'} onClick={() => setF({ ...f, direction: 'add' })} className={f.direction === 'add' ? 'border-2 border-emerald-700 bg-emerald-50 text-emerald-800' : ''}>+ যোগ</Button>
            <Button type="button" variant="outline" aria-pressed={f.direction === 'subtract'} onClick={() => setF({ ...f, direction: 'subtract' })} className={f.direction === 'subtract' ? 'border-2 border-red-700 bg-red-50 text-red-800' : ''}>− কাটা</Button>
          </div>
          <div className="space-y-1.5"><Label>কোন ব্যালেন্সে</Label>
            <Select value={f.bucket} onValueChange={(v) => setF({ ...f, bucket: v })}><SelectTrigger aria-label="কোন ব্যালেন্সে"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="wallet">তোলা যায় (ওয়ালেট)</SelectItem><SelectItem value="prepaid">প্রিপেইড জমা</SelectItem></SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="adj-amt">পরিমাণ (৳)</Label><Input id="adj-amt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, '') })} /></div>
          <div className="space-y-1.5"><Label>কারণ (রিসেলার দেখবে)</Label>
            <Select value={f.reason} onValueChange={(v) => setF({ ...f, reason: v })}><SelectTrigger aria-label="কারণ"><SelectValue /></SelectTrigger><SelectContent>{REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}<SelectItem value="other">অন্য কারণ…</SelectItem></SelectContent></Select>
            {f.reason === 'other' && <Input aria-label="অন্য কারণ" placeholder="কারণ লিখুন" value={f.other} onChange={(e) => setF({ ...f, other: e.target.value })} />}
          </div>
          <div className="space-y-1.5"><Label htmlFor="adj-order">সাথে অর্ডার (ঐচ্ছিক)</Label><Input id="adj-order" placeholder="যেমন RS-1018" value={f.order} onChange={(e) => setF({ ...f, order: e.target.value })} /></div>
          {amount > 0 && <div className={`rounded-lg p-2.5 text-sm ${after < 0 ? 'bg-red-50 text-red-800' : 'bg-muted/60'}`}>{after < 0 ? 'ব্যালেন্সের চেয়ে বেশি কাটা যাবে না' : <>নতুন ব্যালেন্স হবে <strong>{taka(after)}</strong></>}</div>}
          <Button disabled={adjust.isPending || amount <= 0 || after < 0 || reason.length < 3} onClick={() => adjust.mutate()}>{adjust.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}সমন্বয় করুন</Button>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.notify} onCheckedChange={(v) => setF({ ...f, notify: v === true })} />রিসেলারকে SMS / WhatsApp-এ জানান</label>
          <p className="text-xs text-muted-foreground">শুধু অ্যাডমিন বা হিসাব দেখার অনুমতি আছে এমন স্টাফ সমন্বয় করতে পারবেন।</p>
        </section>
      </div>
    </div>
  );
}
