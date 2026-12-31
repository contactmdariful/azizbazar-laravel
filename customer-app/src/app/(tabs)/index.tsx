import { useEffect, useRef, useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SITE } from '@/lib/api';
import { branchIds, type Category } from '@/lib/rules';
import { useBanners, useCategories, useProducts, useSettings, type Product } from '@/lib/shop';
import { Failed, Loading, Row, Screen, T } from '@/ui';
import { Grid, Photo, ProductCard, SearchButton, useCardWidth } from '@/ui/shop';
import { C, R } from '@/ui/theme';

/** A banner or category link from the website, opened as the matching app screen. */
export function openLink(link?: string | null) {
  if (!link) return;
  const path = link.replace(/^https?:\/\/(www\.)?azizbazar\.com/i, '');
  const product = /^\/product\/([^/?#]+)/.exec(path);
  const category = /^\/shop\?.*category=([^&#]+)/.exec(path);
  if (product) router.push(`/product/${product[1]}`);
  else if (category) router.push({ pathname: '/shop', params: { category: decodeURIComponent(category[1]) } });
  else if (path.startsWith('/shop')) router.push('/shop');
  else void Linking.openURL(/^https?:/i.test(path) ? path : `${SITE}${path.startsWith('/') ? '' : '/'}${path}`);
}

function Banners() {
  const { data } = useBanners();
  const { width } = useWindowDimensions();
  const w = width - 32;
  const list = useRef<FlatList>(null);
  const [at, setAt] = useState(0);
  const count = data?.length ?? 0;
  useEffect(() => {
    if (count < 2) return;
    const t = setTimeout(() => list.current?.scrollToOffset({ offset: ((at + 1) % count) * w, animated: true }), 4500);
    return () => clearTimeout(t);
  }, [at, count, w]);
  if (!count) return null;
  return (
    <View style={{ gap: 8 }}>
      <FlatList ref={list} data={data} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={(b) => b.id} style={{ borderRadius: R.lg }}
        onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / w))} scrollEventThrottle={100}
        renderItem={({ item }) => (
          <Pressable accessibilityLabel={item.title_en || 'Offer'} onPress={() => openLink(item.link_url)} style={{ width: w }}>
            <Photo uri={item.image_url} style={{ width: w, aspectRatio: 15 / 8, borderRadius: R.lg }} />
          </Pressable>
        )} />
      {count > 1 && <Row gap={6} style={{ justifyContent: 'center' }}>{data!.map((b, i) => <View key={b.id} style={{ width: i === at ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === at ? C.blue : C.line }} />)}</Row>}
    </View>
  );
}

function Shelf({ title, products, onAll }: { title: string; products: Product[]; onAll: () => void }) {
  const { width } = useCardWidth();
  if (!products.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <Row between>
        <T size={18} weight="800" style={{ flex: 1 }} lines={1}>{title}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={`All of ${title}`} hitSlop={10} onPress={onAll}><T size={13} weight="800" color={C.blue}>সব দেখুন</T></Pressable>
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingBottom: 4 }}>
        {products.map((p) => <ProductCard key={p.id} p={p} width={Math.floor(width * 0.92)} />)}
      </ScrollView>
    </View>
  );
}

export default function Home() {
  const products = useProducts();
  const categories = useCategories();
  const banners = useBanners();
  const settings = useSettings();
  const notice = settings.data?.announcement_bar;
  const all = products.data ?? [];
  const cats: Category[] = categories.data ?? [];
  const roots = cats.filter((c) => !c.parent_id);
  const groups = roots.map((c) => { const ids = branchIds(cats, c.id); return { c, list: all.filter((p) => p.categoryIds.some((id) => ids.has(id))) }; }).filter((g) => g.list.length);
  const featured = all.filter((p) => p.is_featured).slice(0, 10);
  const open = (slug?: string) => router.push(slug ? { pathname: '/shop', params: { category: slug } } : '/shop');

  return (
    <Screen onRefresh={() => Promise.all([products.refetch(), categories.refetch(), banners.refetch()])}
      header={
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, gap: 10 }}>
          <Row gap={10}>
            <Image source={require('../../../assets/logo.png')} style={{ width: 40, height: 40 }} />
            <View style={{ flex: 1 }}><T size={20} weight="800" color={C.blueDeep}>Aziz Bazar</T><T size={12} color={C.muted}>সেরা দামে অনলাইন শপিং</T></View>
          </Row>
          {!!notice?.is_active && !!notice.text && (
            <View style={{ backgroundColor: C.blueDeep, borderRadius: R.sm, paddingHorizontal: 12, paddingVertical: 8 }}><T size={12} weight="600" color={C.white} center lines={2}>{notice.text}</T></View>
          )}
          <SearchButton />
        </View>
      }>
      <Banners />
      {groups.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 14, paddingHorizontal: 16 }}>
          {groups.map(({ c, list }) => (
            <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Category ${c.name_en}`} onPress={() => open(c.slug)} style={{ width: 72, alignItems: 'center', gap: 6 }}>
              <Photo uri={c.image_url || list[0].images[0]} style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 2, borderColor: C.white }} />
              <T size={11} weight="600" center lines={2}>{c.name_en}</T>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {products.isLoading && <Loading />}
      {products.isError && !products.data && <Failed error={products.error} retry={() => products.refetch()} />}
      {featured.length > 0 && (
        <View style={{ gap: 10 }}>
          <Row between>
            <T size={18} weight="800">বাছাই করা পণ্য</T>
            <Pressable accessibilityRole="button" accessibilityLabel="All products" hitSlop={10} onPress={() => open()}><T size={13} weight="800" color={C.blue}>সব দেখুন</T></Pressable>
          </Row>
          <Grid products={featured} />
        </View>
      )}
      <Shelf title="নতুন এসেছে" products={all.slice(0, 10)} onAll={() => open()} />
      {groups.map((g) => <Shelf key={g.c.id} title={g.c.name_en} products={g.list.slice(0, 10)} onAll={() => open(g.c.slug)} />)}
    </Screen>
  );
}
