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

interface Res { balances: { wallet: number; pending: number; prepaid: number; withdrawn: number; withdrawal_pending: number; credit_limit: number; credit_used: number; credit_due_at: string | null }; rows: LedgerRow[] }
const FILTERS = [['all', 'All'], ['orders', 'Order profit'], ['withdrawals', 'Withdrawal'], ['prepaid', 'Prepaid'], ['returns', 'Return deduction'], ['adjustments', 'Manual adjustment'], ['credit', 'Credit'], ['plan', 'Plan']] as const;
const REASONS = ['Wrong courier charge refund', 'Bonus', 'Compensation', 'Profit correction'];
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
    onSuccess: () => { setF({ ...f, amount: '', order: '', other: '' }); qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); qc.invalidateQueries({ queryKey: ['admin-resellers'] }); toast({ title: 'Balance adjusted' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  const b = data?.balances;
  const [limit, setLimit] = useState<string | null>(null);
  const credit = useMutation({
    mutationFn: () => rr('admin_reseller_set_credit', { _id: id, _limit: Number(limit) || 0, _notify: true }),
    onSuccess: () => { setLimit(null); qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); toast({ title: 'Credit limit saved' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  const csv = () => downloadText('reseller-ledger.csv', ['Date,Type,Balance,Amount,Balance after,Order,Note,By', ...(data?.rows ?? []).map((r) =>
    [r.created_at, LEDGER_LABEL[r.type] ?? r.type, BUCKET_LABEL[r.bucket] ?? r.bucket, r.amount, r.balance_after, r.order_number ?? '', r.note ?? '', r.actor_name ?? ''].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n'));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Withdrawable</p><p className="mt-1 text-2xl font-bold">{b ? taka(b.wallet) : '…'}</p><p className="text-xs text-muted-foreground">Profit from delivered orders</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Pending</p><p className="mt-1 text-2xl font-bold">{b ? taka(b.pending) : '…'}</p><p className="text-xs text-muted-foreground">Withdrawable once delivered</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Prepaid top-up</p><p className="mt-1 text-2xl font-bold">{b ? taka(b.prepaid) : '…'}</p><p className="text-xs text-muted-foreground">Delivery charge advance</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Pending withdrawals</p><p className="mt-1 text-2xl font-bold text-orange-700">{b ? taka(b.withdrawal_pending) : '…'}</p><Link to="/admin/resellers/withdrawals" className="text-xs text-primary hover:underline">View in queue →</Link></div>
      </div>
      <section aria-label="Credit" className="flex flex-wrap items-end gap-4 rounded-xl border bg-card p-4">
        <div className="min-w-[220px] flex-1">
          <p className="text-sm font-semibold">Credit line</p>
          <p className="text-sm text-muted-foreground">{b ? (b.credit_limit > 0 ? `${taka(b.credit_used)} used of ${taka(b.credit_limit)}${b.credit_due_at && b.credit_used > 0 ? ` · due ${bdDate(b.credit_due_at)}` : ''}` : 'No credit. Give a limit so orders can go through when prepaid is short; it is repaid from the reseller’s next profit or top up.') : '…'}</p>
        </div>
        <div className="space-y-1"><Label htmlFor="cr-lim">Credit limit (৳)</Label><Input id="cr-lim" inputMode="numeric" className="w-36" value={limit ?? String(b?.credit_limit ?? 0)} onChange={(e) => setLimit(e.target.value.replace(/[^\d]/g, ''))} /></div>
        <Button variant="outline" disabled={limit === null || credit.isPending} onClick={() => credit.mutate()}>Save limit</Button>
      </section>

      <div className="flex flex-wrap items-start gap-4">
        <section className="min-w-0 flex-[2_1_560px] overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-1.5 border-b p-3 text-sm">
            {FILTERS.map(([k, l]) => <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)} className={`rounded-full px-3 py-1.5 ${type === k ? 'bg-foreground text-background' : 'bg-muted'}`}>{l}</button>)}
            <div className="ml-auto flex items-center gap-1.5">
              <Input type="date" aria-label="From" className="h-9 w-[140px]" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span className="text-muted-foreground">–</span>
              <Input type="date" aria-label="To" className="h-9 w-[140px]" value={to} onChange={(e) => setTo(e.target.value)} />
              <Button size="sm" variant="outline" onClick={csv} aria-label="CSV Download"><Download className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-muted/40 text-left text-muted-foreground"><tr><th scope="col" className="px-4 py-2 font-semibold">Date</th><th scope="col" className="px-4 py-2 font-semibold">Details</th><th scope="col" className="px-4 py-2 font-semibold">Type</th><th scope="col" className="px-4 py-2 font-semibold">Amount</th><th scope="col" className="px-4 py-2 font-semibold">Balance</th></tr></thead>
              <tbody>
                {isLoading && <tr><td colSpan={5} className="p-4"><Skeleton className="h-24 w-full" /></td></tr>}
                {!isLoading && !data?.rows.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No transactions in this period</td></tr>}
                {data?.rows.map((r) => (
                  <tr key={r.id} className="border-t align-top">
                    <td className="px-4 py-2.5 text-muted-foreground">{bdDate(r.created_at, true)}</td>
                    <td className="px-4 py-2.5"><strong>{LEDGER_LABEL[r.type] ?? r.type}{r.order_number ? `: ${r.order_number}` : ''}</strong>
                      {(r.note || r.actor_name) && <div className="text-xs text-muted-foreground">{r.note}{r.note && r.actor_name ? ' · ' : ''}{r.actor_name ? `by ${r.actor_name}` : ''}</div>}</td>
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
          <h2 id="adj-title" className="font-semibold">Adjust balance</h2>
          <p className="text-sm text-muted-foreground">Wrong charge refund, bonus or compensation. Every adjustment stays in the ledger and log and cannot be deleted.</p>
          <div className="grid grid-cols-2 gap-1.5">
            <Button type="button" variant="outline" aria-pressed={f.direction === 'add'} onClick={() => setF({ ...f, direction: 'add' })} className={f.direction === 'add' ? 'border-2 border-emerald-700 bg-emerald-50 text-emerald-800' : ''}>+ Add</Button>
            <Button type="button" variant="outline" aria-pressed={f.direction === 'subtract'} onClick={() => setF({ ...f, direction: 'subtract' })} className={f.direction === 'subtract' ? 'border-2 border-red-700 bg-red-50 text-red-800' : ''}>− Deduct</Button>
          </div>
          <div className="space-y-1.5"><Label>Which balance</Label>
            <Select value={f.bucket} onValueChange={(v) => setF({ ...f, bucket: v })}><SelectTrigger aria-label="Which balance"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="wallet">Withdrawable (wallet)</SelectItem><SelectItem value="prepaid">Prepaid top-up</SelectItem></SelectContent></Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="adj-amt">Amount (৳)</Label><Input id="adj-amt" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, '') })} /></div>
          <div className="space-y-1.5"><Label>Reason (reseller will see it)</Label>
            <Select value={f.reason} onValueChange={(v) => setF({ ...f, reason: v })}><SelectTrigger aria-label="Reason"><SelectValue /></SelectTrigger><SelectContent>{REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}<SelectItem value="other">Other reason…</SelectItem></SelectContent></Select>
            {f.reason === 'other' && <Input aria-label="Other reason" placeholder="Write the reason" value={f.other} onChange={(e) => setF({ ...f, other: e.target.value })} />}
          </div>
          <div className="space-y-1.5"><Label htmlFor="adj-order">Related order (optional)</Label><Input id="adj-order" placeholder="e.g. RS-482913" value={f.order} onChange={(e) => setF({ ...f, order: e.target.value })} /></div>
          {amount > 0 && <div className={`rounded-lg p-2.5 text-sm ${after < 0 ? 'bg-red-50 text-red-800' : 'bg-muted/60'}`}>{after < 0 ? 'Cannot deduct more than the balance' : <>New balance will be <strong>{taka(after)}</strong></>}</div>}
          <Button disabled={adjust.isPending || amount <= 0 || after < 0 || reason.length < 3} onClick={() => adjust.mutate()}>{adjust.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Adjust</Button>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.notify} onCheckedChange={(v) => setF({ ...f, notify: v === true })} />Notify the reseller by SMS / WhatsApp</label>
          <p className="text-xs text-muted-foreground">Only admins and staff with accounting access can adjust balances.</p>
        </section>
      </div>
    </div>
  );
}
