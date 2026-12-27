import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Copy, Loader2, X } from 'lucide-react';
import { ago, METHOD_NAME, rr, taka } from '@/lib/resellerAdmin';
import type { WithdrawalRow } from './types';

const REJECT = ['অ্যাকাউন্টের নাম মেলেনি', 'নম্বর ভুল', 'ব্যালেন্স যথেষ্ট নেই', 'রিটার্ন হিসাব বাকি'];

/** One pending withdrawal: where to send the money, then "paid" with the TrxID, or reject with a reason. */
export default function WithdrawalPanel({ w, onClose }: { w: WithdrawalRow; onClose?: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [trx, setTrx] = useState('');
  const [reason, setReason] = useState(REJECT[0]);
  const [other, setOther] = useState('');
  useEffect(() => { setTrx(''); setOther(''); setReason(REJECT[0]); }, [w.id]);
  const done = (title: string) => { qc.invalidateQueries({ queryKey: ['reseller-withdrawals'] }); qc.invalidateQueries({ queryKey: ['reseller-profile'] }); qc.invalidateQueries({ queryKey: ['admin-resellers'] }); qc.invalidateQueries({ queryKey: ['pending-resellers-count'] }); toast({ title }); onClose?.(); };
  const pay = useMutation({ mutationFn: () => rr('admin_withdrawals_pay', { _ids: [w.id], _transaction_ref: trx.trim() }), onSuccess: () => done('পরিশোধিত — রিসেলারকে জানানো হয়েছে'), onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }) });
  const reject = useMutation({ mutationFn: () => rr('admin_withdrawal_reject', { _id: w.id, _reason: reason === 'other' ? other.trim() : reason }), onSuccess: () => done('বাতিল — টাকা ওয়ালেটে ফেরত গেছে'), onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }) });
  const copy = (v: string) => { navigator.clipboard?.writeText(v).then(() => toast({ title: 'কপি হয়েছে' })).catch(() => {}); };

  return (
    <section aria-label="উইথড্র" className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{w.business_name} · {taka(w.amount)}</h2>
        {onClose && <Button size="icon" variant="ghost" aria-label="বন্ধ" onClick={onClose}><X className="h-4 w-4" /></Button>}
      </div>
      <div className="grid gap-1.5 rounded-lg bg-muted/50 p-3 text-sm">
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">মাধ্যম</span><strong>{METHOD_NAME[w.method] ?? w.method}</strong></div>
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">নম্বর</span><span className="flex items-center gap-1 text-right font-semibold">{w.account_number}<button type="button" aria-label="নম্বর কপি" className="text-primary" onClick={() => copy(w.account_number)}><Copy className="h-3.5 w-3.5" /></button></span></div>
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">নাম</span><strong>{w.account_name || '—'}</strong></div>
        {w.note && <div className="flex justify-between gap-2"><span className="text-muted-foreground">রিসেলারের নোট</span><span className="text-right">“{w.note}”</span></div>}
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">অনুরোধ</span><span>{ago(w.created_at)}</span></div>
        <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
          <span className={`rounded px-1.5 py-0.5 ${w.account_verified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{w.account_verified ? '✓ OTP দিয়ে যাচাই করা অ্যাকাউন্ট' : 'অ্যাকাউন্ট যাচাই হয়নি'}</span>
          {w.account_new && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">গত ৭ দিনে বদলানো অ্যাকাউন্ট</span>}
          {w.risk === 'high_return' && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">রিটার্ন বেশি</span>}
        </div>
      </div>
      {w.status === 'pending' ? (
        <>
          <div className="space-y-1.5"><Label htmlFor={`trx-${w.id}`}>ট্রানজেকশন নম্বর (TrxID)</Label><Input id={`trx-${w.id}`} placeholder="যেমন 9KX2AB7Q" value={trx} onChange={(e) => setTrx(e.target.value)} /></div>
          <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={!trx.trim() || pay.isPending} onClick={() => pay.mutate()}>{pay.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}টাকা পাঠিয়েছি — পরিশোধিত</Button>
          <div className="space-y-2 border-t pt-3">
            <Label>বাতিলের কারণ</Label>
            <Select value={reason} onValueChange={setReason}><SelectTrigger aria-label="বাতিলের কারণ"><SelectValue /></SelectTrigger><SelectContent>{REJECT.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}<SelectItem value="other">অন্য কারণ…</SelectItem></SelectContent></Select>
            {reason === 'other' && <Input aria-label="অন্য কারণ" value={other} onChange={(e) => setOther(e.target.value)} placeholder="কারণ লিখুন" />}
            <Button variant="outline" className="w-full border-red-200 text-red-700" disabled={reject.isPending || (reason === 'other' && other.trim().length < 3)} onClick={() => reject.mutate()}>বাতিল করুন (টাকা ওয়ালেটে ফেরত যাবে)</Button>
          </div>
          <p className="text-xs text-muted-foreground">দুই ক্ষেত্রেই রিসেলার SMS / WhatsApp পাবে।</p>
        </>
      ) : (
        <p className="text-sm">{w.status === 'paid' ? <>পরিশোধিত{w.transaction_ref ? ` · TrxID ${w.transaction_ref}` : ''}</> : <>বাতিল · {w.admin_note}</>}</p>
      )}
    </section>
  );
}
