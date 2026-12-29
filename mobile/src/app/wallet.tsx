import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { usePay } from '@/ui/PayScreen';
import { useQuery } from '@tanstack/react-query';
import { db, fn, rpc, SITE } from '@/lib/api';
import { useReseller } from '@/lib/data';
import { useAction } from '@/lib/useAction';
import { cleanNumber, shortDate, tk } from '@/lib/format';
import { shareCsv } from '@/lib/share';
import { METHOD, payoutText, TX_LABEL, type PayoutAccount, type Tx, type WalletMoney, type Withdrawal } from '@/lib/money';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Chip, Chips, Empty, Failed, Field, Line, Loading, Notice, Row, Screen, Sheet, T } from '@/ui';

const QUICK = [500, 1000, 2000, 5000];
const FILTERS: [string, string][] = [['all', 'All'], ['orders', 'Orders'], ['topup', 'Top ups'], ['withdraw', 'Withdrawals'], ['transfer', 'Moves'], ['credit', 'Credit'], ['plan', 'Plan'], ['adjustment', 'Adjustments']];

export default function Wallet() {
  const { run, busy, toast } = useAction();
  const me = useReseller();
  const [amount, setAmount] = useState('1000');
  const [filter, setFilter] = useState('all');
  const [sheet, setSheet] = useState<'' | 'topup' | 'move' | 'withdraw' | 'alert'>('');
  const [moveAmt, setMoveAmt] = useState('');
  const [wd, setWd] = useState({ amount: '', account: '', note: '' });
  const [alertAmt, setAlertAmt] = useState('');

  const money = useQuery({ queryKey: ['money'], queryFn: () => rpc<WalletMoney>('reseller_money_summary') });
  const tx = useQuery({ queryKey: ['tx', filter], queryFn: () => rpc<Tx[]>('reseller_transactions', { _type: filter }) });
  const accounts = useQuery({ queryKey: ['payout-accounts'], enabled: !!me.data, queryFn: () => db<PayoutAccount[]>({ table: 'reseller_payout_accounts', action: 'select', eq: { reseller_id: me.data!.id }, order: ['created_at'] }) });
  const withdrawals = useQuery({ queryKey: ['withdrawals'], enabled: !!me.data, refetchInterval: 60_000, queryFn: () => db<Withdrawal[]>({ table: 'reseller_withdrawals', action: 'select', eq: { reseller_id: me.data!.id }, order: ['created_at', false], limit: 30 }) });
  const refresh = async () => { await Promise.all([money.refetch(), tx.refetch(), accounts.refetch(), withdrawals.refetch()]); };

  const m = money.data;
  if (!m) return <Screen title="Balance" back onRefresh={refresh}>{money.error ? <Failed error={money.error} retry={refresh} /> : <Loading />}</Screen>;

  const top = Number(amount) || 0;
  const covers = m.per_order > 0 ? Math.floor((m.prepaid + top) / m.per_order) : 0;
  const mv = Number(moveAmt) || 0;
  const wAmt = Number(wd.amount) || 0;
  const list = accounts.data ?? [];
  const account = wd.account || list[0]?.id;
  const hasPending = (withdrawals.data ?? []).some((w) => w.status === 'pending');

  const openPayment = usePay();
  const topup = () => run('topup', async () => {
    const back = `${SITE}/reseller?section=wallet`;
    const d = await fn<{ success: boolean; message?: string; payment_url: string; invoice_id?: string }>('uddoktapay', { action: 'reseller_topup_create', amount: top, redirect_url: back, cancel_url: back });
    if (!d.success) throw new Error(d.message || 'Could not start the payment');
    setSheet('');
    await openPayment(d.payment_url, back);
    // Back from the payment page: ask the gateway. The server also gets its own notice, so this only shows the result sooner.
    if (d.invoice_id) {
      const v = await fn<{ success: boolean; message?: string; amount?: number }>('uddoktapay', { action: 'verify', invoice_id: d.invoice_id });
      toast(v.success ? `Top up of ${tk(v.amount ?? top)} added` : v.message || 'Payment not confirmed yet', !v.success);
    }
  });
  const csv = () => {
    const rows = [['Date', 'What happened', 'Balance', 'Amount', 'After', 'Order', 'Note'], ...(tx.data ?? []).map((t) => [shortDate(t.created_at, true), TX_LABEL[t.type] ?? t.type, t.bucket, t.amount, t.balance_after, t.order_number ?? '', t.note ?? ''])];
    return shareCsv('transactions.csv', rows.map((r) => r.map((c) => `"${String(c).replace(/^([=+\-@])(?=\D)/, "'$1").replace(/"/g, '""')}"`).join(',')).join('\n'));
  };

  return (
    <Screen title="Balance" back onRefresh={refresh}>
      <Card>
        <T size={13} weight="700" color={C.blue}>Prepaid · for new orders</T>
        <T size={30} weight="800">{tk(m.prepaid)}</T>
        <T size={12} color={C.muted}>Each order holds delivery + packaging ({tk(m.delivery_inside + m.packaging)} Dhaka / {tk(m.delivery_outside + m.packaging)} outside){m.own_courier ? ', or the product cost + packaging with your own courier' : ''}. Covers about {m.orders_covered} more orders.</T>
        <Row><Button style={{ flex: 1 }} icon="arrow-down-circle-outline" title="Top up" onPress={() => setSheet('topup')} /><Button style={{ flex: 1 }} kind="outline" icon="notifications-outline" title="Low alert" onPress={() => { setAlertAmt(String(m.low_balance_alert ?? 300)); setSheet('alert'); }} /></Row>
      </Card>
      <Row gap={12} style={{ alignItems: 'stretch' }}>
        <Card style={{ flex: 1 }}><T size={12} weight="700" color={C.amber}>Pending profit</T><T size={22} weight="800">{tk(m.pending)}</T><T size={11} color={C.muted}>Waiting for delivery</T></Card>
        <Card style={{ flex: 1 }}><T size={12} weight="700" color={C.green}>Withdrawable</T><T size={22} weight="800">{tk(m.wallet)}</T><T size={11} color={C.muted}>Min. {tk(m.min_withdraw)}</T></Card>
      </Row>
      <Row>
        <Button style={{ flex: 1 }} kind="blue" title="Withdraw" icon="arrow-up-circle-outline" onPress={() => setSheet('withdraw')} />
        <Button style={{ flex: 1 }} kind="outline" title="Move to prepaid" disabled={m.wallet <= 0} onPress={() => { setMoveAmt(String(m.wallet)); setSheet('move'); }} />
      </Row>
      {!!m.pending_withdrawal && <Notice tone="amber" icon="time-outline" title={`Withdrawal of ${tk(m.pending_withdrawal)} is being processed`} />}
      {m.credit_limit > 0 && (
        <Card>
          <Row between><T weight="700">Credit</T><Badge text={`Limit ${tk(m.credit_limit)}`} tone="violet" /></Row>
          <Line label="Used" value={tk(m.credit_used)} strong color={m.credit_overdue ? C.red : C.ink} />
          <T size={12} color={m.credit_overdue ? C.red : C.muted}>{m.credit_overdue ? 'Overdue — new orders are paused until it is repaid.' : `Used when prepaid runs short. Repaid from your next profit or top up.${m.credit_due_at && m.credit_used > 0 ? ` Due by ${shortDate(m.credit_due_at)}.` : ''}`}</T>
        </Card>
      )}
      <Button kind="plain" icon="card-outline" title="Payout accounts" onPress={() => router.push('/payouts')} />

      {!!withdrawals.data?.length && (
        <Card>
          <T weight="700">Withdrawals</T>
          {withdrawals.data.map((w) => (
            <Row key={w.id} between style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
              <View style={{ flex: 1 }}>
                <T weight="700">{tk(w.amount)} → {METHOD[w.method] ?? w.method} {w.account_number}</T>
                <T size={12} color={C.muted}>{shortDate(w.created_at, true)}{w.transaction_ref ? ` · TrxID ${w.transaction_ref}` : ''}{w.admin_note ? ` · ${w.admin_note}` : ''}</T>
              </View>
              <Badge tone={w.status === 'paid' ? 'green' : w.status === 'rejected' ? 'red' : 'amber'} text={w.status === 'paid' ? 'Paid' : w.status === 'rejected' ? 'Rejected' : 'Processing'} />
            </Row>
          ))}
        </Card>
      )}

      <Row between><T weight="800" size={16}>Transactions</T>{!!tx.data?.length && <Button small kind="plain" icon="download-outline" title="CSV" onPress={csv} />}</Row>
      <Chips>{FILTERS.map(([k, l]) => <Chip key={k} label={l} on={filter === k} onPress={() => setFilter(k)} />)}</Chips>
      {!tx.data ? <Loading /> : tx.data.length === 0 ? <Empty title="No transactions here yet" /> : (
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {tx.data.map((t, i) => (
            <Row key={t.id} between style={{ borderTopWidth: i ? 1 : 0, borderTopColor: C.line, paddingVertical: 10, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <T size={13} weight="600">{TX_LABEL[t.type] ?? t.type}</T>
                <T size={11} color={C.muted}>{[shortDate(t.created_at, true), t.order_number, t.note].filter(Boolean).join(' · ')}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T weight="800" color={t.bucket === 'credit' ? C.violet : t.amount >= 0 ? C.green : C.red}>{t.amount > 0 && t.bucket !== 'credit' ? '+' : ''}{tk(t.amount)}</T>
                <T size={11} color={C.faint}>{t.bucket} {tk(t.balance_after)}</T>
              </View>
            </Row>
          ))}
        </Card>
      )}

      <Sheet open={sheet === 'topup'} onClose={() => setSheet('')} title="Top up prepaid">
        <Row>{QUICK.map((v) => <Chip key={v} label={tk(v)} on={top === v} onPress={() => setAmount(String(v))} />)}</Row>
        <Field label="Amount (৳)" value={amount} onChangeText={(v) => setAmount(cleanNumber(v))} keyboardType="numeric" />
        <View style={{ backgroundColor: C.blueSoft, borderRadius: R.md, padding: 12 }}><T size={13}>After top up: {tk(m.prepaid + top)} prepaid · about {covers} orders{m.credit_used > 0 ? ` · credit ${tk(Math.min(m.credit_used, top))} repaid first` : ''}</T></View>
        <Button title={`Top up ${tk(top)} online`} busy={busy === 'topup'} disabled={top <= 0} onPress={topup} />
        <T size={12} color={C.muted} center>Pay by bKash, Nagad or card on the payment page.</T>
      </Sheet>

      <Sheet open={sheet === 'move'} onClose={() => setSheet('')} title="Move profit to prepaid">
        <T size={13} color={C.muted}>Instant and free.{m.credit_used > 0 ? ' Credit used is repaid first.' : ''}</T>
        <Field label={`Amount (৳) — you have ${tk(m.wallet)}`} value={moveAmt} onChangeText={(v) => setMoveAmt(cleanNumber(v))} keyboardType="numeric" />
        <Button title={`Move ${tk(mv)}`} busy={busy === 'move'} disabled={mv <= 0 || mv > m.wallet} onPress={async () => { if (await run('move', () => rpc('reseller_move_to_prepaid', { _amount: mv }), `${tk(mv)} moved to prepaid`)) setSheet(''); }} />
      </Sheet>

      <Sheet open={sheet === 'withdraw'} onClose={() => setSheet('')} title="Withdraw profit">
        {list.length === 0 ? (
          <><T color={C.muted}>Add and verify a payout account first.</T><Button title="Add payout account" onPress={() => { setSheet(''); router.push('/payouts'); }} /></>
        ) : (
          <>
            <T size={13} color={C.muted}>Paid within {m.withdraw_processing}. You get the transaction ID on WhatsApp/SMS.</T>
            {list.map((a) => <Chip key={a.id} label={payoutText(a)} on={account === a.id} onPress={() => setWd({ ...wd, account: a.id })} />)}
            <Field label={`Amount (৳) — minimum ${tk(m.min_withdraw)}, you have ${tk(m.wallet)}`} value={wd.amount} onChangeText={(v) => setWd({ ...wd, amount: cleanNumber(v) })} keyboardType="numeric" />
            <Field label="Note (optional)" value={wd.note} onChangeText={(v) => setWd({ ...wd, note: v })} maxLength={500} />
            {hasPending && <T size={13} color={C.amber}>You already have a withdrawal being processed.</T>}
            <Button title={`Request ${tk(wAmt)}`} busy={busy === 'withdraw'} disabled={hasPending || wAmt <= 0 || wAmt < m.min_withdraw || wAmt > m.wallet}
              onPress={async () => { if (await run('withdraw', () => rpc('request_reseller_withdrawal', { _amount: wAmt, _account_id: account, _note: wd.note }), 'Withdraw request sent')) { setSheet(''); setWd({ amount: '', account: '', note: '' }); } }} />
          </>
        )}
      </Sheet>

      <Sheet open={sheet === 'alert'} onClose={() => setSheet('')} title="Low balance alert">
        <T size={13} color={C.muted}>Get a WhatsApp/SMS when prepaid is below this amount.</T>
        <Field label="Amount (৳)" value={alertAmt} onChangeText={(v) => setAlertAmt(cleanNumber(v))} keyboardType="numeric" />
        <Button title="Save alert" busy={busy === 'alert'} onPress={async () => { if (await run('alert', () => rpc('reseller_set_low_alert', { _amount: Number(alertAmt) || 0 }), 'Alert saved')) setSheet(''); }} />
        {m.low_balance_alert !== null && <Button kind="plain" title="Turn the alert off" onPress={async () => { if (await run('alert', () => rpc('reseller_set_low_alert', { _amount: null }), 'Alert turned off')) setSheet(''); }} />}
      </Sheet>
    </Screen>
  );
}
