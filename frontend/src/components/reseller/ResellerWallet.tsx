import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { METHOD_LABEL } from '@/components/admin/AdminWithdrawals';
import ResellerPayoutAccounts, { payoutSummary } from './ResellerPayoutAccounts';

const ResellerWallet = ({ reseller }: { reseller: any }) => {
  const qc = useQueryClient();
  const [f, setF] = useState({ amount: '', account_id: '', note: '' });
  const [params, setParams] = useSearchParams();
  const [topupAmount, setTopupAmount] = useState('');
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    const invoiceId = params.get('invoice_id');
    if (!invoiceId || verifying) return;
    setVerifying(true);
    (async () => {
      try {
        const { data, error } = await (supabase as any).functions.invoke('uddoktapay', { body: { action: 'verify', invoice_id: invoiceId } });
        if (error) throw error;
        if (data?.success) {
          toast.success(`Wallet topped up with ৳${Number(data.amount || 0).toFixed(0)}.`);
          qc.invalidateQueries({ queryKey: ['my-reseller'] });
        } else {
          toast.error(data?.message || 'Payment not confirmed yet.');
        }
      } catch (e: any) {
        toast.error(e.message || 'Could not verify payment');
      } finally {
        setVerifying(false);
        const next = new URLSearchParams(params);
        next.delete('invoice_id');
        setParams(next, { replace: true });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const topup = useMutation({
    mutationFn: async () => {
      const amount = Number(topupAmount);
      const redirect_url = `${window.location.origin}/reseller?section=wallet`;
      const { data, error } = await (supabase as any).functions.invoke('uddoktapay', {
        body: { action: 'reseller_topup_create', amount, redirect_url, cancel_url: redirect_url },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || 'Failed to start payment');
      return data;
    },
    onSuccess: (data) => { window.location.href = data.payment_url; },
    onError: (e: any) => toast.error(e.message),
  });

  const { data: minW = 0 } = useQuery({
    queryKey: ['reseller-min-withdraw'],
    queryFn: async () => {
      const { data } = await (supabase as any).from('reseller_settings').select('min_withdraw_amount').limit(1).maybeSingle();
      return Number(data?.min_withdraw_amount ?? 0);
    },
  });
  const { data: accounts = [] } = useQuery({
    queryKey: ['reseller-payout-accounts'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('reseller_payout_accounts').select('*').eq('reseller_id', reseller.id).order('created_at');
      if (error) throw error;
      return data || [];
    },
  });
  const { data: list = [] } = useQuery({
    queryKey: ['reseller-withdrawals'],
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('reseller_withdrawals').select('*').eq('reseller_id', reseller.id).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data || [];
    },
  });

  const balance = Number(reseller.wallet_balance);
  const hasPending = list.some((w: any) => w.status === 'pending');
  const amt = Number(f.amount) || 0;
  const accountId = f.account_id || accounts[0]?.id || '';

  const req = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc('request_reseller_withdrawal', { _amount: amt, _account_id: accountId, _note: f.note });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Withdraw request sent. You will receive the money within 30 minutes to 24 hours.');
      setF({ ...f, amount: '', note: '' });
      qc.invalidateQueries({ queryKey: ['reseller-withdrawals'] });
      qc.invalidateQueries({ queryKey: ['my-reseller'] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const prepaid = Number(reseller.prepaid_balance ?? 0);

  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <div className="space-y-4">
      <Card className="h-fit">
        <CardHeader><CardTitle className="text-base">Prepaid delivery balance</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl bg-gradient-to-br from-[hsl(160_65%_40%)] to-[hsl(190_80%_38%)] p-4 text-white shadow-sm">
            <p className="text-xs opacity-80">Prepaid balance</p>
            <p className="mt-0.5 text-2xl font-bold tabular-nums">৳{prepaid.toFixed(0)}</p>
            <p className="mt-1 text-xs opacity-80">Covers delivery charge + packaging cost when you create an order</p>
          </div>
          <div><Label>Top up amount (৳)</Label><Input type="number" min={1} value={topupAmount} onChange={(e) => setTopupAmount(e.target.value)} /></div>
          <Button className="w-full" variant="secondary" disabled={topup.isPending || !(Number(topupAmount) > 0)} onClick={() => topup.mutate()}>
            {topup.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Top up via UddoktaPay
          </Button>
        </CardContent>
      </Card>
      <Card className="h-fit">
        <CardHeader><CardTitle className="text-base">Withdraw money</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl bg-gradient-to-br from-primary to-[hsl(280_60%_45%)] p-4 text-primary-foreground shadow-sm"><p className="text-xs opacity-80">Available balance</p><p className="mt-0.5 text-2xl font-bold tabular-nums">৳{balance.toFixed(0)}</p><p className="mt-1 text-xs opacity-80">Minimum withdraw ৳{minW}</p></div>
          {accounts.length === 0 ? (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Add and verify a payout account below before you can withdraw.</p>
          ) : (
            <>
              <div><Label>Amount (৳)</Label><Input type="number" min={minW} max={balance} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
              <div>
                <Label>Send to</Label>
                <Select value={accountId} onValueChange={(v) => setF({ ...f, account_id: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{accounts.map((a: any) => <SelectItem key={a.id} value={a.id}>{payoutSummary(a)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><Label>Note (optional)</Label><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} /></div>
              {hasPending && <p className="text-xs text-muted-foreground">You already have a pending request. Wait until it's processed.</p>}
              <Button className="w-full" disabled={req.isPending || hasPending || !accountId || amt < minW || amt <= 0 || amt > balance} onClick={() => req.mutate()}>
                {req.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Request withdraw
              </Button>
              <p className="text-xs text-muted-foreground">Payments are sent within 30 minutes to 24 hours.</p>
            </>
          )}
        </CardContent>
      </Card>
      <ResellerPayoutAccounts accounts={accounts} />
      </div>


      <Card>
        <CardHeader><CardTitle className="text-base">Withdraw history</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {list.length === 0 && <p className="text-sm text-muted-foreground">No withdrawals yet.</p>}
          {list.map((w: any) => (
            <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
              <div>
                <p className="font-semibold">৳{Number(w.amount).toFixed(0)} → {METHOD_LABEL[w.method]} {w.account_number}</p>
                <p className="text-xs text-muted-foreground">{new Date(w.created_at).toLocaleString()}{w.transaction_ref ? ` · Txn: ${w.transaction_ref}` : ''}{w.admin_note ? ` · ${w.admin_note}` : ''}</p>
              </div>
              <Badge variant={w.status === 'paid' ? 'default' : w.status === 'rejected' ? 'destructive' : 'secondary'} className="capitalize">{w.status}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
};

export default ResellerWallet;
