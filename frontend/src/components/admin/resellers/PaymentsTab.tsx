import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { bdDate, METHOD_NAME, rr, taka } from '@/lib/resellerAdmin';
import WithdrawalPanel from './WithdrawalPanel';
import type { WithdrawalRow } from './types';

interface Account { id: string; method: string; account_number: string; account_name: string | null; bank_name: string | null; branch_name: string | null; verified_at: string | null; allow_edit: number | boolean; is_new: boolean; updated_at: string }
const STATUS: Record<string, string> = { pending: 'Pending', paid: 'Paid', rejected: 'Rejected' };
const TONE: Record<string, string> = { pending: 'bg-orange-50 text-orange-700', paid: 'bg-emerald-50 text-emerald-700', rejected: 'bg-muted' };

/** One reseller's withdrawals (pay / reject the pending one) and their payout accounts. */
export default function PaymentsTab({ id }: { id: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const { data: wd, isLoading } = useQuery({ queryKey: ['reseller-withdrawals', 'reseller', id], queryFn: () => rr<{ rows: WithdrawalRow[] }>('admin_reseller_withdrawals', { _status: 'all', _reseller_id: id }) });
  const { data: acct } = useQuery({ queryKey: ['reseller-profile', id, 'account'], queryFn: () => rr<{ payout_accounts: Account[] }>('admin_reseller_account', { _id: id }) });
  const edit = useMutation({
    mutationFn: ({ acc, allow }: { acc: string; allow: boolean }) => rr('admin_payout_account_edit', { _id: acc, _allow_edit: allow }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); toast({ title: v.allow ? 'The reseller can change the account once with an OTP' : 'Account locked' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  const rows = wd?.rows ?? [];
  const sel = rows.find((r) => r.id === open) ?? rows.find((r) => r.status === 'pending');

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-[2_1_560px] space-y-4">
        <section className="overflow-hidden rounded-xl border bg-card">
          <h2 className="p-4 text-sm font-semibold">Withdrawal history</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-muted/40 text-left text-muted-foreground"><tr><th scope="col" className="px-4 py-2 font-semibold">Date</th><th scope="col" className="px-4 py-2 font-semibold">Amount</th><th scope="col" className="px-4 py-2 font-semibold">Where</th><th scope="col" className="px-4 py-2 font-semibold">Status</th><th scope="col" className="px-4 py-2 font-semibold">Action</th></tr></thead>
              <tbody>
                {isLoading && <tr><td colSpan={5} className="p-4"><Skeleton className="h-16 w-full" /></td></tr>}
                {!isLoading && !rows.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No withdrawals yet</td></tr>}
                {rows.map((w) => (
                  <tr key={w.id} className={`border-t ${sel?.id === w.id ? 'bg-orange-50/50' : ''}`}>
                    <td className="px-4 py-2.5 text-muted-foreground">{bdDate(w.created_at)}</td>
                    <td className="px-4 py-2.5 font-semibold">{taka(w.amount)}</td>
                    <td className="px-4 py-2.5">{METHOD_NAME[w.method] ?? w.method}<div className="text-xs text-muted-foreground">{w.account_number}</div></td>
                    <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs ${TONE[w.status] ?? ''}`}>{STATUS[w.status] ?? w.status}</span>{w.transaction_ref && <div className="text-xs text-muted-foreground">TrxID {w.transaction_ref}</div>}</td>
                    <td className="px-4 py-2.5"><Button size="sm" variant="outline" onClick={() => setOpen(w.id)}>Open</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-1 text-sm font-semibold">Payout accounts (where withdrawals go)</h2>
          <p className="mb-3 text-xs text-muted-foreground">The reseller adds an account with an OTP, then the account stays locked. To let them change it, allow it once from here.</p>
          <div className="space-y-2">
            {!acct?.payout_accounts.length && <p className="text-sm text-muted-foreground">No accounts added.</p>}
            {acct?.payout_accounts.map((a) => (
              <div key={a.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 ${a.is_new ? 'border-amber-200 bg-amber-50/60' : ''}`}>
                <div className="text-sm">
                  <strong>{METHOD_NAME[a.method] ?? a.method}{a.bank_name ? ` · ${a.bank_name}` : ''}</strong>
                  <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${a.verified_at ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{a.verified_at ? '✓ OTP Verified' : 'Not verified'}</span>
                  {a.is_new && <span className="ml-1 rounded bg-white px-1.5 py-0.5 text-xs text-amber-800">Changed in the last 7 days</span>}
                  <div className="text-muted-foreground">{a.account_number}{a.account_name ? ` · ${a.account_name}` : ''}{a.branch_name ? ` · ${a.branch_name}` : ''}</div>
                </div>
                {a.allow_edit
                  ? <Button size="sm" variant="outline" disabled={edit.isPending} onClick={() => edit.mutate({ acc: a.id, allow: false })}>Lock again</Button>
                  : <Button size="sm" variant="outline" disabled={edit.isPending} onClick={() => edit.mutate({ acc: a.id, allow: true })}>Allow change</Button>}
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="min-w-0 flex-[1_1_300px]">
        {sel ? <WithdrawalPanel w={sel} /> : <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">No pending withdrawals.</div>}
      </div>
    </div>
  );
}
