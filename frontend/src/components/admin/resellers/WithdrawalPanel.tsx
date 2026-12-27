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

const REJECT = ['Account name did not match', 'Wrong number', 'Not enough balance', 'Returns not settled'];

/** One pending withdrawal: where to send the money, then "paid" with the TrxID, or reject with a reason. */
export default function WithdrawalPanel({ w, onClose }: { w: WithdrawalRow; onClose?: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [trx, setTrx] = useState('');
  const [reason, setReason] = useState(REJECT[0]);
  const [other, setOther] = useState('');
  useEffect(() => { setTrx(''); setOther(''); setReason(REJECT[0]); }, [w.id]);
  const done = (title: string) => { qc.invalidateQueries({ queryKey: ['reseller-withdrawals'] }); qc.invalidateQueries({ queryKey: ['reseller-profile'] }); qc.invalidateQueries({ queryKey: ['admin-resellers'] }); qc.invalidateQueries({ queryKey: ['pending-resellers-count'] }); toast({ title }); onClose?.(); };
  const pay = useMutation({ mutationFn: () => rr('admin_withdrawals_pay', { _ids: [w.id], _transaction_ref: trx.trim() }), onSuccess: () => done('Paid — reseller notified'), onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }) });
  const reject = useMutation({ mutationFn: () => rr('admin_withdrawal_reject', { _id: w.id, _reason: reason === 'other' ? other.trim() : reason }), onSuccess: () => done('Rejected — money returned to the wallet'), onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }) });
  const copy = (v: string) => { navigator.clipboard?.writeText(v).then(() => toast({ title: 'Copied' })).catch(() => {}); };

  return (
    <section aria-label="Withdrawal" className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">{w.business_name} · {taka(w.amount)}</h2>
        {onClose && <Button size="icon" variant="ghost" aria-label="Off" onClick={onClose}><X className="h-4 w-4" /></Button>}
      </div>
      <div className="grid gap-1.5 rounded-lg bg-muted/50 p-3 text-sm">
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">Method</span><strong>{METHOD_NAME[w.method] ?? w.method}</strong></div>
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">Number</span><span className="flex items-center gap-1 text-right font-semibold">{w.account_number}<button type="button" aria-label="Copy number" className="text-primary" onClick={() => copy(w.account_number)}><Copy className="h-3.5 w-3.5" /></button></span></div>
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">Name</span><strong>{w.account_name || '—'}</strong></div>
        {w.note && <div className="flex justify-between gap-2"><span className="text-muted-foreground">Reseller note</span><span className="text-right">“{w.note}”</span></div>}
        <div className="flex justify-between gap-2"><span className="text-muted-foreground">Requested</span><span>{ago(w.created_at)}</span></div>
        <div className="flex flex-wrap gap-1.5 pt-1 text-xs">
          <span className={`rounded px-1.5 py-0.5 ${w.account_verified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{w.account_verified ? '✓ OTP-verified account' : 'Account not verified'}</span>
          {w.account_new && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">Account changed in the last 7 days</span>}
          {w.risk === 'high_return' && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">Most returns</span>}
        </div>
      </div>
      {w.status === 'pending' ? (
        <>
          <div className="space-y-1.5"><Label htmlFor={`trx-${w.id}`}>Transaction ID (TrxID)</Label><Input id={`trx-${w.id}`} placeholder="e.g. 9KX2AB7Q" value={trx} onChange={(e) => setTrx(e.target.value)} /></div>
          <Button className="bg-emerald-700 hover:bg-emerald-800" disabled={!trx.trim() || pay.isPending} onClick={() => pay.mutate()}>{pay.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Money sent — mark paid</Button>
          <div className="space-y-2 border-t pt-3">
            <Label>Reject reason</Label>
            <Select value={reason} onValueChange={setReason}><SelectTrigger aria-label="Reject reason"><SelectValue /></SelectTrigger><SelectContent>{REJECT.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}<SelectItem value="other">Other reason…</SelectItem></SelectContent></Select>
            {reason === 'other' && <Input aria-label="Other reason" value={other} onChange={(e) => setOther(e.target.value)} placeholder="Write the reason" />}
            <Button variant="outline" className="w-full border-red-200 text-red-700" disabled={reject.isPending || (reason === 'other' && other.trim().length < 3)} onClick={() => reject.mutate()}>Reject (money goes back to the wallet)</Button>
          </div>
          <p className="text-xs text-muted-foreground">Either way the reseller gets an SMS / WhatsApp message.</p>
        </>
      ) : (
        <p className="text-sm">{w.status === 'paid' ? <>Paid{w.transaction_ref ? ` · TrxID ${w.transaction_ref}` : ''}</> : <>Rejected · {w.admin_note}</>}</p>
      )}
    </section>
  );
}
