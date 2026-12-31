import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { day, statusOf, taka } from '@/lib/format';
import { findOrder, remember, useMyOrders } from '@/lib/myOrders';
import { useSession } from '@/lib/session';
import { Badge, Button, Card, Empty, Failed, Field, Loading, Row, Screen, T, useUi } from '@/ui';
import { Photo } from '@/ui/shop';
import { C, R } from '@/ui/theme';

export default function Orders() {
  const session = useSession();
  const orders = useMyOrders();
  const { toast } = useUi();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  useFocusEffect(useCallback(() => { void orders.refetch(); }, [session?.phone]));

  const track = async () => {
    const n = number.trim().toUpperCase();
    if (!n) return toast('অর্ডার নম্বর লিখুন', true);
    setBusy(true);
    try {
      const o = await findOrder(n);
      if (!o) return toast('এই নম্বরে কোনো অর্ডার পাওয়া যায়নি', true);
      await remember(o.order_number); setNumber(''); router.push(`/order/${o.order_number}`);
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };

  const list = orders.data ?? [];
  return (
    <Screen title="আমার অর্ডার" onRefresh={() => orders.refetch()}>
      {!session && (
        <Card>
          <T weight="700">অর্ডার ট্র্যাক করুন</T>
          <Field testID="track" value={number} onChangeText={setNumber} placeholder="অর্ডার নম্বর (ORD-…)" autoCapitalize="characters" />
          <Button small kind="blue" title="খুঁজুন" busy={busy} onPress={track} />
          <Button small kind="plain" title="লগইন করলে সব অর্ডার দেখবেন" onPress={() => router.push('/login')} />
        </Card>
      )}
      {orders.isLoading && <Loading />}
      {orders.isError && !orders.data && <Failed error={orders.error} retry={() => orders.refetch()} />}
      {orders.data && !list.length && <Empty icon="receipt-outline" title="এখনো কোনো অর্ডার নেই" action={<Button small title="শপিং করুন" onPress={() => router.push('/shop')} />} />}
      {list.map((o) => (
        <Card key={o.id} onPress={() => router.push(`/order/${o.order_number}`)}>
          <Row between>
            <View><T weight="800">{o.order_number}</T><T size={12} color={C.faint}>{day(o.created_at)}</T></View>
            <Badge tone={statusOf(o.status).tone} text={statusOf(o.status).label} />
          </Row>
          <Row gap={10}>
            <Photo uri={o.items[0]?.image_url ?? undefined} style={{ width: 52, height: 52, borderRadius: R.sm }} />
            <View style={{ flex: 1 }}>
              <T size={13} lines={1}>{o.items[0]?.product_name}</T>
              {o.items.length > 1 && <T size={12} color={C.muted}>{`আরও ${o.items.length - 1}টি পণ্য`}</T>}
            </View>
            <T weight="800">{taka(o.total)}</T>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
