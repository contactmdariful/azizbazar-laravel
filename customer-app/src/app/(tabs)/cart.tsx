import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useCart } from '@/lib/cart';
import { taka } from '@/lib/format';
import { Button, Card, Empty, Icon, Line, Row, Screen, T } from '@/ui';
import { Photo } from '@/ui/shop';
import { C, R } from '@/ui/theme';

export default function CartScreen() {
  const { lines, subtotal, setQty } = useCart();
  return (
    <Screen title="আমার কার্ট" footer={lines.length ? <Button title={`অর্ডার করুন · ${taka(subtotal)}`} icon="arrow-forward" onPress={() => router.push('/checkout')} /> : undefined}>
      {!lines.length && <Empty icon="cart-outline" title="কার্ট খালি" text="পছন্দের পণ্য কার্টে যোগ করুন।" action={<Button small title="শপিং করুন" onPress={() => router.push('/shop')} />} />}
      {lines.map((l) => (
        <Card key={`${l.productId}-${l.color}`}>
          <Row gap={12} style={{ alignItems: 'flex-start' }}>
            <Pressable accessibilityLabel={`View ${l.name}`} onPress={() => router.push(`/product/${l.slug}`)}><Photo uri={l.image} style={{ width: 76, height: 76, borderRadius: R.sm }} /></Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              <T weight="700" lines={2}>{l.name}</T>
              {!!l.color && <T size={12} color={C.muted}>{`রঙ: ${l.color}`}</T>}
              <T size={15} weight="800" color={C.orange}>{taka(l.price * l.qty)}</T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Remove" hitSlop={10} onPress={() => setQty(l.productId, l.color, 0)}><Icon name="trash-outline" size={20} color={C.red} /></Pressable>
          </Row>
          <Row between>
            <T size={12} color={C.muted}>{`প্রতিটি ${taka(l.price)}`}</T>
            <Row gap={14}>
              <Pressable accessibilityLabel="Less" onPress={() => setQty(l.productId, l.color, Math.max(1, l.qty - 1))} style={step}><Icon name="remove" size={18} /></Pressable>
              <T size={16} weight="800">{l.qty}</T>
              <Pressable accessibilityLabel="More" onPress={() => setQty(l.productId, l.color, l.qty + 1)} style={step}><Icon name="add" size={18} /></Pressable>
            </Row>
          </Row>
        </Card>
      ))}
      {lines.length > 0 && <Card><Line strong label="সাবটোটাল" value={taka(subtotal)} /><T size={12} color={C.muted}>ডেলিভারি চার্জ পরের ধাপে যোগ হবে।</T></Card>}
    </Screen>
  );
}
const step = { width: 32, height: 32, borderRadius: 10, backgroundColor: C.bg, alignItems: 'center' as const, justifyContent: 'center' as const };
