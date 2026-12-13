import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2, Lock, Pencil, Plus, ShieldCheck } from 'lucide-react';

export const PAYOUT_LABEL: Record<string, string> = { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', bank: 'Bank account' };
export const payoutSummary = (a: any) => a.method === 'bank' ? `${a.bank_name} · A/C ${a.account_number}` : `${PAYOUT_LABEL[a.method]} · ${a.account_number}`;

const empty = { method: 'bkash', account_number: '', account_name: '', bank_name: '', branch_name: '', routing_number: '' };

const invoke = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke('manage-resellers', { body });
  if (error) {
    let msg: string | undefined;
    try { msg = (await (error as any).context?.json())?.error; } catch { /* ignore */ }
    return { success: false, error: msg || 'Something went wrong. Please try again.' } as any;
  }
  return data as any;
};

const ResellerPayoutAccounts = ({ accounts }: { accounts: any[] }) => {
  const qc = useQueryClient();
  const [form, setForm] = useState<typeof empty | null>(null);
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setInterval(() => setResendIn((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(t);
  }, [resendIn > 0]);

  const used = new Set(accounts.map((a) => a.method));
  const open = (a?: any) => {
    setForm(a ? { method: a.method, account_number: a.account_number, account_name: a.account_name ?? '', bank_name: a.bank_name ?? '', branch_name: a.branch_name ?? '', routing_number: a.routing_number ?? '' }
      : { ...empty, method: ['bkash', 'nagad', 'rocket', 'bank'].find((m) => !used.has(m)) || 'bkash' });
    setStep('form'); setCode(''); setMsg('');
  };
  const close = () => { setForm(null); setCode(''); setMsg(''); };
  const set = (k: string, v: string) => setForm((f) => f && ({ ...f, [k]: v }));

  const sendCode = async () => {
    if (!form) return;
    setBusy(true); setMsg('');
    const res = await invoke({ action: 'payout_otp_request', ...form });
    setBusy(false);
    if (res?.sent_to) { setSentTo(res.sent_to); setStep('otp'); }
    if (res?.resend_in) setResendIn(res.resend_in);
    if (!res?.success && res?.error) setMsg(res.error);
  };
  const verify = async () => {
    setBusy(true); setMsg('');
    const res = await invoke({ action: 'payout_otp_verify', code });
    setBusy(false);
    if (!res?.success) { setMsg(res?.error || 'Could not verify the code'); return; }
    toast.success(res.updated ? 'Payout account updated and locked' : 'Payout account added and locked');
    qc.invalidateQueries({ queryKey: ['reseller-payout-accounts'] });
    close();
  };

  const isBank = form?.method === 'bank';
  const editing = form && accounts.find((a) => a.method === form.method);

  return (
    <Card className="h-fit">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">My payout accounts</CardTitle>
        {!form && used.size < 4 && <Button size="sm" onClick={() => open()}><Plus className="mr-1 h-4 w-4" />Add</Button>}
      </CardHeader>
      <CardContent className="space-y-3">
        {accounts.length === 0 && !form && <p className="text-sm text-muted-foreground">Add a bKash, Nagad, Rocket or bank account. You can only withdraw to accounts you add here.</p>}
        {accounts.map((a) => (
          <div key={a.id} className="flex items-center justify-between gap-2 rounded-md border p-3 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">{PAYOUT_LABEL[a.method]}</p>
              <p className="truncate text-xs text-muted-foreground">{a.method === 'bank' ? `${a.bank_name}${a.branch_name ? ', ' + a.branch_name : ''} · A/C ${a.account_number}` : a.account_number}{a.account_name ? ` · ${a.account_name}` : ''}</p>
            </div>
            {a.allow_edit
              ? <Button size="sm" variant="outline" onClick={() => open(a)}><Pencil className="mr-1 h-3 w-3" />Edit</Button>
              : <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" />Locked</Badge>}
          </div>
        ))}
        {accounts.some((a) => !a.allow_edit) && !form && (
          <p className="text-xs text-muted-foreground">For your safety, saved accounts are locked. To change one, contact support — after checking, we will allow the edit.</p>
        )}

        {form && (
          <div className="space-y-3 rounded-md border p-3">
            {step === 'form' ? (
              <>
                <p className="text-sm font-medium">{editing ? 'Update payout account' : 'Add payout account'}</p>
                <div>
                  <Label>Account type</Label>
                  <Select value={form.method} onValueChange={(m) => set('method', m)} disabled={!!editing && accounts.some((a) => a.method === form.method && a.allow_edit)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(PAYOUT_LABEL).map(([k, v]) => <SelectItem key={k} value={k} disabled={used.has(k) && !accounts.find((a) => a.method === k)?.allow_edit}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                {isBank && <div><Label>Bank name *</Label><Input value={form.bank_name} onChange={(e) => set('bank_name', e.target.value)} maxLength={120} /></div>}
                {isBank && <div><Label>Branch</Label><Input value={form.branch_name} onChange={(e) => set('branch_name', e.target.value)} maxLength={120} /></div>}
                <div><Label>{isBank ? 'Account number *' : `${PAYOUT_LABEL[form.method]} number *`}</Label><Input inputMode="numeric" placeholder={isBank ? '' : '01XXXXXXXXX'} value={form.account_number} onChange={(e) => set('account_number', e.target.value.replace(/\D/g, ''))} maxLength={isBank ? 20 : 11} /></div>
                <div><Label>Account holder name {isBank ? '*' : '(optional)'}</Label><Input value={form.account_name} onChange={(e) => set('account_name', e.target.value)} maxLength={120} /></div>
                {isBank && <div><Label>Routing number</Label><Input value={form.routing_number} onChange={(e) => set('routing_number', e.target.value)} maxLength={20} /></div>}
                <p className="text-xs text-muted-foreground">{isBank ? 'A code will be sent to your registered phone.' : 'A code will be sent to this number.'} After saving, the account is locked.</p>
                {msg && <p className="text-sm text-destructive">{msg}</p>}
                <div className="flex gap-2">
                  <Button className="flex-1" disabled={busy} onClick={sendCode}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send code</Button>
                  <Button variant="outline" onClick={close}>Cancel</Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm">We sent a 6-digit code to <span className="font-medium">{sentTo}</span></p>
                <div className="flex gap-2">
                  <Input autoFocus inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setMsg(''); }} onKeyDown={(e) => { if (e.key === 'Enter' && code.length === 6) verify(); }} />
                  <Button disabled={busy || code.length !== 6} onClick={verify}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<ShieldCheck className="mr-1 h-4 w-4" />Verify</Button>
                </div>
                {msg && <p className="text-sm text-destructive">{msg}</p>}
                <div className="flex items-center justify-between text-sm">
                  {resendIn > 0 ? <span className="text-muted-foreground">Resend code in {resendIn}s</span>
                    : <Button variant="link" className="h-auto p-0" disabled={busy} onClick={sendCode}>Resend code</Button>}
                  <Button variant="link" className="h-auto p-0 text-muted-foreground" onClick={close}>Cancel</Button>
                </div>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ResellerPayoutAccounts;
