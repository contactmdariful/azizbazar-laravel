import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fn, rpc } from '@/lib/api';
import { useAction } from '@/lib/useAction';
import { shortDate, tk } from '@/lib/format';
import type { WalletMoney } from '@/lib/money';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Chip, Failed, Field, Icon, Line, Loading, Notice, Row, Screen, T, useUi } from '@/ui';

type Status = { use_own_courier: boolean; premium: boolean; default_courier_code: string | null; couriers: { code: string; store_id: string | null; is_active: boolean | number }[]; last_booking: { order_number: string; updated_at: string } | null; money: WalletMoney };
type Test = { ok: boolean; message: string; balance?: number | string | null };
const COURIERS = [
  { code: 'steadfast', label: 'Steadfast', key: 'API key', secret: 'Secret key', store: '', help: 'Steadfast merchant panel → API.' },
  { code: 'pathao', label: 'Pathao', key: 'Client ID', secret: 'Client secret', store: 'Store ID', help: 'Pathao merchant panel → Developers API. Store ID is under Stores.' },
  { code: 'redx', label: 'RedX', key: 'API access token', secret: '', store: 'Pickup store ID', help: 'RedX merchant panel → API. Pickup store ID is under Pickup stores.' },
];
const label = (code: string | null) => COURIERS.find((c) => c.code === code)?.label ?? code ?? '—';
const call = async (data: Record<string, unknown>) => { const d = await fn<any>('manage-resellers', data); if (d?.success === false) throw new Error(d.error || 'Something went wrong'); return d; };
const blank = { api_key: '', api_secret: '', store_id: '' };

export default function Courier() {
  const { run, busy, toast } = useAction();
  const { confirm } = useUi();
  const q = useQuery({ queryKey: ['courier-status'], queryFn: () => rpc<Status>('reseller_courier_status') });
  const [pick, setPick] = useState('steadfast');
  const [form, setForm] = useState(blank);
  const [result, setResult] = useState<Record<string, Test>>({});
  const st = q.data;
  if (!st) return <Screen title="Courier setup" back onRefresh={q.refetch}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />}</Screen>;

  const m = st.money;
  const spec = COURIERS.find((c) => c.code === pick)!;
  const connected = st.couriers.filter((c) => c.is_active);
  const conn = st.couriers.find((c) => c.code === pick);
  const test = async (code: string) => { const t = await rpc<Test>('reseller_courier_test', { _code: code }); setResult((x) => ({ ...x, [code]: t })); toast(t.message, !t.ok); };
  const save = () => run('save', async () => {
    await call({ action: 'courier_credentials_upsert', code: pick, api_key: form.api_key.trim(), api_secret: form.api_secret.trim() || undefined, store_id: form.store_id.trim() || undefined });
    setForm(blank);
    await test(pick);
  });
  const toggle = async (on: boolean) => {
    if (on && !(await confirm({ title: 'Turn on your own courier?', text: 'Each order holds the product cost and packaging from prepaid, your courier collects the cash, and after pickup returns come back to you.', yes: 'Turn on' }))) return;
    await run('toggle', () => call({ action: 'toggle_own_courier', on }), on ? 'Own courier is on for new orders' : 'New orders ship by Aziz Bazar courier');
  };

  return (
    <Screen title="Courier setup" back onRefresh={q.refetch}>
      <T size={13} color={C.muted}>Choose who delivers your orders. It applies to new orders.</T>
      {[{ on: false, title: 'Aziz Bazar courier', text: `We pack, ship and collect cash. Each order holds delivery + packaging (${tk(m.delivery_inside + m.packaging)} Dhaka / ${tk(m.delivery_outside + m.packaging)} outside).`, tag: 'No setup' },
        { on: true, title: 'My own courier', text: 'Your courier account and your cash collection. Each order holds the product cost + packaging.', tag: 'Premium' }].map((o) => (
        <Pressable key={o.title} accessibilityRole="radio" accessibilityState={{ checked: st.use_own_courier === o.on }} onPress={() => {
          if (st.use_own_courier === o.on) return;
          if (o.on && !st.premium) { router.push('/plan'); return; }
          if (o.on && !connected.length) { toast('Connect your courier account below first', true); return; }
          void toggle(o.on);
        }} style={[s.mode, st.use_own_courier === o.on && { borderColor: C.blue }]}>
          <Row between><Row><Icon name={st.use_own_courier === o.on ? 'radio-button-on' : 'radio-button-off'} color={C.blue} /><T weight="800" size={16}>{o.title}</T></Row><Badge text={o.tag} tone={o.on ? 'orange' : 'green'} /></Row>
          <T size={12} color={C.muted}>{o.text}</T>
        </Pressable>
      ))}
      {!st.premium && <Notice tone="amber" title="Your own courier needs Premium" action="See plans" onPress={() => router.push('/plan')} />}

      {st.premium && (
        <Card>
          <T weight="700">Your courier account</T>
          <Row>{COURIERS.map((c) => <Chip key={c.code} label={c.label} on={pick === c.code} onPress={() => { setPick(c.code); setForm(blank); }} />)}</Row>
          {conn && (
            <View style={{ gap: 8 }}>
              <Row between><Badge text={`Connected${conn.store_id ? ` · store ${conn.store_id}` : ''}`} tone="green" icon="checkmark-circle" />{st.default_courier_code === pick && <Badge text="Default" tone="blue" />}</Row>
              <Row>
                <Button small kind="outline" title="Test" busy={busy === 'test'} onPress={() => run('test', () => test(pick))} style={{ flex: 1 }} />
                {st.default_courier_code !== pick && <Button small kind="outline" title="Make default" busy={busy === 'default'} onPress={() => run('default', () => rpc('reseller_set_default_courier', { _code: pick }), `${label(pick)} is now default`)} style={{ flex: 1 }} />}
                <Button small kind="danger" title="Remove" onPress={async () => { if (await confirm({ title: `Remove ${label(pick)}?`, yes: 'Remove', danger: true })) await run('remove', () => call({ action: 'courier_credentials_delete', code: pick }), 'Removed'); }} />
              </Row>
            </View>
          )}
          {result[pick] && <T size={13} weight="700" color={result[pick].ok ? C.green : C.red}>{result[pick].message}{result[pick].balance != null ? ` — courier balance ${tk(result[pick].balance)}` : ''}</T>}
          <Field label={spec.key} value={form.api_key} onChangeText={(v) => setForm({ ...form, api_key: v })} autoCapitalize="none" autoCorrect={false} />
          {!!spec.secret && <Field label={spec.secret} value={form.api_secret} onChangeText={(v) => setForm({ ...form, api_secret: v })} secureTextEntry autoCapitalize="none" />}
          {!!spec.store && <Field label={spec.store} value={form.store_id} onChangeText={(v) => setForm({ ...form, store_id: v })} autoCapitalize="none" />}
          <T size={12} color={C.muted}>Find these in {spec.help} They are only used to book your parcels.</T>
          <Button title={conn ? 'Replace keys & test' : 'Save & test'} busy={busy === 'save'} disabled={!form.api_key.trim()} onPress={save} />
        </Card>
      )}

      <Card>
        <T weight="700">Status</T>
        <Line label="Mode" value={st.use_own_courier ? 'Own courier' : 'Aziz Bazar courier'} strong />
        <Line label="Connected" value={connected.length ? connected.map((c) => label(c.code)).join(', ') : 'None'} />
        <Line label="Last booking" value={st.last_booking ? `${shortDate(st.last_booking.updated_at)} · ${st.last_booking.order_number}` : '—'} />
        <Line label="Prepaid" value={tk(m.prepaid)} />
        <T size={12} color={C.muted}>If Premium ends, new orders ship by Aziz Bazar courier automatically.</T>
      </Card>
    </Screen>
  );
}
const s = StyleSheet.create({ mode: { backgroundColor: C.white, borderRadius: R.lg, borderWidth: 2, borderColor: C.line, padding: 14, gap: 6 } });
