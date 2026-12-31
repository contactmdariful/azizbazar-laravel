import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, Keyboard, Pressable, RefreshControl, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { branchIds } from '@/lib/rules';
import { useCategories, useProducts } from '@/lib/shop';
import { Chip, Chips, Empty, Failed, Icon, Loading, Row, Screen, T } from '@/ui';
import { ProductCard, useCardWidth } from '@/ui/shop';
import { C, R } from '@/ui/theme';

const SORTS = [['new', 'নতুন'], ['low', 'কম দাম'], ['high', 'বেশি দাম']] as const;

export default function Shop() {
  const params = useLocalSearchParams<{ category?: string; focus?: string }>();
  const products = useProducts();
  const categories = useCategories();
  const [text, setText] = useState('');
  const [slug, setSlug] = useState('');
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('new');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { columns, width } = useCardWidth();

  useEffect(() => { if (params.category) { setSlug(params.category); setText(''); } }, [params.category]);
  useEffect(() => { if (params.focus) { setSlug(''); setTimeout(() => input.current?.focus(), 250); } }, [params.focus]);

  const cats = categories.data ?? [];
  const current = cats.find((c) => c.slug === slug);
  // The chips show the main categories; under a chosen one, its sub-categories.
  const root = current?.parent_id ? cats.find((c) => c.id === current.parent_id) : current;
  const subs = root ? cats.filter((c) => c.parent_id === root.id) : [];

  const list = useMemo(() => {
    const ids = current ? branchIds(cats, current.id) : null;
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const out = (products.data ?? []).filter((p) => (!ids || p.categoryIds.some((id) => ids.has(id))) && words.every((w) => p.name_en.toLowerCase().includes(w)));
    if (sort !== 'new') out.sort((a, b) => (sort === 'low' ? a.price - b.price : b.price - a.price));
    return out;
  }, [products.data, current, cats, text, sort]);

  return (
    <Screen scroll={false}
      header={
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 10 }}>
          <Row style={{ backgroundColor: C.white, borderRadius: R.pill, paddingHorizontal: 16, height: 46, borderWidth: 1, borderColor: C.line }}>
            <Icon name="search" size={18} color={C.faint} />
            <TextInput ref={input} testID="search" accessibilityLabel="search" value={text} onChangeText={setText} placeholder="পণ্য খুঁজুন…" placeholderTextColor={C.faint} returnKeyType="search" style={{ flex: 1, fontSize: 15, color: C.ink }} />
            {!!text && <Pressable accessibilityLabel="Clear search" hitSlop={10} onPress={() => { setText(''); Keyboard.dismiss(); }}><Icon name="close-circle" size={18} color={C.faint} /></Pressable>}
          </Row>
          <Chips>
            <Chip label="সব" on={!current} onPress={() => setSlug('')} />
            {cats.filter((c) => !c.parent_id).map((c) => <Chip key={c.id} label={c.name_en} on={root?.id === c.id} onPress={() => setSlug(c.slug)} />)}
          </Chips>
          {subs.length > 0 && <Chips>{subs.map((c) => <Chip key={c.id} label={c.name_en} on={current?.id === c.id} onPress={() => setSlug(current?.id === c.id ? root!.slug : c.slug)} />)}</Chips>}
          <Row between>
            <T size={12} color={C.muted}>{`${list.length}টি পণ্য`}</T>
            <Row gap={14}>{SORTS.map(([key, label]) => <Pressable key={key} accessibilityRole="button" hitSlop={8} onPress={() => setSort(key)}><T size={12} weight="800" color={sort === key ? C.blue : C.faint}>{label}</T></Pressable>)}</Row>
          </Row>
        </View>
      }>
      {products.isLoading ? <Loading /> : products.isError && !products.data ? <Failed error={products.error} retry={() => products.refetch()} /> : (
        <FlatList key={columns} data={list} numColumns={columns} keyExtractor={(p) => p.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          columnWrapperStyle={{ gap: 12 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }}
          refreshControl={<RefreshControl refreshing={products.isRefetching} onRefresh={() => { void products.refetch(); }} colors={[C.blue]} />}
          ListEmptyComponent={<Empty icon="search-outline" title="কোনো পণ্য পাওয়া যায়নি" text="অন্য নামে খুঁজে দেখুন।" />}
          renderItem={({ item }) => <ProductCard p={item} width={width} />} />
      )}
    </Screen>
  );
}
