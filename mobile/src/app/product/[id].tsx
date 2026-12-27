import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useProducts } from '@/lib/data';
import { useCart } from '@/lib/cart';
import { related } from '@/lib/catalog';
import { variantLabel } from '@/lib/cartLines';
import { imageUrl } from '@/lib/api';
import { shareImage } from '@/lib/share';
import { stripHtml, tk } from '@/lib/format';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Chip, Empty, Line, Loading, Row, Screen, T, useUi } from '@/ui';
import { Thumb } from '@/ui/parts';

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useProducts();
  const { add, count } = useCart();
  const { toast } = useUi();
  const { width } = useWindowDimensions();
  const [variant, setVariant] = useState<string | null>(null);
  const [photo, setPhoto] = useState(0);
  const [busy, setBusy] = useState(false);
  const p = data?.find((x) => x.id === id);
  const more = useMemo(() => (p && data ? related(p, data) : []), [p, data]);
  if (!data) return <Screen title="Product" back><Loading /></Screen>;
  if (!p) return <Screen title="Product" back><Empty title="This product is no longer available" /></Screen>;

  const chosen = p.variants.find((v) => v.id === variant) ?? p.variants.find((v) => v.stock > 0) ?? p.variants[0];
  const stock = chosen ? chosen.stock : p.total_stock;
  // What the reseller sends to a customer: name, description and the selling price — never their own cost.
  const details = `${p.name_en}\n\n${p.description_en ? stripHtml(p.description_en) + '\n\n' : ''}Price: ${tk(p.suggested_selling_price ?? p.price)}`;
  const put = () => { add(p, chosen?.id); toast('Added to the order'); };
  const photoShare = async () => {
    setBusy(true);
    try { await shareImage(imageUrl(p.images[photo])!); } catch { toast('Could not share the photo', true); } finally { setBusy(false); }
  };

  return (
    <Screen title="Product" back right={count ? <Pressable onPress={() => router.push('/new')} hitSlop={8}><Badge text={`${count} in order`} tone="orange" icon="cart" /></Pressable> : undefined}
      footer={<Row>
        <Button style={{ flex: 1 }} kind="outline" title="Add to order" icon="add" disabled={stock <= 0} onPress={put} />
        <Button style={{ flex: 1 }} title={stock > 0 ? 'Order now' : 'Out of stock'} disabled={stock <= 0} onPress={() => { add(p, chosen?.id); router.push('/new'); }} />
      </Row>}>
      <View style={{ marginHorizontal: -16, marginTop: -16 }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPhoto(Math.round(e.nativeEvent.contentOffset.x / width))}>
          {(p.images.length ? p.images : ['']).map((u, i) => (
            <View key={u || i} style={{ width, height: width, backgroundColor: C.white }}>
              {u ? <Image source={{ uri: imageUrl(u) }} style={{ flex: 1 }} contentFit="contain" cachePolicy="memory-disk" /> : <Thumb size="100%" radius={0} />}
            </View>
          ))}
        </ScrollView>
        {p.images.length > 1 && <View style={s.counter}><T size={12} weight="700" color={C.white}>{photo + 1} / {p.images.length}</T></View>}
      </View>

      <View style={{ gap: 6 }}>
        <T size={19} weight="800">{p.name_en}</T>
        <Row>{p.categories.slice(0, 2).map((c) => <Badge key={c.id} text={c.name} tone="blue" />)}{p.sku ? <Badge text={p.sku} /> : null}</Row>
      </View>

      <Card>
        <Line label="Your price" value={tk(p.reseller_price)} strong color={C.blue} />
        {p.suggested_selling_price !== null && <Line label="Suggested selling price" value={tk(p.suggested_selling_price)} />}
        <Line label="Retail price" value={tk(p.price)} />
        <Line label="Possible profit per piece" value={tk((p.suggested_selling_price ?? p.price) - p.reseller_price)} strong color={C.green} />
        <Line label="Stock" value={stock > 0 ? `${stock} available` : 'Out of stock'} color={stock > 0 ? C.green : C.red} />
      </Card>

      {p.variants.length > 1 && (
        <View style={{ gap: 8 }}>
          <T weight="700">Choose size / colour</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {p.variants.map((v) => <Chip key={v.id} label={v.stock > 0 ? variantLabel(v) : `${variantLabel(v)} (out)`} on={chosen?.id === v.id} onPress={() => setVariant(v.id)} />)}
          </View>
        </View>
      )}

      <Card>
        <T weight="700">Share with a customer</T>
        <Row>
          <Button small kind="outline" icon="share-social-outline" title="Details" onPress={() => Share.share({ message: details })} style={{ flex: 1 }} />
          <Button small kind="outline" icon="copy-outline" title="Copy" onPress={async () => { await Clipboard.setStringAsync(details); toast('Copied'); }} style={{ flex: 1 }} />
          {!!p.images.length && <Button small kind="outline" icon="image-outline" title="Photo" busy={busy} onPress={photoShare} style={{ flex: 1 }} />}
        </Row>
      </Card>

      {!!p.description_en && <Card><T weight="700">Description</T><T color={C.muted} style={{ lineHeight: 21 }}>{stripHtml(p.description_en)}</T></Card>}

      {more.length > 0 && (
        <View style={{ gap: 8 }}>
          <T weight="700">Similar products</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {more.map((m) => (
              <Pressable key={m.id} onPress={() => { setVariant(null); setPhoto(0); router.setParams({ id: m.id }); }} style={s.related}>
                <Thumb uri={m.images[0]} size={110} />
                <T size={12} lines={2}>{m.name_en}</T>
                <T size={13} weight="800" color={C.blue}>{tk(m.reseller_price)}</T>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  counter: { position: 'absolute', right: 12, bottom: 12, backgroundColor: '#0E153099', borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 4 },
  related: { width: 126, gap: 4, backgroundColor: C.white, borderRadius: R.md, padding: 8, borderWidth: 1, borderColor: C.line },
});
