import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { usePay } from '@/ui/PayScreen';
import { useQuery } from '@tanstack/react-query';
import { fn, rpc, SITE } from '@/lib/api';
import { useAction } from '@/lib/useAction';
import { shortDate, tk, parseDay } from '@/lib/format';
import type { WalletMoney } from '@/lib/money';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Chip, Failed, Icon, Line, Loading, Row, Screen, Sheet, T } from '@/ui';

type Plan = { id: string; name: string; price: string | number; billing_period_days: number; landing_page_limit: number | null; is_premium: boolean | number; features: string[] };
type Sub = { plan_id: string; status: string; current_period_end: string | null; auto_renew: boolean | number; price: string | number | null } | null;
type Hist = { id: string; name: string; price: number; gateway: string; current_period_end: string | null; started_at: string | null; created_at: string };
const call = async <X,>(name: string, data: Record<string, unknown>) => {
  const d = await fn<any>(name, data);
  if (d?.success === false) throw new Error(d.message || d.error || 'Something went wrong');
  return d as X;
};
const BASE = ['All Aziz Bazar products at reseller price', 'Orders shipped by Aziz Bazar courier', 'Profit wallet, withdraw to bKash / Nagad / bank', 'Fraud checker, reports and support'];
const extras = (p: Plan) => [`${p.landing_page_limit === null ? 'Unlimited' : p.landing_page_limit} landing pages with your own checkout`, 'Ship with your own Pathao / Steadfast / RedX account', 'API key for your own website'];

export default function PlanScreen() {
  const { run, busy, toast } = useAction();
  const [pay, setPay] = useState<Plan | null>(null);
  const [method, setMethod] = useState<'online' | 'balance'>('online');
  const plans = useQuery({ queryKey: ['plans'], queryFn: async () => (await call<{ plans: Plan[] }>('manage-subscriptions', { action: 'plans' })).plans || [] });
  const mine = useQuery({ queryKey: ['subscription'], queryFn: () => call<{ subscription: Sub; plan: Plan | null; grace_days: number }>('manage-subscriptions', { action: 'my_subscription' }) });
  const money = useQuery({ queryKey: ['money'], queryFn: () => rpc<WalletMoney>('reseller_money_summary') });
  const openPayment = usePay();
  const history = useQuery({ queryKey: ['plan-history'], queryFn: () => rpc<Hist[]>('reseller_plan_history') });
  const refresh = async () => { await Promise.all([plans.refetch(), mine.refetch(), money.refetch(), history.refetch()]); };
  if (!plans.data || !mine.data) return <Screen title="Plan & billing" back onRefresh={refresh}>{plans.error || mine.error ? <Failed error={plans.error || mine.error} retry={refresh} /> : <Loading />}</Screen>;

  const sub = mine.data.subscription;
  const cur = mine.data.plan;
  const premium = !!cur?.is_premium && sub?.status === 'active';
  const ends = sub?.current_period_end ?? null;
  const daysLeft = ends ? Math.ceil((parseDay(ends).getTime() - Date.now()) / 864e5) : null;
  const price = (p: Plan) => (sub && sub.plan_id === p.id && sub.price !== null ? Number(sub.price) : Number(p.price));
  const free = plans.data.find((p) => !p.is_premium);
  const wallet = money.data?.wallet ?? 0;
  const running = premium && daysLeft !== null && daysLeft > 0;
  const newEnd = pay ? new Date((running && ends ? parseDay(ends).getTime() : Date.now()) + pay.billing_period_days * 864e5).toISOString() : null;

  const payNow = () => run('pay', async () => {
    if (!pay) return;
    if (method === 'balance') {
      const d = await rpc<{ current_period_end: string }>('reseller_plan_pay_from_balance', { _plan_id: pay.id, _auto_renew: true });
      toast(`Paid from profit — active until ${shortDate(d.current_period_end)}`);
      setPay(null);
      return;
    }
    const back = `${SITE}/reseller?section=subscription`;
    const d = await call<{ payment_url: string; invoice_id?: string }>('uddoktapay', { action: 'subscription_checkout_create', plan_id: pay.id, redirect_url: back, cancel_url: back });
    setPay(null);
    await openPayment(d.payment_url, back);
    if (d.invoice_id) {
      const v = await fn<{ success: boolean; message?: string }>('uddoktapay', { action: 'verify', invoice_id: d.invoice_id });
      toast(v.success ? 'Payment received — your plan is active' : v.message || 'Payment not confirmed yet', !v.success);
    }
  });

  const card = (name: string, amount: string, per: string, list: string[], current: boolean, action?: React.ReactNode, highlight?: boolean) => (
    <Card key={name + per} style={highlight ? { borderWidth: 2, borderColor: C.violet } : undefined}>
      <Row between><T size={18} weight="800">{name}</T>{current && <Badge text="Your plan" tone="violet" />}</Row>
      <T size={28} weight="800">{amount} <T size={13} color={C.muted}>{per}</T></T>
      {list.map((f) => <Row key={f} style={{ alignItems: 'flex-start' }}><Icon name="checkmark-circle" color={C.green} size={18} /><T size={13} style={{ flex: 1 }}>{f}</T></Row>)}
      {action}
    </Card>
  );

  return (
    <Screen title="Plan & billing" back onRefresh={refresh}>
      <Card>
        <Row between><T size={20} weight="800">{cur?.name ?? 'Free'}</T><Badge text={premium ? ((daysLeft ?? 1) > 0 ? 'Active' : 'Grace period') : 'Free'} tone={premium ? ((daysLeft ?? 1) > 0 ? 'green' : 'amber') : 'gray'} /></Row>
        <T size={13} color={C.muted}>{premium && ends ? ((daysLeft ?? 0) > 0 ? `${sub?.auto_renew ? 'Renews' : 'Ends'} ${shortDate(ends)} · ${daysLeft} days left` : `Ended ${shortDate(ends)} — renew within ${mine.data.grace_days} days to keep Premium`) : 'Upgrade to sell with landing pages, your own courier and API.'}</T>
        {premium && (
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: !!sub?.auto_renew }} onPress={() => run('auto', () => call('manage-subscriptions', { action: sub?.auto_renew ? 'cancel_auto_renew' : 'resume_auto_renew' }), 'Saved')} style={s.auto}>
            <View style={{ flex: 1 }}><T weight="700">Auto-renew from profit</T><T size={11} color={C.muted}>Turn off to move to Free when the period ends.</T></View>
            <Icon name={sub?.auto_renew ? 'toggle' : 'toggle-outline'} size={40} color={sub?.auto_renew ? C.green : C.faint} />
          </Pressable>
        )}
      </Card>
      {plans.data.filter((p) => p.is_premium).map((p) => card(p.name, tk(price(p)), p.billing_period_days >= 300 ? '/ year' : p.billing_period_days === 30 ? '/ month' : `/ ${p.billing_period_days} days`,
        ['Everything in Free', ...(p.features.length ? p.features : extras(p))], premium && sub?.plan_id === p.id,
        <Button title={premium && sub?.plan_id === p.id ? 'Renew now' : `Get ${p.name}`} onPress={() => { setMethod(wallet >= price(p) ? 'balance' : 'online'); setPay(p); }} />, true))}
      {free && card(free.name, tk(0), '', free.features.length ? free.features : BASE, !premium)}

      <Card>
        <T weight="700">Payment history</T>
        {!history.data?.length && <T color={C.muted}>No plan payments yet</T>}
        {history.data?.map((h) => (
          <Row key={h.id} between style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
            <View style={{ flex: 1 }}><T weight="600">{h.name}</T><T size={11} color={C.muted}>{shortDate(h.started_at ?? h.created_at)} · {h.gateway === 'balance' ? 'Profit balance' : h.gateway === 'manual' ? 'Given by Aziz Bazar' : 'Online'} · ends {shortDate(h.current_period_end)}</T></View>
            <T weight="800">{h.gateway === 'manual' ? '—' : tk(h.price)}</T>
          </Row>
        ))}
      </Card>

      <Sheet open={!!pay} onClose={() => setPay(null)} title={pay?.name ?? ''}>
        {pay && (
          <>
            <Line label="Price" value={tk(price(pay))} strong />
            {running && <Line label="Unused days carried over" value={`+${daysLeft} days`} />}
            <Line label="Active until" value={shortDate(newEnd)} strong />
            <Row><Chip label={`From profit (${tk(wallet)})`} on={method === 'balance'} onPress={() => wallet >= price(pay) ? setMethod('balance') : toast('Not enough profit balance', true)} /><Chip label="Pay online" on={method === 'online'} onPress={() => setMethod('online')} /></Row>
            <Button title={`Pay ${tk(price(pay))}`} busy={busy === 'pay'} onPress={payNow} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
const s = StyleSheet.create({ auto: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.bg, borderRadius: R.md, padding: 12 } });
