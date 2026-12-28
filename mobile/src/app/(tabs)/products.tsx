import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useProducts } from '@/lib/data';
import { useCart } from '@/lib/cart';
import { categoriesOf, profitOf, searchProducts, sortProducts, SORTS, type Product, type SortKey } from '@/lib/catalog';
import { tk } from '@/lib/format';
import { C, R } from '@/ui/theme';
import { Chip, Chips, Empty, Failed, Field, Icon, Loading, Row, Screen, Sheet, T, useUi } from '@/ui';
import { Thumb } from '@/ui/parts';

export default function Products() {
  const { data, error, refetch, isRefetching } = useProducts();
  const { add } = useCart();
  const { toast } = useUi();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState<SortKey>('recommended');
  const [inStock, setInStock] = useState(false);
  const [sorting, setSorting] = useState(false);
  const cats = useMemo(() => categoriesOf(data ?? []), [data]);
  const list = useMemo(() => {
    let l = data ?? [];
    if (cat) l = l.filter((p) => p.categories.some((c) => c.id === cat));
    if (inStock) l = l.filter((p) => p.total_stock > 0);
    if (!q.trim()) return sortProducts(l, sort);
    const found = searchProducts(l, q);
    return sort === 'recommended' ? found : sortProducts(found, sort);
  }, [data, q, cat, sort, inStock]);

  const quickAdd = (p: Product) => {
    // Several sizes or colours: let the reseller choose on the product screen.
    if (p.variants.length > 1) { router.push(`/product/${p.id}`); return; }
    add(p);
    toast('Added to the order');
  };

  const header = (
    <View style={{ gap: 10, paddingHorizontal: 16, paddingBottom: 10 }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Field placeholder="Search products" value={q} onChangeText={setQ} returnKeyType="search"
            right={q ? <Pressable accessibilityLabel="Clear search" onPress={() => setQ('')} hitSlop={8}><Icon name="close-circle" color={C.faint} /></Pressable> : <Icon name="search" color={C.faint} />} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Sort and filter" onPress={() => setSorting(true)} style={s.sortButton}><Icon name="options-outline" color={sort !== 'recommended' || inStock ? C.orange : C.ink} size={22} /></Pressable>
      </Row>
      <Chips>
        <Chip label="All" count={data?.length} on={!cat} onPress={() => setCat('')} />
        {cats.map((c) => <Chip key={c.id} label={c.name} count={c.count} on={cat === c.id} onPress={() => setCat(cat === c.id ? '' : c.id)} />)}
      </Chips>
    </View>
  );

  return (
    <Screen title="Products" header={header} scroll={false}>
      {!data ? (error ? <Failed error={error} retry={refetch} /> : <Loading />) : (
        <FlatList data={list} keyExtractor={(p) => p.id} numColumns={2} columnWrapperStyle={{ gap: 12 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }}
          keyboardShouldPersistTaps="handled" initialNumToRender={8} windowSize={7}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { void refetch(); }} colors={[C.blue]} />}
          ListEmptyComponent={<Empty icon="search-outline" title="No matching products" />}
          renderItem={({ item: p }) => (
            <Pressable accessibilityRole="button" accessibilityLabel={p.name_en} onPress={() => router.push(`/product/${p.id}`)} style={[s.card, list.length === 1 && { maxWidth: '48.5%' }]}>
              <View>
                <Thumb uri={p.images[0]} size="100%" radius={0} />
                {p.total_stock <= 0 && <View style={s.out}><T size={11} weight="800" color={C.white}>Out of stock</T></View>}
              </View>
              <View style={{ padding: 10, gap: 4, flex: 1 }}>
                <T size={13} weight="600" lines={2} style={{ minHeight: 34 }}>{p.name_en}</T>
                <T size={17} weight="800" color={C.blue}>{tk(p.reseller_price)}</T>
                <T size={11} color={C.muted}>Retail {tk(p.price)}</T>
                <Row between>
                  <T size={12} weight="800" color={C.green}>Profit {tk(profitOf(p))}</T>
                  {p.total_stock > 0 && <Pressable accessibilityRole="button" accessibilityLabel={`Add ${p.name_en}`} hitSlop={8} onPress={() => quickAdd(p)} style={s.add}><Icon name="add" color={C.white} size={20} /></Pressable>}
                </Row>
              </View>
            </Pressable>
          )} />
      )}
      <Sheet open={sorting} onClose={() => setSorting(false)} title="Sort & filter">
        {SORTS.map((o) => (
          <Pressable key={o.key} accessibilityRole="radio" accessibilityState={{ checked: sort === o.key }} onPress={() => { setSort(o.key); setSorting(false); }} style={s.option}>
            <T weight={sort === o.key ? '800' : '500'}>{o.label}</T>{sort === o.key && <Icon name="checkmark" color={C.blue} />}
          </Pressable>
        ))}
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: inStock }} onPress={() => setInStock(!inStock)} style={s.option}>
          <T weight="700">Only in stock</T><Icon name={inStock ? 'checkbox' : 'square-outline'} color={inStock ? C.blue : C.faint} />
        </Pressable>
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  sortButton: { width: 50, height: 50, borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  card: { flex: 1, maxWidth: '48.5%', backgroundColor: C.white, borderRadius: R.lg, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  out: { position: 'absolute', left: 8, top: 8, backgroundColor: '#0E1530CC', borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 4 },
  add: { width: 32, height: 32, borderRadius: 11, backgroundColor: C.orange, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.white, borderRadius: R.md, padding: 16 },
});
