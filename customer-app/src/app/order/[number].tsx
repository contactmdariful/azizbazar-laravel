import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fn } from '@/lib/api';
import { day, statusOf, stepOf, STEPS, taka } from '@/lib/format';
import { findOrder } from '@/lib/myOrders';
import { PAY_CANCEL, PAY_RETURN, paymentUrl } from '@/lib/order';
import { useContact } from '@/lib/shop';
import { Badge, Button, Card, Empty, Failed, Icon, Line, Loading, Row, Screen, T, useUi } from '@/ui';
import { usePay } from '@/ui/PayScreen';
import { contactLinks } from '@/ui/contact';
import { Photo } from '@/ui/shop';
import { C, R } from '@/ui/theme';

export default function OrderScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const query = useQuery({ queryKey: ['order', number], queryFn: () => findOrder(String(number)), staleTime: 0 });
  const links = contactLinks(useContact().data);
  const pay = usePay();
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);
  const o = query.data;

  if (query.isLoading) return <Screen title="অর্ডার" back><Loading /></Screen>;
  if (query.isError && !o) return <Screen title="অর্ডার" back><Failed error={query.error} retry={() => query.refetch()} /></Screen>;
  if (!o) return <Screen title="অর্ডার" back><Empty title="অর্ডারটি পাওয়া যায়নি" /></Screen>;

  const step = stepOf(o.status);
  const due = o.advance_payment_status === 'pending' && !['cancelled', 'returned', 'delivered'].includes(o.status) ? Number(o.advance_payment_amount) || 0 : 0;
  const payNow = async () => {
    setBusy(true);
    try {
      const back = await pay(await paymentUrl(o.id, due, o.customer_name, o.customer_phone), [PAY_RETURN, PAY_CANCEL]);
      const invoice = back?.startsWith(PAY_RETURN) ? /[?&]invoice_id=([^&#]+)/.exec(back)?.[1] : undefined;
      if (invoice) await fn('uddoktapay', { action: 'verify', invoice_id: decodeURIComponent(invoice) });
      await query.refetch();
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };

  return (
    <Screen title={o.order_number} back onRefresh={() => query.refetch()} footer={due > 0 ? <Button title={`অগ্রিম ${taka(due)} পেমেন্ট করুন`} icon="card-outline" busy={busy} onPress={payNow} /> : undefined}>
      <Card>
        <Row between><T size={12} color={C.muted}>{day(o.created_at)}</T><Badge tone={statusOf(o.status).tone} text={statusOf(o.status).label} /></Row>
        {step >= 0 && STEPS.map((s, i) => (
          <Row key={s} gap={12}>
            <Icon name={i <= step ? 'checkmark-circle' : 'ellipse-outline'} color={i <= step ? C.green : C.faint} />
            <T weight={i === step ? '800' : '400'} color={i <= step ? C.ink : C.faint}>{statusOf(s).label}</T>
          </Row>
        ))}
      </Card>
      <Card>
        {o.items.map((i) => (
          <Row key={i.id} gap={10}>
            <Photo uri={i.image_url ?? undefined} style={{ width: 52, height: 52, borderRadius: R.sm }} />
            <View style={{ flex: 1 }}><T size={13} lines={2}>{i.product_name}</T><T size={12} color={C.muted}>{`${i.color ? `${i.color} · ` : ''}${i.quantity} × ${taka(i.product_price)}`}</T></View>
            <T weight="700">{taka(i.total)}</T>
          </Row>
        ))}
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Line label="সাবটোটাল" value={taka(o.subtotal)} />
        <Line label="ডেলিভারি চার্জ" value={taka(o.shipping_cost)} />
        {Number(o.discount_amount) > 0 && <Line label="কুপন ছাড়" value={`−${taka(o.discount_amount)}`} />}
        <Line strong label="মোট" value={taka(o.total)} />
      </Card>
      <Card><T weight="800">ডেলিভারি ঠিকানা</T><T>{o.customer_name}</T><T color={C.muted}>{o.customer_phone}</T><T color={C.muted}>{o.customer_address}</T></Card>
      <Row gap={10}>
        {links.call && <Button style={{ flex: 1 }} kind="outline" title="কল করুন" icon="call-outline" onPress={links.call} />}
        {links.whatsapp && <Button style={{ flex: 1 }} kind="outline" title="WhatsApp" icon="logo-whatsapp" onPress={() => links.whatsapp!(`অর্ডার ${o.order_number} নিয়ে জানতে চাই।`)} />}
      </Row>
    </Screen>
  );
}
