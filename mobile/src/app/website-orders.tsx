import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { File } from 'expo-file-system';
import { useQuery } from '@tanstack/react-query';
import { fn } from '@/lib/api';
import { useProducts } from '@/lib/data';
import { useAction } from '@/lib/useAction';
import { searchProducts, type Product } from '@/lib/catalog';
import { variantLabel } from '@/lib/cartLines';
import { cleanNumber, cleanPhone, tk } from '@/lib/format';
import { C, R } from '@/ui/theme';
import { Badge, Button, Card, Chip, Empty, Field, Icon, Line, Loading, Notice, Row, Screen, Sheet, T, useUi } from '@/ui';
import { Thumb } from '@/ui/parts';

type Match = { product_id: string; variant_id: string | null; name: string } | null;
type WebLine = { key: string; name: string; sku: string | null; quantity: number; total: number; match: Match };
type WebOrder = { ref: string; number: string; platform: 'shopify' | 'csv'; site: string | null; customer: { name: string; phone: string; address: string }; zone: 'inside_dhaka' | 'outside_dhaka'; lines: WebLine[]; site_total: number; paid: number; note: string; sent: { order_number: string; status: string } | null };
type Connection = { id: string; platform: string; shop_domain: string; status: string; last_error: string | null };
type Risk = { level: 'new' | 'low' | 'medium' | 'high'; aziz_bazar: { orders: number; delivered: number; returned: number }; couriers: { total: number; delivered: number } | null } | null;
type Preview = { errors?: Record<string, string>; quote?: { can_place: boolean; problems: { code: string; message: string }[]; money: Record<string, number> }; risk: Risk };
const wo = <X,>(data: Record<string, unknown>) => fn<X>('reseller-website-orders', data);
const RISK = { new: ['New customer', 'gray'], low: ['Good delivery record', 'green'], medium: ['Some returns — call before sending', 'amber'], high: ['High return risk', 'red'] } as const;

type Chosen = { include: boolean; product_id: string | null; variant_id: string | null; name: string };

/** Check the customer, link items to Aziz Bazar products, see the money, send. */
function Review({ order, onDone }: { order: WebOrder; onDone: (sent: boolean) => void }) {
  const { data: products = [] } = useProducts();
  const { run, busy, toast } = useAction();
  const [cust, setCust] = useState(order.customer);
  const [zone, setZone] = useState(order.zone);
  const [note, setNote] = useState(order.note);
  const [paid, setPaid] = useState(String(order.paid || 0));
  const [lines, setLines] = useState<Record<string, Chosen>>(() => Object.fromEntries(order.lines.map((l) => [l.key, { include: !!l.match, product_id: l.match?.product_id ?? null, variant_id: l.match?.variant_id ?? null, name: l.match?.name ?? '' }])));
  const [linking, setLinking] = useState('');
  const [search, setSearch] = useState('');
  const included = order.lines.filter((l) => lines[l.key]?.include && lines[l.key]?.product_id);
  const all = included.length === order.lines.length;
  const [wanted, setMode] = useState<'site' | 'items'>('site');
  const mode = all ? wanted : 'items';
  const items = Math.round(included.reduce((s, l) => s + l.total, 0) * 100) / 100;
  const byId = useMemo(() => new Map<string, Product>(products.map((p) => [p.id, p])), [products]);
  const needVariant = included.some((l) => { const p = byId.get(lines[l.key].product_id!); return !!p && p.variants.length > 1 && !lines[l.key].variant_id; });
  const payload = {
    external_id: order.ref, external_number: order.number, source_site: order.site ?? undefined, source: order.platform, customer: cust, shipping_zone: zone, notes: note, customer_paid: Number(paid) || 0,
    items: included.map((l) => ({ product_id: lines[l.key].product_id, variant_id: lines[l.key].variant_id ?? undefined, quantity: l.quantity })),
    ...(mode === 'site' ? { customer_total: order.site_total } : { sale_amount: items }),
  };
  const key = JSON.stringify(payload);
  const [settled, setSettled] = useState(key);
  useEffect(() => { const t = setTimeout(() => setSettled(key), 600); return () => clearTimeout(t); }, [key]);
  const preview = useQuery({ queryKey: ['web-preview', settled], enabled: included.length > 0 && !needVariant, gcTime: 0, queryFn: () => wo<Preview>({ action: 'preview', order: JSON.parse(settled) }) });
  const q = preview.data?.quote;
  const m = q?.money;
  const problems = [...(q?.problems ?? []), ...Object.entries(preview.data?.errors ?? {}).map(([k, v]) => ({ code: k, message: `${k}: ${v}` }))];
  const canSend = !!q?.can_place && !problems.length && included.length > 0 && !needVariant && key === settled && !preview.isFetching;
  const risk = preview.data?.risk;
  const send = async () => {
    let number = '';
    if (await run('send', async () => { number = (await wo<{ order_number: string }>({ action: 'send', order: payload })).order_number; })) { toast(`Sent to Aziz Bazar as ${number}`); onDone(true); }
  };
  const found = search.trim() ? searchProducts(products, search).slice(0, 6) : [];

  return (
    <Screen title={`Order #${order.number}`} footer={<Row><Button kind="outline" title="Back" onPress={() => onDone(false)} /><Button style={{ flex: 1 }} title={preview.isFetching ? 'Checking…' : 'Send to Aziz Bazar'} busy={busy === 'send'} disabled={!canSend} onPress={send} /></Row>}>
      <Card>
        <T weight="700">Products</T>
        {order.lines.map((l) => {
          const c = lines[l.key];
          const p = c?.product_id ? byId.get(c.product_id) : undefined;
          return (
            <View key={l.key} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10, gap: 8 }}>
              <Row gap={10} style={{ alignItems: 'flex-start' }}>
                <Thumb uri={p?.images[0]} size={46} />
                <View style={{ flex: 1 }}><T size={13} weight="700">{l.name}</T><T size={12} color={C.muted}>{l.quantity} × · {tk(l.total)}{l.sku ? ` · SKU ${l.sku}` : ''}</T></View>
              </Row>
              {c?.product_id ? (
                <>
                  <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: c.include }} onPress={() => setLines((s) => ({ ...s, [l.key]: { ...c, include: !c.include } }))}>
                    <Row><Icon name={c.include ? 'checkbox' : 'square-outline'} color={C.green} /><T size={12} color={C.green} style={{ flex: 1 }}>Send this item (Aziz Bazar: {c.name})</T></Row>
                  </Pressable>
                  {p && p.variants.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{p.variants.map((v) => <Chip key={v.id} label={`${variantLabel(v)} (${v.stock})`} on={c.variant_id === v.id} onPress={() => { if (v.stock > 0) setLines((s) => ({ ...s, [l.key]: { ...c, variant_id: v.id } })); }} />)}</View>}
                </>
              ) : <Button small kind="outline" icon="link-outline" title="Link to an Aziz Bazar product" onPress={() => { setLinking(l.key); setSearch(''); }} />}
              {linking === l.key && (
                <View style={{ gap: 6 }}>
                  <Field placeholder="Find the Aziz Bazar product…" value={search} onChangeText={setSearch} autoFocus />
                  {found.map((x) => (
                    <Pressable key={x.id} onPress={() => { setLines((s) => ({ ...s, [l.key]: { include: true, product_id: x.id, variant_id: x.variants.length === 1 ? x.variants[0].id : null, name: x.name_en } })); setLinking(''); }}>
                      <Row><Thumb uri={x.images[0]} size={36} radius={8} /><T size={12} style={{ flex: 1 }}>{x.name_en} · {tk(x.reseller_price)}</T></Row>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          );
        })}
      </Card>
      <Card>
        <T weight="700">Customer</T>
        {risk && <Badge text={RISK[risk.level][0]} tone={RISK[risk.level][1]} icon="shield-checkmark-outline" />}
        {!!risk?.couriers?.total && <T size={12} color={C.muted}>{risk.couriers.delivered} of {risk.couriers.total} parcels delivered</T>}
        <Field label="Name" value={cust.name} onChangeText={(v) => setCust({ ...cust, name: v })} />
        <Field label="Mobile" value={cust.phone} onChangeText={(v) => setCust({ ...cust, phone: cleanPhone(v) })} keyboardType="phone-pad" />
        <Field label="Address" value={cust.address} onChangeText={(v) => setCust({ ...cust, address: v })} multiline />
        <Row><Chip label="Inside Dhaka" on={zone === 'inside_dhaka'} onPress={() => setZone('inside_dhaka')} /><Chip label="Outside Dhaka" on={zone === 'outside_dhaka'} onPress={() => setZone('outside_dhaka')} /></Row>
      </Card>
      <Card>
        <T weight="700">Money</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {all && <Chip label={`Collect website total ${tk(order.site_total)}`} on={mode === 'site'} onPress={() => setMode('site')} />}
          <Chip label={`Items ${tk(items)} + delivery`} on={mode === 'items'} onPress={() => setMode('items')} />
        </View>
        {!all && <T size={12} color={C.muted}>Some items are yours, so Aziz Bazar sends its items as a separate parcel.</T>}
        <Field label="Customer already paid you (advance)" value={paid} onChangeText={(v) => setPaid(cleanNumber(v))} keyboardType="numeric" />
        {preview.isFetching && <Loading />}
        {m && !preview.isFetching && (
          <>
            <Line label="Courier collects" value={tk(m.courier_collects)} strong />
            <Line label="Items (selling price)" value={tk(m.items)} />
            <Line label="Aziz Bazar delivery" value={tk(m.delivery)} />
            <Line label="Your cost" value={tk(-m.your_cost)} />
            <Line label="Packaging" value={tk(-m.packaging)} />
            <Line label="Your profit" value={tk(m.your_profit)} strong color={C.green} />
            <Line label={`Held from prepaid (balance ${tk(m.prepaid_balance)})`} value={tk(m.prepaid_reserved)} />
          </>
        )}
      </Card>
      <Field label="Note for the rider / team" value={note} onChangeText={setNote} multiline maxLength={1000} />
      {!included.length && <Notice tone="red" title="Choose at least one Aziz Bazar product to send." />}
      {needVariant && <Notice tone="red" title="Choose the size / colour for every item." />}
      {problems.map((p) => <Notice key={p.code + p.message} tone="red" title={p.message} {...(p.code === 'insufficient_balance' ? { action: 'Top up', onPress: () => router.push('/wallet') } : {})} />)}
      {!!preview.error && <Notice tone="red" title={(preview.error as Error).message} />}
    </Screen>
  );
}

export default function WebsiteOrders() {
  const { run, busy, toast } = useAction();
  const { confirm } = useUi();
  const [tab, setTab] = useState<'shopify' | 'csv'>('shopify');
  const [review, setReview] = useState<WebOrder | null>(null);
  const [sel, setSel] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [shop, setShop] = useState('');
  const [token, setToken] = useState('');
  const [site, setSite] = useState('');
  const [csv, setCsv] = useState<{ text: string; orders: WebOrder[] } | null>(null);
  const status = useQuery({ queryKey: ['web-status'], queryFn: () => wo<{ premium: boolean; connections: Connection[] }>({ action: 'status' }) });
  const cons = (status.data?.connections ?? []).filter((c) => c.platform === 'shopify');
  const active = cons.find((c) => c.id === sel) ?? cons[0];
  const shopify = useQuery({ queryKey: ['shopify-orders', active?.id], enabled: !!active, queryFn: () => wo<{ orders: WebOrder[] }>({ action: 'shopify_orders', id: active!.id }) });

  const parse = async (text: string) => setCsv({ text, orders: (await wo<{ orders: WebOrder[] }>({ action: 'csv_parse', csv: text, site })).orders });
  const pickCsv = () => run('csv', async () => {
    const picked = await File.pickFileAsync({ mimeTypes: ['text/comma-separated-values', 'text/csv', 'text/plain'] });
    if (picked.canceled) return;
    const file = picked.result;
    if ((file.size ?? 0) > 3_000_000) throw new Error('Choose a CSV file up to 3 MB.');
    await parse(await file.text());
  });

  if (review) return <Review key={review.ref} order={review} onDone={(sent) => { setReview(null); if (sent && csv) void parse(csv.text).catch((e) => toast((e as Error).message, true)); }} />;

  const list = (orders: WebOrder[]) => !orders.length ? <Empty title="No orders waiting to be sent" /> : orders.map((o) => {
    const matched = o.lines.filter((l) => l.match).length;
    const sent = o.sent && !['cancelled', 'returned'].includes(o.sent.status);
    return (
      <Card key={o.ref}>
        <Row between><T weight="800">#{o.number}</T><T weight="800">{tk(o.site_total)}</T></Row>
        <T size={13}>{o.customer.name || 'No name'}</T>
        <T size={12} color={C.muted}>{o.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')}</T>
        <Row><Badge text={`${matched} of ${o.lines.length} from Aziz Bazar`} tone={matched === o.lines.length ? 'violet' : matched ? 'amber' : 'red'} />{o.paid > 0 && <Badge text={`Paid ${tk(o.paid)}`} tone="green" />}</Row>
        {sent ? <Badge tone="green" icon="checkmark-circle" text={`Sent · ${o.sent!.order_number}`} /> : <Button small title={o.sent ? 'Send again' : 'Review & send'} onPress={() => setReview(o)} />}
      </Card>
    );
  });

  if (status.data && !status.data.premium) return <Screen title="Website orders" back><Notice tone="amber" title="Website orders need an active Premium plan" action="See plans" onPress={() => router.push('/plan')} /></Screen>;

  return (
    <Screen title="Website orders" back onRefresh={async () => { await Promise.all([status.refetch(), active ? shopify.refetch() : null]); }}>
      <T size={13} color={C.muted}>Confirm with your customer first, then send. WordPress / WooCommerce shops use our plugin (API & integrations).</T>
      <Row><Chip label="Shopify" on={tab === 'shopify'} onPress={() => setTab('shopify')} /><Chip label="CSV file" on={tab === 'csv'} onPress={() => setTab('csv')} /></Row>
      {tab === 'shopify' ? (
        <>
          {!status.data && <Loading />}
          {cons.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{cons.map((c) => <Chip key={c.id} label={c.shop_domain} on={active?.id === c.id} onPress={() => setSel(c.id)} />)}</View>}
          {active?.status === 'error' && !!active.last_error && <Notice tone="red" title={active.last_error} />}
          <Row>
            <Button small kind="outline" icon="add" title="Connect store" onPress={() => setConnecting(true)} style={{ flex: 1 }} />
            {active && <Button small kind="danger" icon="trash-outline" title="Disconnect" onPress={async () => { if (await confirm({ title: `Disconnect ${active.shop_domain}?`, yes: 'Disconnect', danger: true })) await run('off', () => wo({ action: 'shopify_disconnect', id: active.id }), 'Disconnected'); }} />}
          </Row>
          {active && (shopify.error ? <Notice tone="red" title={(shopify.error as Error).message} /> : !shopify.data ? <Loading /> : list(shopify.data.orders))}
          {status.data && !active && <Empty icon="bag-handle-outline" title="No Shopify store connected" />}
        </>
      ) : (
        <>
          <Field label="Your website (so order numbers never mix)" value={site} onChangeText={setSite} placeholder="myshop.com" autoCapitalize="none" />
          <Button icon="cloud-upload-outline" title="Choose CSV file" busy={busy === 'csv'} onPress={pickCsv} />
          <T size={12} color={C.muted}>Shopify order export, or any website&apos;s orders in the Aziz Bazar template. Nothing is sent until you press Send.</T>
          {csv && list(csv.orders)}
        </>
      )}
      <Sheet open={connecting} onClose={() => setConnecting(false)} title="Connect Shopify">
        <View style={{ backgroundColor: C.white, borderRadius: R.md, padding: 12, gap: 6 }}>
          <T size={12}>1. Shopify admin → Settings → Apps and sales channels → Develop apps → Create an app “Aziz Bazar”.</T>
          <T size={12}>2. Configuration → Admin API integration: tick read_orders only, save.</T>
          <T size={12}>3. API credentials → Install app, then copy the Admin API access token (shpat_…).</T>
        </View>
        <Field label="Store address" value={shop} onChangeText={setShop} placeholder="mystore.myshopify.com" autoCapitalize="none" autoCorrect={false} />
        <Field label="Admin API access token" value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" />
        <Button title="Connect" busy={busy === 'connect'} disabled={!shop || !token} onPress={async () => { if (await run('connect', () => wo({ action: 'shopify_connect', shop: shop.trim(), token: token.trim() }), 'Store connected')) { setShop(''); setToken(''); setConnecting(false); } }} />
      </Sheet>
    </Screen>
  );
}
