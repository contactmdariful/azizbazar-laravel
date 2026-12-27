import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { Download, Loader2 } from 'lucide-react';
import { ago, bdDate, bn, downloadText, METHOD_NAME, rr, taka, withdrawalsCsv } from '@/lib/resellerAdmin';
import WithdrawalPanel from '@/components/admin/resellers/WithdrawalPanel';
import type { WithdrawalRow } from '@/components/admin/resellers/types';

export const METHOD_LABEL: Record<string, string> = { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', other: 'Bank' };

interface Res {
  summary: { pending: number; pending_amount: number; oldest_pending_at: string | null; paid_today: number; paid_today_amount: number; paid_month_amount: number; rejected_month: number };
  rows: WithdrawalRow[];
}
const STATUS = [['pending', 'অপেক্ষায়'], ['paid', 'পরিশোধিত'], ['rejected', 'বাতিল'], ['all', 'সব']] as const;

/** Admin → Resellers → Withdrawal requests: the queue, paying (one or many) and rejecting. */
const AdminWithdrawals = () => {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState('pending');
  const [method, setMethod] = useState('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRef, setBulkRef] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['reseller-withdrawals', status, method], queryFn: () => rr<Res>('admin_reseller_withdrawals', { _status: status, _method: method === 'all' ? '' : method }), refetchInterval: 30_000 });
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const openId = params.get('open');
  const current = rows.find((r) => r.id === openId) ?? null;
  useEffect(() => { setSelected(new Set()); }, [status, method]);
  const chosen = rows.filter((r) => selected.has(r.id) && r.status === 'pending');
  const chosenSum = chosen.reduce((s, r) => s + r.amount, 0);
  const bulkPay = useMutation({
    mutationFn: () => rr<{ paid: number }>('admin_withdrawals_pay', { _ids: chosen.map((r) => r.id), _transaction_ref: bulkRef.trim() }),
    onSuccess: (r) => { setBulkOpen(false); setBulkRef(''); setSelected(new Set()); qc.invalidateQueries({ queryKey: ['reseller-withdrawals'] }); qc.invalidateQueries({ queryKey: ['admin-resellers'] }); qc.invalidateQueries({ queryKey: ['pending-resellers-count'] }); toast({ title: `${bn(r.paid)}টা পরিশোধিত — রিসেলারদের জানানো হয়েছে` }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const s = data?.summary;
  const show = (id: string | null) => { const p = new URLSearchParams(params); if (id) p.set('open', id); else p.delete('open'); setParams(p, { replace: true }); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-muted-foreground">টাকা পাঠিয়ে ট্রানজেকশন নম্বর দিন, রিসেলার সাথে সাথে জানবে।</p>
        <Button variant="outline" disabled={!rows.length} onClick={() => downloadText('withdrawals.csv', withdrawalsCsv(chosen.length ? chosen : rows))}><Download className="mr-2 h-4 w-4" />CSV ডাউনলোড{chosen.length ? ' (বাছাইগুলো)' : ''}</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-orange-200 bg-card p-4"><p className="text-sm text-muted-foreground">অপেক্ষায়</p><p className="mt-1 text-2xl font-bold text-orange-700">{s ? `${bn(s.pending)} · ${taka(s.pending_amount)}` : '…'}</p>{s?.oldest_pending_at && <p className="text-xs text-muted-foreground">সবচেয়ে পুরনো {ago(s.oldest_pending_at)}</p>}</div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">আজ পরিশোধিত</p><p className="mt-1 text-2xl font-bold">{s ? `${bn(s.paid_today)} · ${taka(s.paid_today_amount)}` : '…'}</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">এই মাসে পরিশোধিত</p><p className="mt-1 text-2xl font-bold">{s ? taka(s.paid_month_amount) : '…'}</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">বাতিল (এই মাস)</p><p className="mt-1 text-2xl font-bold">{s ? bn(s.rejected_month) : '…'}</p></div>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <section className="min-w-0 flex-[2_1_620px] overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center gap-1.5 border-b p-3 text-sm">
            {STATUS.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)} className={`rounded-full px-3 py-1.5 ${status === k ? 'bg-foreground text-background' : 'bg-muted'}`}>{l}{k === 'pending' && s ? ` ${bn(s.pending)}` : ''}</button>)}
            <Select value={method} onValueChange={setMethod}><SelectTrigger className="ml-auto h-9 w-[150px]" aria-label="মাধ্যম"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">মাধ্যম: সব</SelectItem><SelectItem value="bkash">bKash</SelectItem><SelectItem value="nagad">Nagad</SelectItem><SelectItem value="rocket">Rocket</SelectItem><SelectItem value="other">Bank</SelectItem></SelectContent></Select>
          </div>
          {chosen.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-orange-200 bg-orange-50/60 px-3 py-2 text-sm">
              <strong>{bn(chosen.length)}টা বাছাই · {taka(chosenSum)}</strong>
              <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800" onClick={() => setBulkOpen(true)}>পরিশোধিত চিহ্নিত করুন</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>বাদ দিন</Button>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-sm">
              <thead className="bg-muted/40 text-left text-muted-foreground"><tr>
                <th scope="col" className="w-10 px-3 py-2.5">{status === 'pending' && <Checkbox checked={rows.length > 0 && rows.every((r) => selected.has(r.id))} onCheckedChange={(v) => setSelected(v ? new Set(rows.map((r) => r.id)) : new Set())} aria-label="সব বাছাই" />}</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">রিসেলার</th><th scope="col" className="px-3 py-2.5 font-semibold">পরিমাণ</th><th scope="col" className="px-3 py-2.5 font-semibold">কোথায় পাঠাবেন</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">{status === 'pending' ? 'ওয়ালেটে বাকি' : 'ফলাফল'}</th><th scope="col" className="px-3 py-2.5 font-semibold">কবে</th><th scope="col" className="px-3 py-2.5 font-semibold">কাজ</th>
              </tr></thead>
              <tbody>
                {isLoading && <tr><td colSpan={7} className="p-4"><Skeleton className="h-24 w-full" /></td></tr>}
                {!isLoading && !rows.length && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">{status === 'pending' ? 'কোনো উইথড্র অপেক্ষায় নেই' : 'কিছু নেই'}</td></tr>}
                {rows.map((w) => (
                  <tr key={w.id} className={`border-t align-top ${current?.id === w.id ? 'bg-orange-50/50' : ''}`}>
                    <td className="px-3 py-3">{w.status === 'pending' && <Checkbox checked={selected.has(w.id)} onCheckedChange={() => setSelected((x) => { const n = new Set(x); if (n.has(w.id)) n.delete(w.id); else n.add(w.id); return n; })} aria-label={`${w.business_name} বাছাই`} />}</td>
                    <td className="px-3 py-3"><Link to={`/admin/resellers/${w.reseller_id}`} className="font-semibold hover:underline">{w.business_name}</Link>
                      <div className={`text-xs ${w.risk ? 'text-red-700' : 'text-muted-foreground'}`}>{w.risk ? `রিটার্ন ${bn(w.return_rate ?? 0)}% · খেয়াল করুন` : w.delivered_rate !== null ? `ডেলিভারি হার ${bn(w.delivered_rate)}%` : w.full_name}</div></td>
                    <td className="px-3 py-3 font-semibold">{taka(w.amount)}</td>
                    <td className="px-3 py-3">{METHOD_NAME[w.method] ?? w.method}<div className="text-xs text-muted-foreground">{w.account_number}{w.account_name ? ` · ${w.account_name}` : ''}</div>
                      <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] ${w.account_verified && !w.account_new ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{!w.account_verified ? 'যাচাই হয়নি' : w.account_new ? 'নতুন/বদলানো অ্যাকাউন্ট' : '✓ যাচাই করা অ্যাকাউন্ট'}</span></td>
                    <td className="px-3 py-3">{w.status === 'pending' ? taka(w.wallet_left) : w.status === 'paid' ? <span className="text-emerald-700">পরিশোধিত{w.transaction_ref ? ` · ${w.transaction_ref}` : ''}</span> : <span className="text-muted-foreground">বাতিল · {w.admin_note}</span>}</td>
                    <td className="px-3 py-3 text-muted-foreground">{w.status === 'pending' ? ago(w.created_at) : bdDate(w.processed_at)}</td>
                    <td className="px-3 py-3"><Button size="sm" variant="outline" onClick={() => show(w.id)}>খুলুন</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <div className="min-w-0 flex-[1_1_300px]">
          {current ? <WithdrawalPanel w={current} onClose={() => show(null)} /> : <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">একটা রিকোয়েস্ট “খুলুন” চাপলে এখানে টাকা পাঠানোর তথ্য আর পরিশোধিত / বাতিল বাটন আসবে।</div>}
        </div>
      </div>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{bn(chosen.length)}টা উইথড্র পরিশোধিত</DialogTitle><DialogDescription>মোট {taka(chosenSum)}। সবাইকে টাকা পাঠানোর পরেই চাপুন — রিসেলাররা সাথে সাথে মেসেজ পাবে।</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><label htmlFor="bulk-ref" className="text-sm font-medium">বাল্ক পেমেন্টের রেফারেন্স (ঐচ্ছিক)</label><Input id="bulk-ref" value={bulkRef} onChange={(e) => setBulkRef(e.target.value)} placeholder="যেমন bKash বাল্ক ব্যাচ নম্বর" /></div>
          <DialogFooter><Button className="bg-emerald-700 hover:bg-emerald-800" disabled={bulkPay.isPending} onClick={() => bulkPay.mutate()}>{bulkPay.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}হ্যাঁ, পরিশোধিত</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminWithdrawals;
