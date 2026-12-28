import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { noFilter, useOrders, type OrderFilter } from '@/lib/orders';
import { localPhone, shortDate, tk } from '@/lib/format';
import { call } from '@/lib/share';
import { C, R } from '@/ui/theme';
import { Badge, Button, Chip, Chips, Empty, Failed, Field, Icon, Loading, Row, Screen, Sheet, T } from '@/ui';
import { BUCKETS, CopyId, ORDER_STATUS, Thumb, toneOf } from '@/ui/parts';

export default function OrdersScreen() {
  const [filter, setFilter] = useState<OrderFilter>(noFilter);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => { const t = setTimeout(() => setFilter((f) => (f.search === search.trim() ? f : { ...f, search: search.trim() })), 350); return () => clearTimeout(t); }, [search]);
  const q = useOrders(filter);
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const counts = q.data?.pages[0]?.counts;
  const filtered = filter.range !== 'all' || !!filter.notes || !!filter.source;

  const header = (
    <View style={{ gap: 10, paddingHorizontal: 16, paddingBottom: 10 }}>
      <Row>
        <View style={{ flex: 1 }}><Field placeholder="Order, customer, phone, tracking" value={search} onChangeText={setSearch}
          right={search ? <Pressable accessibilityLabel="Clear search" hitSlop={8} onPress={() => setSearch('')}><Icon name="close-circle" color={C.faint} /></Pressable> : <Icon name="search" color={C.faint} />} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Filters" onPress={() => setOpen(true)} style={s.filter}><Icon name="funnel-outline" color={filtered ? C.orange : C.ink} /></Pressable>
      </Row>
      <Chips>{BUCKETS.map((b) => <Chip key={b.id} label={b.label} count={counts?.[b.id]} on={filter.status === b.id} onPress={() => setFilter({ ...filter, status: b.id })} />)}</Chips>
    </View>
  );

  const group = <K extends keyof OrderFilter>(title: string, key: K, options: [OrderFilter[K], string][]) => (
    <View style={{ gap: 8 }}>
      <T weight="700">{title}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{options.map(([v, l]) => <Chip key={l} label={l} on={filter[key] === v} onPress={() => setFilter({ ...filter, [key]: v })} />)}</View>
    </View>
  );

  return (
    <Screen title="Orders" header={header} scroll={false}>
      {!q.data ? (q.error ? <Failed error={q.error} retry={q.refetch} /> : <Loading />) : (
        <FlatList data={rows} keyExtractor={(o) => o.id} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 12 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => { void q.refetch(); }} colors={[C.blue]} />}
          onEndReachedThreshold={0.4} onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
          ListEmptyComponent={<Empty icon="receipt-outline" title="No orders here" text="Try another status or clear the search." />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={C.blue} /> : undefined}
          renderItem={({ item: o }) => (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/order/[id]', params: { id: o.id, number: o.order_number } })} style={s.card}>
              <Row between>
                <View><Row gap={8}><T weight="800">{o.order_number}</T><CopyId value={o.order_number} /></Row><T size={12} color={C.muted}>{shortDate(o.created_at, true)}</T></View>
                <Badge text={BUCKETS.find((b) => b.id === o.next.bucket && b.id !== 'all')?.label ?? ORDER_STATUS[o.status]?.label ?? o.status} tone={toneOf(o.next.tone)} />
              </Row>
              <Row gap={10}>
                <Thumb uri={o.items[0]?.image} size={52} />
                <View style={{ flex: 1 }}>
                  <T weight="700" lines={1}>{o.customer_name}</T>
                  <T size={12} color={C.muted} lines={1}>{o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</T>
                </View>
              </Row>
              <Row between style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
                <View><T size={11} color={C.muted}>Customer pays</T><T weight="800">{tk(o.money.customer_pays)}</T></View>
                <View><T size={11} color={C.muted}>Profit</T><T weight="800" color={o.status === 'returned' || o.status === 'cancelled' ? C.red : C.green}>{o.status === 'cancelled' ? '—' : o.status === 'returned' ? 'Reversed' : tk(o.money.profit)}</T></View>
                <Button small kind="outline" icon="call-outline" title="Call" onPress={() => call(localPhone(o.customer_phone))} />
              </Row>
              {o.notes.some((n) => !n.mine) && <Badge text="Note from Aziz Bazar" tone="blue" icon="chatbubble-outline" />}
            </Pressable>
          )} />
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Filters">
        {group('Date', 'range', [['all', 'All time'], ['today', 'Today'], ['7d', '7 days'], ['30d', '30 days']])}
        {group('Notes', 'notes', [['', 'All'], ['team', 'From Aziz Bazar'], ['mine', 'My notes']])}
        {group('Source', 'source', [['', 'All'], ['website', 'My website'], ['panel', 'Panel & app'], ['landing', 'Landing pages']])}
        <Button title="Show orders" onPress={() => setOpen(false)} />
        <Button kind="plain" title="Clear filters" onPress={() => setFilter({ ...noFilter, status: filter.status, search: filter.search })} />
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  filter: { width: 50, height: 50, borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: C.white, borderRadius: R.lg, padding: 14, gap: 10, borderWidth: 1, borderColor: C.line },
});
