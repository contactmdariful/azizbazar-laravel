import { useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { db, SITE } from '@/lib/api';
import { MAX_QTY, useCart } from '@/lib/cart';
import { day, taka } from '@/lib/format';
import { isBogoActive, tiersOf, unitPrice } from '@/lib/rules';
import { colorsOf, stockOf, useProduct, useProducts, useReviews, useSettings } from '@/lib/shop';
import { Badge, Button, Card, Empty, Failed, Field, Icon, Line, Loading, Row, Screen, Sheet, T, useUi } from '@/ui';
import { Description, Photo, ProductCard, off, useCardWidth } from '@/ui/shop';
import { Faq, Highlights, OfferTimer, PurchaseInfo, CrossSell } from '@/ui/extras';
import { C, R } from '@/ui/theme';

const Stars = ({ value, size = 14, onPick }: { value: number; size?: number; onPick?: (n: number) => void }) => (
  <Row gap={3}>{[1, 2, 3, 4, 5].map((n) => (
    <Pressable key={n} disabled={!onPick} accessibilityLabel={`${n} star`} hitSlop={onPick ? 6 : 0} onPress={() => onPick?.(n)}>
      <Icon name={n <= Math.round(value) ? 'star' : 'star-outline'} size={size} color={C.orange} />
    </Pressable>
  ))}</Row>
);

function Reviews({ productId }: { productId: string }) {
  const { data } = useReviews(productId);
  const { toast } = useUi();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const list = data ?? [];
  const average = list.length ? list.reduce((n, r) => n + r.rating, 0) / list.length : 0;
  const send = async () => {
    if (!rating || name.trim().length < 2) return toast('রেটিং এবং আপনার নাম দিন', true);
    setBusy(true);
    try {
      await db({ table: 'product_reviews', action: 'insert', values: [{ product_id: productId, customer_name: name.trim(), rating, review_text: text.trim() || null }] });
      setOpen(false); setRating(0); setText('');
      toast('রিভিউ জমা হয়েছে। অনুমোদনের পর দেখা যাবে।');
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  return (
    <Card>
      <Row between>
        <T size={16} weight="800">রিভিউ</T>
        {list.length > 0 && <Row gap={6}><Stars value={average} /><T size={12} color={C.muted}>{`(${list.length})`}</T></Row>}
      </Row>
      {!list.length && <T color={C.muted}>এখনো কোনো রিভিউ নেই।</T>}
      {list.slice(0, 5).map((r) => (
        <View key={r.id} style={{ gap: 3, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
          <Row between><T weight="700">{r.customer_name}</T><T size={11} color={C.faint}>{day(r.created_at)}</T></Row>
          <Stars value={r.rating} size={12} />
          {!!r.review_text && <T size={13} color={C.muted}>{r.review_text}</T>}
        </View>
      ))}
      <Button small kind="outline" title="রিভিউ লিখুন" icon="create-outline" onPress={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title="আপনার মতামত">
        <Stars value={rating} size={34} onPick={setRating} />
        <Field label="আপনার নাম" value={name} onChangeText={setName} maxLength={80} />
        <Field label="মন্তব্য" value={text} onChangeText={setText} multiline maxLength={1000} />
        <Button title="জমা দিন" busy={busy} onPress={send} />
      </Sheet>
    </Card>
  );
}

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useProduct(String(slug));
  const all = useProducts();
  const settings = useSettings();
  const cache = useQueryClient();
  const cart = useCart();
  const { toast } = useUi();
  const { width } = useWindowDimensions();
  const card = useCardWidth();
  const [photo, setPhoto] = useState(0);
  const [color, setColor] = useState<string>();
  const [qty, setQty] = useState(1);
  const p = query.data;

  if (query.isLoading) return <Screen title="" back><Loading /></Screen>;
  if (query.isError && !p) return <Screen title="" back><Failed error={query.error} retry={() => query.refetch()} /></Screen>;
  if (!p) return <Screen title="" back><Empty title="পণ্যটি পাওয়া যায়নি" action={<Button small title="শপে ফিরুন" onPress={() => router.replace('/shop')} />} /></Screen>;

  const colors = colorsOf(p);
  const stock = stockOf(p, color);
  const soldOut = stockOf(p) === 0;
  const tiers = tiersOf(p.quantity_tiers);
  const unit = unitPrice(p.price, tiers, qty);
  const free = isBogoActive(p) ? all.data?.find((x) => x.id === p.bogo_free_product_id) : undefined;
  const related = (all.data ?? []).filter((x) => x.id !== p.id && x.categoryIds.some((c) => p.categoryIds.includes(c))).slice(0, 8);
  const images = p.images.length ? p.images : [''];

  const add = (buy: boolean) => {
    if (colors.length && !color) return toast('একটি রঙ বাছাই করুন', true);
    cart.add({ productId: p.id, slug: p.slug, name: p.name_en, base: p.price, price: p.price, qty, color, image: p.images[0], tiers });
    if (buy) router.push('/checkout'); else toast('কার্টে যোগ হয়েছে');
  };

  return (
    <Screen title="" back
      right={<Row gap={16}>
        <Pressable accessibilityLabel="Share" hitSlop={10} onPress={() => void Share.share({ message: `${p.name_en}\n${SITE}/product/${p.slug}` })}><Icon name="share-social-outline" size={22} /></Pressable>
        <Pressable accessibilityLabel="Open cart" hitSlop={10} onPress={() => router.push('/cart')}><Icon name="cart-outline" size={24} />{cart.count > 0 && <View style={{ position: 'absolute', top: -6, right: -8, backgroundColor: C.orange, borderRadius: 9, minWidth: 18, alignItems: 'center', paddingHorizontal: 4 }}><T size={10} weight="800" color={C.white}>{cart.count}</T></View>}</Pressable>
      </Row>}
      onRefresh={() => { void cache.invalidateQueries({ queryKey: ['reviews', p.id] }); return query.refetch(); }}
      footer={soldOut ? <Button title="স্টক শেষ" disabled onPress={() => {}} /> : (
        <Row gap={10}>
          <Button testID="product-add" kind="outline" title="কার্টে রাখুন" icon="cart-outline" onPress={() => add(false)} style={{ flex: 1 }} />
          <Button title="এখনই অর্ডার করুন" onPress={() => add(true)} style={{ flex: 1 }} />
        </Row>
      )}>
      <View style={{ marginHorizontal: -16, marginTop: -16, backgroundColor: C.white }}>
        <FlatList data={images} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(u, i) => `${i}${u}`}
          onScroll={(e) => setPhoto(Math.round(e.nativeEvent.contentOffset.x / width))} scrollEventThrottle={50}
          renderItem={({ item }) => <Photo uri={item || undefined} contain style={{ width, height: width }} />} />
        {images.length > 1 && <View style={{ position: 'absolute', right: 12, bottom: 12, backgroundColor: '#0E153099', borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 4 }}><T size={12} weight="700" color={C.white}>{`${photo + 1}/${images.length}`}</T></View>}
      </View>

      <Card>
        <T size={18} weight="800">{p.name_en}</T>
        <Row gap={10} style={{ alignItems: 'flex-end' }}>
          <T size={28} weight="800" color={C.orange}>{taka(p.price)}</T>
          {off(p) > 0 && <><T size={15} color={C.faint} style={{ textDecorationLine: 'line-through', marginBottom: 4 }}>{taka(p.compare_price)}</T><View style={{ marginBottom: 4 }}><Badge tone="green" text={`${taka(p.compare_price! - p.price)} সাশ্রয়`} /></View></>}
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Badge tone={soldOut ? 'red' : 'green'} icon={soldOut ? 'close-circle' : 'checkmark-circle'} text={soldOut ? 'স্টক শেষ' : 'স্টকে আছে'} />
          {p.free_delivery && <Badge tone="blue" icon="bicycle" text="ফ্রি ডেলিভারি" />}
          <Badge tone="gray" icon="cash-outline" text="ক্যাশ অন ডেলিভারি" />
        </Row>
      </Card>

      <Highlights product={p} />
      <OfferTimer endsAt={p.offer_ends_at} />
      {p.free_delivery && (
        <Card style={{ borderColor: C.green }}>
          <Row gap={10}><Icon name="bicycle" size={24} color={C.green} /><View style={{ flex: 1 }}><T size={16} weight="800" color={C.green}>ফ্রি ডেলিভারি!</T><T size={12} color={C.muted}>সারা বাংলাদেশে কোনো ডেলিভারি চার্জ নেই</T></View></Row>
        </Card>
      )}
      <PurchaseInfo info={settings.data?.purchase_info} />

      {free && (
        <Card onPress={() => router.push(`/product/${free.slug}`)} style={{ borderColor: C.orange }}>
          <Row gap={12}>
            <Photo uri={free.images[0]} style={{ width: 60, height: 60, borderRadius: R.sm }} />
            <View style={{ flex: 1, gap: 3 }}><T weight="800" color={C.orange}>সাথে ফ্রি পাচ্ছেন</T><T size={13} lines={2}>{free.name_en}</T></View>
          </Row>
        </Card>
      )}

      {!soldOut && (
        <Card>
          {colors.length > 0 && (
            <>
              <T weight="700">{color ? `রঙ: ${color}` : 'রঙ বাছাই করুন'}</T>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                {colors.map((c) => {
                  const gone = stockOf(p, c.name) === 0;
                  return (
                    <Pressable key={c.name} accessibilityRole="button" accessibilityState={{ selected: color === c.name, disabled: gone }} disabled={gone} onPress={() => setColor(c.name)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 40, borderRadius: R.sm, borderWidth: 2, borderColor: color === c.name ? C.blue : C.line, opacity: gone ? 0.4 : 1 }}>
                      {!!c.hex && <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: c.hex, borderWidth: 1, borderColor: C.line }} />}
                      <T size={13} weight="600">{c.name}</T>
                    </Pressable>
                  );
                })}
              </Row>
            </>
          )}
          <Row between>
            <T weight="700">পরিমাণ</T>
            <Row gap={16}>
              <Pressable accessibilityLabel="Less" onPress={() => setQty(Math.max(1, qty - 1))} style={step}><Icon name="remove" /></Pressable>
              <T size={17} weight="800">{qty}</T>
              <Pressable accessibilityLabel="More" onPress={() => setQty(Math.min(MAX_QTY, Math.max(1, stock), qty + 1))} style={step}><Icon name="add" /></Pressable>
            </Row>
          </Row>
          {tiers.map((t) => <Line key={t.qty} label={`${t.qty}টি বা বেশি নিলে প্রতিটি`} value={taka(t.price)} color={qty >= t.qty ? C.green : undefined} />)}
          {qty > 1 && <Line strong label="মোট" value={taka(unit * qty)} />}
        </Card>
      )}

      {!!p.description && <Card><T size={16} weight="800">পণ্যের বিবরণ</T><Description source={p.description} /></Card>}
      {p.specs.length > 0 && <Card><T size={16} weight="800">স্পেসিফিকেশন</T>{p.specs.map((s, i) => <Line key={i} label={s.spec_key} value={s.spec_value} />)}</Card>}
      {!!p.video_url && <Button kind="outline" title="ভিডিও দেখুন" icon="play-circle-outline" onPress={() => void Linking.openURL(p.video_url!)} />}
      <Faq product={p} />
      <CrossSell ids={p.cross_sell_ids} all={all.data ?? []} />
      <Reviews productId={p.id} />
      {related.length > 0 && (
        <View style={{ gap: 10 }}>
          <T size={18} weight="800">আরও দেখুন</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingBottom: 4 }}>
            {related.map((x) => <ProductCard key={x.id} p={x} width={Math.floor(card.width * 0.92)} />)}
          </ScrollView>
        </View>
      )}
    </Screen>
  );
}

const step = { width: 36, height: 36, borderRadius: 12, backgroundColor: C.bg, alignItems: 'center' as const, justifyContent: 'center' as const };
