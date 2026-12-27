import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, fn } from '@/lib/api';
import { useHome, useProducts } from '@/lib/data';
import { useCart } from '@/lib/cart';
import { orderTotals, priceLines, variantLabel } from '@/lib/cartLines';
import { searchProducts, sortProducts } from '@/lib/catalog';
import { cleanNumber, cleanPhone, tk } from '@/lib/format';
import { C, R } from '@/ui/theme';
import { Button, Card, Chip, Empty, Field, Icon, Line, Loading, Notice, Row, Screen, Sheet, T, useUi } from '@/ui';
import { Thumb } from '@/ui/parts';

const blank = { name: '', phone: '', address: '', zone: '', sale: '', notes: '' };

export default function NewOrder() {
  const qc = useQueryClient();
  const cart = useCart();
  const { toast, confirm } = useUi();
  const { data: products } = useProducts();
  const { data: home } = useHome();
  const [form, setForm] = useState(blank);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof blank) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const lines = useMemo(() => priceLines(cart.lines, products ?? []), [cart.lines, products]);
  const inside = home?.money.delivery_inside ?? 60;
  const outside = home?.money.delivery_outside ?? 120;
  const packaging = home?.money.packaging ?? 0;
  const delivery = form.zone === 'inside_dhaka' ? inside : form.zone === 'outside_dhaka' ? outside : 0;
  const sale = Number(form.sale) || 0;
  const t = orderTotals(lines, sale, packaging, delivery);
  const soldOut = lines.some((l) => l.quantity > l.max);
  const missing = !lines.length ? 'Add a product' : soldOut ? 'Not enough stock' : !form.name.trim() ? 'Enter customer name' : !/^01\d{9}$/.test(form.phone) ? 'Enter an 11-digit phone'
    : !form.address.trim() ? 'Enter the address' : !form.zone ? 'Choose delivery area' : sale <= 0 ? 'Enter your selling price' : t.profit < 0 ? `Price must be at least ${tk(t.minSale)}` : '';

  const submit = async () => {
    if (!(await confirm({ title: 'Place this order?', text: `${form.name} · ${form.phone}\nCourier collects ${tk(t.collect)}. Your profit ${tk(t.profit)}.`, yes: 'Place order' }))) return;
    setBusy(true); setError('');
    try {
      const d = await fn<{ order_number: string }>('manage-resellers', {
        action: 'create_order', customer_name: form.name.trim(), customer_phone: form.phone, customer_address: form.address.trim(), shipping_zone: form.zone,
        sale_amount: sale, notes: form.notes.trim(), items: lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, quantity: l.quantity })),
      });
      toast(`Order ${d.order_number} placed`);
      cart.clear(); setForm(blank);
      qc.invalidateQueries();
      router.push('/orders');
    } catch (e) {
      // With no answer from the server the order may or may not exist: say so before they try again.
      setError(e instanceof ApiError && e.code === 'offline' ? `${e.message} আবার পাঠানোর আগে Orders-এ দেখে নিন অর্ডারটি হয়েছে কিনা।` : (e as Error).message);
    } finally { setBusy(false); }
  };

  const list = useMemo(() => (search.trim() ? searchProducts(products ?? [], search) : sortProducts(products ?? [], 'recommended')), [products, search]);

  return (
    <Screen title="New order" footer={
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <T size={11} color={C.muted}>Your profit</T>
          <T size={22} weight="800" color={t.profit < 0 ? C.red : C.green}>{tk(sale ? t.profit : 0)}</T>
        </View>
        <Button style={{ flex: 1.4 }} title="Submit order" busy={busy} disabled={!!missing} onPress={submit} />
      </Row>}>
      <Card>
        <Row between><T weight="700">Products</T><Button small kind="outline" icon="add" title="Add product" onPress={() => setPicking(true)} /></Row>
        {lines.length === 0 && <T color={C.muted}>No products yet. Add one here or from the Products tab.</T>}
        {lines.map((l) => (
          <View key={l.key} style={s.line}>
            <Row gap={10} style={{ alignItems: 'flex-start' }}>
              <Thumb uri={l.product.images[0]} size={58} />
              <View style={{ flex: 1, gap: 2 }}>
                <T size={13} weight="600" lines={2}>{l.product.name_en}</T>
                <T size={13} weight="800" color={C.blue}>{tk(l.product.reseller_price)}</T>
                {l.variant && l.product.variants.length <= 1 && variantLabel(l.variant) !== 'Default' && <T size={12} color={C.muted}>{variantLabel(l.variant)}</T>}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${l.product.name_en}`} hitSlop={10} onPress={() => cart.remove(l.key)}><Icon name="trash-outline" color={C.red} /></Pressable>
            </Row>
            {l.product.variants.length > 1 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {l.product.variants.map((v) => <Chip key={v.id} label={`${variantLabel(v)} (${v.stock})`} on={l.variant_id === v.id}
                  onPress={() => { if (v.stock > 0 && !cart.lines.some((x) => x.key !== l.key && x.product_id === l.product_id && x.variant_id === v.id)) cart.update(l.key, { variant_id: v.id, quantity: Math.min(l.quantity, v.stock) }); }} />)}
              </View>
            )}
            <Row between>
              <Row gap={4}>
                <Pressable accessibilityRole="button" accessibilityLabel="Less" disabled={l.quantity <= 1} onPress={() => cart.update(l.key, { quantity: l.quantity - 1 })} style={[s.step, l.quantity <= 1 && { opacity: 0.4 }]}><Icon name="remove" /></Pressable>
                <T weight="800" size={16} style={{ minWidth: 34, textAlign: 'center' }}>{l.quantity}</T>
                <Pressable accessibilityRole="button" accessibilityLabel="More" disabled={l.quantity >= l.max} onPress={() => cart.update(l.key, { quantity: l.quantity + 1 })} style={[s.step, l.quantity >= l.max && { opacity: 0.4 }]}><Icon name="add" /></Pressable>
              </Row>
              <T weight="800">{tk(l.product.reseller_price * l.quantity)}</T>
            </Row>
            {l.quantity > l.max && <T size={12} color={C.red}>{l.max > 0 ? `Only ${l.max} in stock` : 'Out of stock — remove it'}</T>}
          </View>
        ))}
      </Card>

      <Card>
        <T weight="700">Customer</T>
        <Field label="Name" value={form.name} onChangeText={set('name')} maxLength={120} autoComplete="off" />
        <Field label="Phone (01XXXXXXXXX)" value={form.phone} onChangeText={(v) => set('phone')(cleanPhone(v))} keyboardType="phone-pad" error={form.phone.length >= 11 && !/^01\d{9}$/.test(form.phone) ? 'Phone must start with 01' : undefined} />
        <Field label="Full address" value={form.address} onChangeText={set('address')} maxLength={500} multiline />
        <View style={{ gap: 6 }}>
          <T size={13} weight="600" color={C.muted}>Delivery area</T>
          <Row>
            <Chip label={`Inside Dhaka · ${tk(inside)}`} on={form.zone === 'inside_dhaka'} onPress={() => set('zone')('inside_dhaka')} />
            <Chip label={`Outside · ${tk(outside)}`} on={form.zone === 'outside_dhaka'} onPress={() => set('zone')('outside_dhaka')} />
          </Row>
        </View>
        <Field label="Your selling price (products only)" value={form.sale} onChangeText={(v) => set('sale')(cleanNumber(v))} keyboardType="numeric" placeholder={t.suggested ? `e.g. ${t.suggested}` : ''} />
        <Field label="Note (optional)" value={form.notes} onChangeText={set('notes')} maxLength={1000} multiline />
      </Card>

      <Card>
        <T weight="700">Profit calculator</T>
        <Line label="Your selling price" value={tk(sale)} />
        <Line label="Reseller price (products)" value={tk(-t.cost)} />
        <Line label="Packaging" value={tk(-packaging)} />
        <Line label="Your profit" value={tk(t.profit)} strong color={t.profit < 0 ? C.red : C.green} />
        <View style={{ height: 1, backgroundColor: C.line }} />
        <Line label="Delivery charge" value={tk(delivery)} />
        <Line label="Courier collects from customer" value={tk(t.collect)} strong />
        <T size={12} color={C.faint}>Profit is added to your balance after the order is delivered.</T>
      </Card>
      {!!error && <Notice tone="red" title={error} />}
      {!!missing && <T size={12} color={C.muted} center>{missing}</T>}

      <Sheet open={picking} onClose={() => { setPicking(false); setSearch(''); }} title="Select a product">
        <Field placeholder="Search products" value={search} onChangeText={setSearch} right={<Icon name="search" color={C.faint} />} />
        {!products ? <Loading /> : (
          <FlatList data={list} keyExtractor={(p) => p.id} style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}
            ListEmptyComponent={<Empty icon="search-outline" title="No matching products" />}
            renderItem={({ item: p }) => (
              <Pressable accessibilityRole="button" accessibilityLabel={`Add ${p.name_en}`} disabled={p.total_stock <= 0} onPress={() => { cart.add(p); setPicking(false); setSearch(''); }} style={[s.pick, p.total_stock <= 0 && { opacity: 0.5 }]}>
                <Thumb uri={p.images[0]} size={54} />
                <View style={{ flex: 1 }}>
                  <T size={13} weight="600" lines={2}>{p.name_en}</T>
                  <T size={13} weight="800" color={C.blue}>{tk(p.reseller_price)}</T>
                  <T size={11} color={p.total_stock > 0 ? C.green : C.red}>{p.total_stock > 0 ? `${p.total_stock} in stock` : 'Out of stock'}</T>
                </View>
                <Icon name="add-circle" color={C.orange} size={26} />
              </Pressable>
            )} />
        )}
      </Sheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  line: { borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12, gap: 10 },
  step: { width: 38, height: 38, borderRadius: R.sm, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.white, borderRadius: R.md, padding: 8 },
});
