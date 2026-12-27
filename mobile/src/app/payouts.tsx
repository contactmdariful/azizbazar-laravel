import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { db, fn } from '@/lib/api';
import { useReseller } from '@/lib/data';
import { useAction } from '@/lib/useAction';
import { METHOD, type PayoutAccount } from '@/lib/money';
import { C } from '@/ui/theme';
import { Badge, Button, Card, Chip, Empty, Failed, Field, IconTile, Loading, Row, Screen, Sheet, T } from '@/ui';

const empty = { method: 'bkash', account_number: '', account_name: '', bank_name: '', branch_name: '', routing_number: '' };
type Reply = { success?: boolean; error?: string; sent_to?: string; resend_in?: number; updated?: boolean };

export default function Payouts() {
  const me = useReseller();
  const { run, busy, toast } = useAction();
  const q = useQuery({ queryKey: ['payout-accounts'], enabled: !!me.data, queryFn: () => db<PayoutAccount[]>({ table: 'reseller_payout_accounts', action: 'select', eq: { reseller_id: me.data!.id }, order: ['created_at'] }) });
  const [form, setForm] = useState<typeof empty | null>(null);
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  const list = q.data ?? [];
  const used = new Set(list.map((a) => a.method));
  const editable = (m: string) => !used.has(m as PayoutAccount['method']) || !!list.find((a) => a.method === m)?.allow_edit;
  const open = (a?: PayoutAccount) => {
    setForm(a ? { method: a.method, account_number: a.account_number, account_name: a.account_name ?? '', bank_name: a.bank_name ?? '', branch_name: a.branch_name ?? '', routing_number: a.routing_number ?? '' }
      : { ...empty, method: (['bkash', 'nagad', 'rocket', 'bank'] as const).find((m) => !used.has(m)) || 'bkash' });
    setSentTo(''); setCode('');
  };
  const set = (k: keyof typeof empty) => (v: string) => setForm((f) => f && { ...f, [k]: v });
  const isBank = form?.method === 'bank';

  const send = () => run('send', async () => {
    const r = await fn<Reply>('manage-resellers', { action: 'payout_otp_request', ...form });
    if (r.sent_to) setSentTo(r.sent_to);
    if (r.resend_in) setWait(r.resend_in);
    if (!r.success && r.error) throw new Error(r.error);
  });
  const verify = () => run('verify', async () => {
    const r = await fn<Reply>('manage-resellers', { action: 'payout_otp_verify', code });
    if (!r.success) throw new Error(r.error || 'Could not verify the code');
    toast(r.updated ? 'Payout account updated and locked' : 'Payout account added and locked');
    setForm(null);
  });

  return (
    <Screen title="Payout accounts" back onRefresh={q.refetch} footer={used.size < 4 && q.data ? <Button icon="add" title="Add account" onPress={() => open()} /> : undefined}>
      {!q.data ? (q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />) : list.length === 0
        ? <Empty icon="card-outline" title="No payout account yet" text="Add a bKash, Nagad, Rocket or bank account. You can only withdraw to accounts you add here." />
        : list.map((a) => (
          <Card key={a.id}>
            <Row gap={12}>
              <IconTile name={a.method === 'bank' ? 'business-outline' : 'phone-portrait-outline'} tone="green" />
              <View style={{ flex: 1 }}>
                <T weight="700">{METHOD[a.method]}</T>
                <T size={12} color={C.muted}>{a.method === 'bank' ? `${a.bank_name}${a.branch_name ? ', ' + a.branch_name : ''} · A/C ${a.account_number}` : a.account_number}{a.account_name ? ` · ${a.account_name}` : ''}</T>
              </View>
              {a.allow_edit ? <Button small kind="outline" title="Edit" onPress={() => open(a)} /> : <Badge text="Locked" icon="lock-closed" />}
            </Row>
          </Card>
        ))}
      {list.some((a) => !a.allow_edit) && <T size={12} color={C.muted}>For your safety saved accounts are locked. To change one, contact Support.</T>}

      <Sheet open={!!form} onClose={() => setForm(null)} title={sentTo ? 'Enter the code' : 'Payout account'}>
        {form && !sentTo && (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {Object.entries(METHOD).filter(([k]) => k !== 'other' && editable(k)).map(([k, v]) => <Chip key={k} label={v} on={form.method === k} onPress={() => set('method')(k)} />)}
            </View>
            {isBank && <Field label="Bank name *" value={form.bank_name} onChangeText={set('bank_name')} maxLength={120} />}
            {isBank && <Field label="Branch" value={form.branch_name} onChangeText={set('branch_name')} maxLength={120} />}
            <Field label={isBank ? 'Account number *' : `${METHOD[form.method]} number *`} value={form.account_number} onChangeText={(v) => set('account_number')(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={isBank ? 20 : 11} placeholder={isBank ? '' : '01XXXXXXXXX'} />
            <Field label={`Account holder name ${isBank ? '*' : '(optional)'}`} value={form.account_name} onChangeText={set('account_name')} maxLength={120} />
            {isBank && <Field label="Routing number" value={form.routing_number} onChangeText={set('routing_number')} maxLength={20} />}
            <T size={12} color={C.muted}>{isBank ? 'A code will be sent to your registered phone.' : 'A code will be sent to this number.'} After saving, the account is locked.</T>
            <Button title="Send code" busy={busy === 'send'} disabled={!form.account_number} onPress={send} />
          </>
        )}
        {form && !!sentTo && (
          <>
            <T color={C.muted}>We sent a 6-digit code to {sentTo}</T>
            <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} autoFocus />
            <Button title="Verify and save" busy={busy === 'verify'} disabled={code.length !== 6} onPress={verify} />
            <Button kind="plain" title={wait > 0 ? `Resend in ${wait}s` : 'Resend code'} disabled={wait > 0} onPress={send} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
