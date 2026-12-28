import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useHome } from '@/lib/data';
import { useAuth } from '@/auth/AuthProvider';
import { dhakaHour, pct, shortDate, tk } from '@/lib/format';
import { C, R, type ToneName } from '@/ui/theme';
import { Badge, Card, Failed, Icon, IconTile, Loading, Notice, Row, Screen, T, type IconName } from '@/ui';
import { CopyId, ORDER_STATUS } from '@/ui/parts';

const Money = ({ shown, value, size = 16 }: { shown: boolean; value: number; size?: number }) => <T size={size} weight="800" color={C.white}>{shown ? tk(value) : '৳ ••••'}</T>;

export default function HomeScreen() {
  const { data: h, error, refetch } = useHome();
  const { me } = useAuth();
  // Balances stay hidden until tapped, then hide again after 10 seconds.
  const [shown, setShown] = useState(false);
  const [timer, setTimer] = useState<ReturnType<typeof setTimeout>>();
  const reveal = () => { clearTimeout(timer); if (!shown) setTimer(setTimeout(() => setShown(false), 10_000)); setShown(!shown); };

  const hour = dhakaHour();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const header = (
    <Row between style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
      <View style={{ flex: 1 }}>
        <T size={13} color={C.muted}>{greet}</T>
        <T size={20} weight="800" lines={1}>{h?.business_name || me?.business_name}</T>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={() => router.push('/account')} style={s.avatar}><T color={C.white} weight="800" size={17}>{(me?.full_name || 'R').slice(0, 1).toUpperCase()}</T></Pressable>
    </Row>
  );
  if (!h) return <Screen header={header} onRefresh={refetch}>{error ? <Failed error={error} retry={refetch} /> : <Loading />}</Screen>;
  const m = h.money;
  const actions: { label: string; icon: IconName; to: Href }[] = [
    { label: 'Top up', icon: 'arrow-down-circle-outline', to: '/wallet' }, { label: 'Withdraw', icon: 'arrow-up-circle-outline', to: '/wallet' },
    { label: 'Website orders', icon: 'globe-outline', to: '/website-orders' }, { label: 'History', icon: 'time-outline', to: '/wallet' },
  ];
  const change = (now: number, before: number) => { const c = pct(now, before); return c === null ? undefined : { text: `${c >= 0 ? '+' : ''}${c}%`, tone: (c < 0 ? 'red' : 'green') as ToneName }; };
  const tiles: { label: string; value: string; icon: IconName; tone: ToneName; chip?: { text: string; tone: ToneName } }[] = [
    { label: 'Sales this month', value: tk(h.month.sales), icon: 'trending-up', tone: 'orange', chip: change(h.month.sales, h.month.prev_sales) },
    { label: 'Profit this month', value: tk(h.month.profit), icon: 'cash-outline', tone: 'green', chip: change(h.month.profit, h.month.prev_profit) },
    { label: 'Orders this month', value: String(h.month.orders), icon: 'bag-outline', tone: 'blue' },
    { label: 'Delivered', value: h.month.finished ? `${Math.round((100 * h.month.delivered) / h.month.finished)}%` : '—', icon: 'checkmark-done-outline', tone: 'green' },
    { label: 'Return rate · 90 days', value: h.return_rate_90 === null ? '—' : `${h.return_rate_90}%`, icon: 'return-up-back-outline', tone: (h.return_rate_90 ?? 0) >= 25 ? 'red' : 'violet' },
    { label: h.plan.name || 'Plan', value: h.plan.premium && h.plan.days_left !== null ? `${Math.max(0, h.plan.days_left)} days` : 'Free', icon: 'ribbon-outline', tone: 'violet' },
  ];
  const max = Math.max(1, ...h.series.map((d) => d.sales));

  return (
    <Screen header={header} onRefresh={refetch}>
      <LinearGradient colors={[C.blueDeep, C.blue]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.balance}>
        <Row between>
          <View>
            <T size={12} weight="600" color="#CFE0FF">Total balance</T>
            <Money shown={shown} value={m.prepaid + m.pending + m.wallet} size={30} />
          </View>
          <Pressable accessibilityRole="button" onPress={reveal} style={s.reveal}>
            <Icon name={shown ? 'eye-off-outline' : 'eye-outline'} size={18} color={C.orange} />
            <T size={12} weight="800">{shown ? 'Hide' : 'Show'}</T>
          </Pressable>
        </Row>
        <Row gap={8}>
          {([['Prepaid', m.prepaid], ['Pending profit', m.pending], ['Withdrawable', m.wallet]] as const).map(([l, v]) => (
            <View key={l} style={s.mini}><T size={11} color="#CFE0FF" lines={1}>{l}</T><Money shown={shown} value={v} size={14} /></View>
          ))}
        </Row>
        <Row between style={{ alignItems: 'flex-start' }}>
          {actions.map((a) => (
            <Pressable key={a.label} accessibilityRole="button" onPress={() => router.push(a.to)} style={s.action}>
              <View style={s.actionIcon}><Icon name={a.icon} size={24} color={C.blueDeep} /></View>
              <T size={11} weight="700" color={C.white} center>{a.label}</T>
            </Pressable>
          ))}
        </Row>
      </LinearGradient>

      {h.rules_need_accept && <Notice tone="orange" icon="document-text-outline" title="Read and accept the reseller rules" action="Read" onPress={() => router.push('/rules')} />}
      {m.credit_overdue && <Notice tone="red" icon="alert-circle-outline" title={`Credit ${tk(m.credit_used)} is overdue`} text="New orders are paused until it is repaid." action="Repay" onPress={() => router.push('/wallet')} />}
      {m.orders_covered <= 3 && <Notice tone="amber" icon="wallet-outline" title={m.orders_covered === 0 ? 'Prepaid is empty' : 'Prepaid is low'} text={`Each order holds about ${tk(m.per_order)}.`} action="Top up" onPress={() => router.push('/wallet')} />}
      {h.plan.premium && h.plan.days_left !== null && h.plan.days_left <= 7 && <Notice tone="orange" icon="ribbon-outline" title={h.plan.days_left > 0 ? `${h.plan.name} ends in ${h.plan.days_left} days` : `${h.plan.name} has ended`} action="Manage" onPress={() => router.push('/plan')} />}
      {h.support_reply && <Notice tone="blue" icon="chatbubble-ellipses-outline" title={`Support replied to #T-${h.support_reply.number}`} text={h.support_reply.subject} action="Open" onPress={() => router.push(`/support/${h.support_reply!.id}`)} />}
      {(!h.phone_verified || !h.email_verified) && <Notice tone="amber" icon="shield-outline" title="Verify your phone and email" text="Needed for payouts and account safety." action="Verify" onPress={() => router.push('/account')} />}

      <View style={s.grid}>
        {tiles.map((t) => (
          <Card key={t.label} style={s.tile}>
            <Row between><IconTile name={t.icon} tone={t.tone} size={36} />{t.chip && <Badge text={t.chip.text} tone={t.chip.tone} />}</Row>
            <View><T size={20} weight="800">{t.value}</T><T size={12} weight="600" color={C.muted}>{t.label}</T></View>
          </Card>
        ))}
      </View>

      <Card>
        <T weight="700">Sales, last 14 days</T>
        <View accessibilityLabel="Sales chart for the last 14 days" style={s.chart}>
          {h.series.map((d) => <View key={d.day} style={{ flex: 1, height: `${Math.max(3, (100 * d.sales) / max)}%`, backgroundColor: C.orange, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />)}
        </View>
        <Row between><T size={11} color={C.faint}>{shortDate(h.series[0]?.day)}</T><T size={11} color={C.faint}>Today</T></Row>
      </Card>

      <Card>
        <Row between><T weight="700">Recent orders</T><Pressable hitSlop={10} onPress={() => router.push('/orders')}><T size={13} weight="800" color={C.blue}>All orders</T></Pressable></Row>
        {h.recent_orders.length === 0 && <T color={C.muted}>No orders yet.</T>}
        {h.recent_orders.map((o) => (
          <Row key={o.order_number} between style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
            <View style={{ flex: 1 }}>
              <T weight="700" lines={1}>{o.customer_name}</T>
              <Row gap={8}><T size={12} color={C.muted}>{o.order_number} · {tk(o.sale)}</T><CopyId value={o.order_number} /></Row>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Badge text={ORDER_STATUS[o.status]?.label ?? o.status} tone={ORDER_STATUS[o.status]?.tone ?? 'gray'} />
              <T size={12} weight="700" color={o.status === 'returned' || o.status === 'cancelled' ? C.red : C.green}>{o.status === 'returned' ? 'Reversed' : o.status === 'cancelled' ? '—' : `+${tk(o.profit)}`}</T>
            </View>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}

const s = StyleSheet.create({
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  balance: { borderRadius: 24, padding: 18, gap: 16 },
  reveal: { flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 14, minHeight: 38 },
  mini: { flex: 1, backgroundColor: '#ffffff1F', borderRadius: R.md, padding: 10, gap: 2 },
  action: { flex: 1, alignItems: 'center', gap: 6 },
  actionIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: '45%', padding: 14 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 90 },
});
