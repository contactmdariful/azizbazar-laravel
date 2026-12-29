import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { rpc } from '@/lib/api';
import { localPhone, shortDate, tk } from '@/lib/format';
import { call, whatsapp } from '@/lib/share';
import type { Orders } from '@/lib/types';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Chip, Empty, Failed, Field, Line, Loading, Row, Screen, Sheet, T, useUi } from '@/ui';
import { BUCKETS, CopyId, ORDER_STATUS, Thumb, toneOf } from '@/ui/parts';

const ZONE: Record<string, string> = { inside_dhaka: 'Inside Dhaka', outside_dhaka: 'Outside Dhaka', sub_dhaka: 'Dhaka suburbs' };

export default function OrderScreen() {
  const { id, number } = useLocalSearchParams<{ id: string; number: string }>();
  const qc = useQueryClient();
  const { toast } = useUi();
  const q = useQuery({ queryKey: ['order', id], refetchInterval: 90_000, queryFn: async () => (await rpc<Orders>('reseller_orders', { _status: 'all', _search: number })).rows.find((o) => o.id === id) ?? null });
  const [noting, setNoting] = useState(false);
  const [target, setTarget] = useState<'team' | 'rider'>('team');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const o = q.data;
  if (!o) return <Screen title={number || 'Order'} back onRefresh={q.refetch}>{q.error ? <Failed error={q.error} retry={q.refetch} /> : q.isLoading ? <Loading /> : <Empty title="Order not found" />}</Screen>;
  const phone = localPhone(o.customer_phone);
  const bucket = BUCKETS.find((b) => b.id === o.next.bucket && b.id !== 'all')?.label ?? ORDER_STATUS[o.status]?.label ?? o.status;
  const reversed = o.status === 'returned' || o.money.profit_state === 'void';

  const addNote = async () => {
    setBusy(true);
    try {
      const d = await rpc<{ sent_to_courier: boolean }>('reseller_order_note_add', { _order_id: o.id, _note: text.trim(), _for: target });
      toast(d.sent_to_courier ? 'Note goes to the rider with the parcel' : 'Note sent to Aziz Bazar');
      setNoting(false); setText('');
      qc.invalidateQueries({ queryKey: ['order', id] }); qc.invalidateQueries({ queryKey: ['orders'] });
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };

  return (
    <Screen title={o.order_number} back onRefresh={q.refetch} footer={<Button kind="blue" icon="chatbubble-ellipses-outline" title="Add note" onPress={() => { setTarget('team'); setNoting(true); }} />}>
      <Card>
        <Row between><Badge text={bucket} tone={toneOf(o.next.tone)} /><T size={12} color={C.muted}>{shortDate(o.created_at, true)}</T></Row>
        <T weight="700" size={15}>{o.next.text}</T>
        <Row between><T size={12} color={C.muted}>Order ID</T><Row gap={8}><T weight="800">{o.order_number}</T><CopyId value={o.order_number} /></Row></Row>
        {!!o.courier.name && <Line label="Courier" value={o.courier.name} />}
        {!!o.courier.consignment_id && <Line label="Consignment ID" value={o.courier.consignment_id} />}
        {!!o.courier.tracking_code && <Line label="Tracking" value={o.courier.tracking_code} />}
        {!!o.courier.status && <Line label="Courier status" value={o.courier.status} />}
        {!!o.courier.tracking_code && <Button small kind="outline" icon="copy-outline" title="Copy tracking" onPress={async () => { await Clipboard.setStringAsync(o.courier.tracking_code!); toast('Copied'); }} />}
        {!!o.courier.rider_note && <T size={13} color={C.amber}>Rider: {o.courier.rider_note}</T>}
        {!!o.return_reason && <T size={13} color={C.red}>Return reason: {o.return_reason}</T>}
        {!!o.source?.type && o.source.type !== 'panel' && <Badge tone="violet" icon="globe-outline" text={[o.source.type === 'landing' ? 'Landing page' : o.source.site || 'Website', o.source.number ? `#${o.source.number}` : ''].join(' ').trim()} />}
      </Card>

      <Card>
        <Row between><T weight="800">{o.customer_name}</T>{o.history.orders > 0
          ? <Badge tone={o.history.returned > 0 && o.history.returned >= o.history.delivered ? 'red' : 'green'} text={`${o.history.delivered} delivered · ${o.history.returned} returned`} />
          : <Badge text="New customer" />}</Row>
        <T color={C.muted}>{phone}{o.zone ? ` · ${ZONE[o.zone] ?? o.zone}` : ''}</T>
        <T color={C.muted}>{o.customer_address}</T>
        <Row>
          <Button small kind="outline" icon="call-outline" title="Call" onPress={() => call(phone)} style={{ flex: 1 }} />
          <Button small kind="outline" icon="logo-whatsapp" title="WhatsApp" onPress={() => whatsapp(phone)} style={{ flex: 1 }} />
        </Row>
      </Card>

      <Card>
        <T weight="700">Products</T>
        {o.items.map((i, k) => (
          <Row key={k} gap={10}>
            <Thumb uri={i.image} size={52} />
            <View style={{ flex: 1 }}><T size={13} weight="600">{i.name}</T><T size={12} color={C.muted}>{[i.size, i.color].filter(Boolean).join(' / ')}{i.size || i.color ? ' · ' : ''}× {i.qty}</T></View>
          </Row>
        ))}
      </Card>

      <Card>
        <T weight="700">Money & profit</T>
        <Line label="Customer pays" value={tk(o.money.customer_pays)} strong />
        <Line label="Items" value={tk(o.money.items)} />
        <Line label="Delivery" value={tk(o.money.delivery)} />
        <Line label="Your cost" value={tk(-o.money.cost)} />
        {o.money.packaging > 0 && <Line label="Packaging" value={tk(-o.money.packaging)} />}
        {(o.money.customer_paid ?? 0) > 0 && <><Line label="Customer paid you" value={tk(o.money.customer_paid)} /><Line label="Courier collects" value={tk(o.money.courier_collects)} strong /></>}
        <Line label="Your profit" value={o.status === 'cancelled' ? '—' : tk(o.money.profit)} strong color={reversed ? C.red : C.green} />
        <T size={12} color={C.faint}>{o.status === 'cancelled' ? 'Order cancelled' : reversed ? 'Reversed — order returned' : o.money.profit_state === 'credited' ? 'Added to withdrawable' : o.money.profit_state === 'none' ? 'You collect this money yourself' : 'Pending until delivered'}</T>
        {o.money.held > 0 && <Line label="Held from prepaid" value={tk(o.money.held)} />}
      </Card>

      <Card>
        <T weight="700">Notes</T>
        {o.notes.length === 0 && <T color={C.faint}>No notes yet</T>}
        {o.notes.map((n) => (
          <View key={n.id} style={{ backgroundColor: n.mine ? C.orangeSoft : C.blueSoft, borderRadius: R.md, padding: 10 }}>
            <T size={11} weight="800" color={n.mine ? '#A23F00' : C.blue}>{n.mine ? (n.for_rider ? 'You → rider' : 'You') : 'Aziz Bazar'} · {shortDate(n.created_at, true)}</T>
            <T size={13}>{n.text}</T>
          </View>
        ))}
      </Card>

      <Sheet open={noting} onClose={() => setNoting(false)} title="Add a note">
        <Row>
          <Chip label="For Aziz Bazar team" on={target === 'team'} onPress={() => setTarget('team')} />
          <Chip label="For the rider" on={target === 'rider'} onPress={() => setTarget('rider')} />
        </Row>
        <T size={12} color={C.muted}>{target === 'rider' ? (o.can_rider_note ? 'Not booked yet — the note goes to the courier with the parcel.' : 'Already booked — the team will pass it to the rider.') : 'For changes, questions or problems with this order.'}</T>
        <Field label="Note" multiline maxLength={1000} value={text} onChangeText={setText} />
        <Button title="Send note" busy={busy} disabled={!text.trim()} onPress={addNote} />
      </Sheet>
    </Screen>
  );
}
