/** Shop pieces: product card and grid, the description renderer and the top search bar. */
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { imageUrl } from '@/lib/api';
import { taka } from '@/lib/format';
import { blocksOf } from '@/lib/html';
import { useCart } from '@/lib/cart';
import { isBogoActive, tiersOf } from '@/lib/rules';
import { colorsOf, stockOf, type Product } from '@/lib/shop';
import { Button, Icon, Row, Sheet, T, useUi } from '@/ui';
import { C, R, shadow } from './theme';

export const off = (p: { price: number; compare_price?: number | null }) => (p.compare_price && p.compare_price > p.price ? Math.round(((p.compare_price - p.price) / p.compare_price) * 100) : 0);

export function Photo({ uri, style, contain }: { uri?: string; style?: any; contain?: boolean }) {
  return uri
    ? <Image source={{ uri: imageUrl(uri) }} style={style} contentFit={contain ? 'contain' : 'cover'} transition={150} recyclingKey={uri} />
    : <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }]}><Icon name="image-outline" size={28} color={C.faint} /></View>;
}

export const ProductCard = memo(function ProductCard({ p, width }: { p: Product; width: number }) {
  const sold = stockOf(p) === 0;
  const cart = useCart();
  const { toast } = useUi();
  const [pick, setPick] = useState<'cart' | 'buy'>();
  const colors = colorsOf(p).filter((c) => stockOf(p, c.name) !== 0);
  const open = () => router.push(`/product/${p.slug}`);
  const add = (buy: boolean, color?: string) => {
    cart.add({ productId: p.id, slug: p.slug, name: p.name_en, base: p.price, price: p.price, qty: 1, color, image: p.images[0], tiers: tiersOf(p.quantity_tiers) });
    setPick(undefined);
    if (buy) router.push('/checkout'); else toast('কার্টে যোগ হয়েছে');
  };
  // Like the website: with more than one colour the customer chooses first.
  const choose = (buy: boolean) => (colors.length > 1 ? setPick(buy ? 'buy' : 'cart') : add(buy, colors[0]?.name));
  return (
    <View style={[s.card, { width }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={p.name_en} onPress={open} style={({ pressed }) => [{ flexGrow: 1 }, pressed && { opacity: 0.85 }]}>
        <View>
          <Photo uri={p.images[0]} style={{ width: '100%', aspectRatio: 1 }} />
          {off(p) > 0 && <View style={s.off}><T size={11} weight="800" color={C.white}>{`${off(p)}% ছাড়`}</T></View>}
          {sold && <View style={s.sold}><T size={12} weight="800" color={C.white}>স্টক শেষ</T></View>}
        </View>
        <View style={{ padding: 10, paddingBottom: 8, gap: 4 }}>
          <T size={13} weight="600" lines={2} style={{ minHeight: 36 }}>{p.name_en}</T>
          <Row gap={6}>
            <T size={16} weight="800" color={C.orange}>{taka(p.price)}</T>
            {off(p) > 0 && <T size={12} color={C.faint} style={{ textDecorationLine: 'line-through' }}>{taka(p.compare_price)}</T>}
          </Row>
          <T size={11} weight="700" color={C.green}>{off(p) > 0 ? `সাশ্রয় ${taka(p.compare_price! - p.price)}` : ' '}</T>
          {(p.free_delivery || isBogoActive(p)) && <T size={11} weight="700" color={C.green}>{isBogoActive(p) ? 'একটি কিনলে একটি ফ্রি' : 'ফ্রি ডেলিভারি'}</T>}
        </View>
      </Pressable>
      <View style={{ paddingHorizontal: 8, paddingBottom: 8, gap: 6 }}>
        <Button small kind="outline" title="কার্টে রাখুন" icon="cart-outline" disabled={sold} onPress={() => choose(false)} />
        <Button small title="এখনই অর্ডার করুন" disabled={sold} onPress={() => choose(true)} />
      </View>
      {pick && (
        <Sheet open onClose={() => setPick(undefined)} title="রঙ বাছাই করুন">
          {colors.map((c) => <Button key={c.name} kind="outline" title={c.name} onPress={() => add(pick === 'buy', c.name)} />)}
        </Sheet>
      )}
    </View>
  );
});

/** Two cards in a row (three or four on wide screens). */
export function useCardWidth(gap = 12, pad = 16) {
  const { width } = useWindowDimensions();
  const columns = width >= 900 ? 4 : width >= 600 ? 3 : 2;
  return { columns, width: Math.floor((width - pad * 2 - gap * (columns - 1)) / columns) };
}

export function Grid({ products }: { products: Product[] }) {
  const { width } = useCardWidth();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{products.map((p) => <ProductCard key={p.id} p={p} width={width} />)}</View>;
}

export const SearchButton = () => (
  <Pressable accessibilityRole="search" accessibilityLabel="Search products" onPress={() => router.push({ pathname: '/shop', params: { focus: String(Date.now()) } })} style={s.search}>
    <Icon name="search" size={18} color={C.faint} />
    <T color={C.faint}>পণ্য খুঁজুন…</T>
  </Pressable>
);

function Picture({ src }: { src: string }) {
  const [ratio, setRatio] = useState(1);
  return <Image source={{ uri: imageUrl(src) }} style={{ width: '100%', aspectRatio: ratio, borderRadius: R.sm }} contentFit="contain"
    onLoad={(e) => { if (e.source.width && e.source.height) setRatio(e.source.width / e.source.height); }} />;
}

export function Description({ source }: { source: string }) {
  return (
    <View style={{ gap: 10 }}>
      {blocksOf(source).map((b, i) => b.type === 'img' ? <Picture key={i} src={b.src} />
        : b.type === 'h' ? <T key={i} size={15} weight="800">{b.text}</T>
        : b.type === 'li' ? <Row key={i} style={{ alignItems: 'flex-start' }}><View style={s.dot} /><T size={14} style={{ flex: 1, lineHeight: 22 }}>{b.text}</T></Row>
        : <T key={i} size={14} style={{ lineHeight: 22 }}>{b.text}</T>)}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.line, ...shadow },
  off: { position: 'absolute', top: 8, left: 8, backgroundColor: C.orange, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 3 },
  sold: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#0E1530B3', alignItems: 'center', paddingVertical: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 16, height: 44 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.orange, marginTop: 8 },
});
