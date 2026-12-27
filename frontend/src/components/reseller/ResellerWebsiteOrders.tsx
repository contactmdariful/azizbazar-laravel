import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, ExternalLink, FileSpreadsheet, Globe, Link2, Loader2, Plug, RefreshCw, ShoppingBag, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHead } from './rui';
import ProductSearchBox, { ProductThumb } from './ProductSearchBox';
import { useResellerProducts, variantLabel, type ResellerProduct } from './useResellerProducts';
import type { ResellerSection } from './reseller-utils';

type Match = { product_id: string; variant_id: string | null; name: string; needs_variant: boolean } | null;
type Line = { key: string; name: string; sku: string | null; quantity: number; total: number; match: Match };
export type WebOrder = {
  ref: string; number: string; created_at: string | null; platform: 'shopify' | 'csv'; site: string | null;
  customer: { name: string; phone: string; address: string }; zone: 'inside_dhaka' | 'outside_dhaka';
  lines: Line[]; site_total: number; paid: number; financial_status: string | null; note: string;
  sent: { order_number: string; status: string } | null;
};
type Connection = { id: string; platform: string; shop_domain: string; status: string; last_error: string | null; last_checked_at: string | null };
type Risk = { level: 'new' | 'low' | 'medium' | 'high'; aziz_bazar: { orders: number; delivered: number; returned: number }; couriers: { total: number; delivered: number; success_rate: number | null } | null } | null;
type Quote = { can_place: boolean; problems: { code: string; message: string }[]; money: Record<string, number> };

const tk = (n: number) => `৳${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Calls the reseller-website-orders function and turns its error body into a readable Error. */
export async function wo<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('reseller-website-orders', { body: body as never });
  if (error) {
    const ctx = (error as any).context;
    const j = ctx instanceof Response ? await ctx.json().catch(() => null) : null;
    throw new Error(j?.error || error.message);
  }
  return data as T;
}

const RISK: Record<string, [string, string]> = {
  new: ['New customer', 'bg-slate-100 text-slate-700'],
  low: ['Good delivery record', 'bg-emerald-100 text-emerald-800'],
  medium: ['Some returns — call before sending', 'bg-amber-100 text-amber-900'],
  high: ['High return risk', 'bg-red-100 text-red-800'],
};

export const RiskNote = ({ risk }: { risk: Risk }) => {
  if (!risk) return null;
  const [label, cls] = RISK[risk.level] ?? RISK.new;
  const bits = [
    risk.couriers?.total ? `${risk.couriers.delivered} of ${risk.couriers.total} parcels delivered` : '',
    risk.aziz_bazar.orders ? `Aziz Bazar: ${risk.aziz_bazar.delivered} delivered, ${risk.aziz_bazar.returned} returned` : '',
  ].filter(Boolean);
  return <p className={`rounded-xl px-3 py-2 text-sm ${cls}`}><strong>{label}</strong>{bits.length ? ` · ${bits.join(' · ')}` : ''}</p>;
};

type Chosen = { include: boolean; product_id: string | null; variant_id: string | null; name: string };

/** Review window: fix the customer, link lines, see the money, send. */
const ReviewDialog = ({ order, onClose, onSent, go }: { order: WebOrder; onClose: () => void; onSent: () => void; go?: (s: ResellerSection) => void }) => {
  const { data: products = [] } = useResellerProducts();
  const [cust, setCust] = useState(order.customer);
  const [zone, setZone] = useState(order.zone);
  const [note, setNote] = useState(order.note);
  const [lines, setLines] = useState<Record<string, Chosen>>(() => Object.fromEntries(order.lines.map((l) => [l.key, { include: !!l.match, product_id: l.match?.product_id ?? null, variant_id: l.match?.variant_id ?? null, name: l.match?.name ?? '' }])));
  const [linking, setLinking] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const included = order.lines.filter((l) => lines[l.key]?.include && lines[l.key]?.product_id);
  const allSent = included.length === order.lines.length;
  const [mode, setMode] = useState<'site' | 'items'>(allSent ? 'site' : 'items');
  useEffect(() => { if (!allSent && mode === 'site') setMode('items'); }, [allSent, mode]);
  const itemsTotal = included.reduce((s, l) => s + l.total, 0);
  const [paid, setPaid] = useState(String(order.paid || 0));

  const byId = useMemo(() => new Map<string, ResellerProduct>((products as ResellerProduct[]).map((p) => [p.id, p])), [products]);
  const missingVariant = included.some((l) => { const p = byId.get(lines[l.key].product_id!); return p && p.variants.length > 1 && !lines[l.key].variant_id; });
  const payload = {
    external_id: order.ref, external_number: order.number, source_site: order.site ?? undefined, source: order.platform,
    customer: cust, shipping_zone: zone, notes: note, customer_paid: Number(paid) || 0,
    items: included.map((l) => ({ product_id: lines[l.key].product_id, variant_id: lines[l.key].variant_id ?? undefined, quantity: l.quantity })),
    ...(mode === 'site' ? { customer_total: order.site_total } : { sale_amount: Math.round(itemsTotal * 100) / 100 }),
  };
  const key = JSON.stringify(payload);
  const [debounced, setDebounced] = useState(key);
  useEffect(() => { const t = setTimeout(() => setDebounced(key), 500); return () => clearTimeout(t); }, [key]);
  const preview = useQuery({
    queryKey: ['web-order-preview', debounced], enabled: included.length > 0 && !missingVariant,
    queryFn: () => wo<{ ok: boolean; errors?: Record<string, string>; quote?: Quote; risk: Risk }>({ action: 'preview', order: JSON.parse(debounced) }),
    meta: { autoRefresh: false },
  });
  const send = useMutation({
    mutationFn: () => wo<{ order_number: string; duplicate?: boolean }>({ action: 'send', order: payload }),
    onSuccess: (d) => { toast.success(d.duplicate ? `Already sent as ${d.order_number}` : `Sent to Aziz Bazar as ${d.order_number}`); onSent(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const q = preview.data?.quote;
  const m = q?.money;
  const errs = preview.data?.errors ? Object.entries(preview.data.errors) : [];
  const problems = [...(q?.problems ?? []), ...errs.map(([k, v]) => ({ code: k, message: `${k}: ${v}` }))];
  const canSend = !!q?.can_place && !errs.length && included.length > 0 && !missingVariant && key === debounced && !preview.isFetching;

  const link = (lineKey: string, p: ResellerProduct) => {
    setLines((s) => ({ ...s, [lineKey]: { include: true, product_id: p.id, variant_id: p.variants.length === 1 ? p.variants[0].id : null, name: p.name_en } }));
    setLinking(null); setSearch('');
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100%-1rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0" aria-describedby={undefined}>
        <DialogHeader className="border-b px-5 py-4 text-left"><DialogTitle>Send {order.platform === 'shopify' ? 'Shopify' : ''} order #{order.number} to Aziz Bazar</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Products</h3>
            {order.lines.map((l) => {
              const c = lines[l.key]; const p = c?.product_id ? byId.get(c.product_id) : undefined;
              return <div key={l.key} className="rounded-xl border p-3">
                <div className="flex items-start gap-3">
                  <ProductThumb src={p?.images[0]} name={l.name} className="h-12 w-12" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold">{l.name}</p>
                    <p className="text-slate-500">{l.quantity} × · {tk(l.total)}{l.sku ? ` · SKU ${l.sku}` : ''}</p>
                    {c?.product_id ? (
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-emerald-700"><input type="checkbox" checked={c.include} onChange={(e) => setLines((s) => ({ ...s, [l.key]: { ...c, include: e.target.checked } }))} />Send this item (Aziz Bazar: {c.name})</label>
                        {p && p.variants.length > 1 && <Select value={c.variant_id ?? ''} onValueChange={(v) => setLines((s) => ({ ...s, [l.key]: { ...c, variant_id: v } }))}>
                          <SelectTrigger aria-label="Size / colour" className="h-8 w-44"><SelectValue placeholder="Choose size / colour" /></SelectTrigger>
                          <SelectContent>{p.variants.map((v) => <SelectItem key={v.id} value={v.id} disabled={v.stock <= 0}>{variantLabel(v)} ({v.stock} in stock)</SelectItem>)}</SelectContent>
                        </Select>}
                      </div>
                    ) : <p className="mt-1 text-slate-600">Not found among Aziz Bazar products — you send it yourself, or <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => setLinking(l.key)}>link it to an Aziz Bazar product</button>.</p>}
                  </div>
                </div>
                {linking === l.key && <ProductSearchBox className="mt-2" value={search} onChange={setSearch} products={products} onPick={(x) => link(l.key, x)} placeholder="Find the Aziz Bazar product…" autoFocus />}
              </div>;
            })}
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Customer</h3>
            <RiskNote risk={preview.data?.risk ?? null} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="wo-name">Name</Label><Input id="wo-name" value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="wo-phone">Mobile</Label><Input id="wo-phone" inputMode="tel" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} /></div>
            </div>
            <div className="space-y-1"><Label htmlFor="wo-addr">Address</Label><Textarea id="wo-addr" rows={2} value={cust.address} onChange={(e) => setCust({ ...cust, address: e.target.value })} /></div>
            <div className="space-y-1"><Label>Delivery area</Label>
              <Select value={zone} onValueChange={(v) => setZone(v as WebOrder['zone'])}><SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="inside_dhaka">Inside Dhaka city</SelectItem><SelectItem value="outside_dhaka">Outside Dhaka</SelectItem></SelectContent></Select>
            </div>
          </section>

          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Money</h3>
            <div className="space-y-1.5 text-sm">
              <label className={`flex items-center gap-2 ${allSent ? '' : 'opacity-50'}`}><input type="radio" name="wo-mode" checked={mode === 'site'} disabled={!allSent} onChange={() => setMode('site')} />Courier collects what your website charged: <strong>{tk(order.site_total)}</strong></label>
              <label className="flex items-center gap-2"><input type="radio" name="wo-mode" checked={mode === 'items'} onChange={() => setMode('items')} />Item prices ({tk(itemsTotal)}) + Aziz Bazar delivery charge</label>
              {!allSent && <p className="text-xs text-slate-500">Some items are yours, so Aziz Bazar sends its items as a separate parcel.</p>}
            </div>
            <div className="max-w-xs space-y-1"><Label htmlFor="wo-paid">Customer already paid you (advance / online)</Label><Input id="wo-paid" type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value)} /></div>
            {m && <dl className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
              {[['Courier collects from customer', tk(m.courier_collects), 'font-extrabold'], ['Items (selling price)', tk(m.items)], ['Aziz Bazar delivery', tk(m.delivery)], ['Your cost', `−${tk(m.your_cost)}`], ['Packaging', `−${tk(m.packaging)}`]].map(([k, v, c]) =>
                <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className={c}>{v}</dd></div>)}
              <div className="flex justify-between gap-3 border-t border-dashed pt-1 font-bold text-emerald-700"><dt>Your profit</dt><dd>{tk(m.your_profit)}</dd></div>
              {m.customer_paid > 0 && <div className="flex justify-between gap-3 text-xs"><dt className="text-slate-500">Paid to you on delivery (the rest is the advance you have)</dt><dd>{tk(m.paid_to_you_on_delivery)}</dd></div>}
              <div className="flex justify-between gap-3 text-xs"><dt className="text-slate-500">Held from prepaid now (balance {tk(m.prepaid_balance)})</dt><dd>{tk(m.prepaid_reserved)}</dd></div>
            </dl>}
          </section>

          <section className="space-y-1"><Label htmlFor="wo-note">Note for the rider / team</Label><Textarea id="wo-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></section>

          {(problems.length > 0 || missingVariant || included.length === 0) && <ul className="list-disc space-y-1 rounded-xl border border-red-200 bg-red-50 py-2 pl-7 pr-3 text-sm text-red-800">
            {included.length === 0 && <li>Choose at least one Aziz Bazar product to send.</li>}
            {missingVariant && <li>Choose the size / colour for every item.</li>}
            {problems.map((p) => <li key={p.code + p.message}>{p.message}{p.code === 'insufficient_balance' && go && <> <button type="button" className="font-semibold underline" onClick={() => { onClose(); go('wallet'); }}>Top up</button></>}</li>)}
          </ul>}
        </div>
        <DialogFooter className="border-t px-5 py-3">
          {preview.isFetching && <span className="mr-auto flex items-center gap-1.5 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Checking…</span>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!canSend || send.isPending} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send to Aziz Bazar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const OrderList = ({ orders, onReview }: { orders: WebOrder[]; onReview: (o: WebOrder) => void }) => {
  if (!orders.length) return <p className="rounded-2xl border border-dashed bg-white py-10 text-center text-sm text-slate-500">No orders waiting to be sent.</p>;
  return <ul className="space-y-3">
    {orders.map((o) => {
      const matched = o.lines.filter((l) => l.match).length;
      return <li key={o.ref} className="flex flex-col gap-3 rounded-2xl border border-[#E8EAF0] bg-white p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 space-y-1 text-sm">
          <p className="font-extrabold">#{o.number} <span className="font-semibold text-slate-500">· {o.customer.name || 'No name'}</span></p>
          <p className="text-slate-600">{o.lines.map((l) => `${l.quantity}× ${l.name}`).join(', ')}</p>
          <p className="flex flex-wrap gap-1.5 text-xs">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold">{tk(o.site_total)}</span>
            {o.paid > 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">Paid {tk(o.paid)}</span>}
            <span className={`rounded-full px-2 py-0.5 font-semibold ${matched === o.lines.length ? 'bg-violet-100 text-violet-800' : matched ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800'}`}>{matched} of {o.lines.length} items from Aziz Bazar</span>
          </p>
        </div>
        {o.sent && !['cancelled', 'returned'].includes(o.sent.status) ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" />Sent · {o.sent.order_number}</span>
          : <div className="flex flex-col items-start gap-1 sm:items-end">
            {o.sent && <span className="text-xs font-semibold text-red-700">{o.sent.order_number} was {o.sent.status}</span>}
            <Button className="rounded-xl bg-orange-500 font-bold text-[#0B1120] hover:bg-orange-400" onClick={() => onReview(o)}>{o.sent ? 'Send again' : 'Review & send'}</Button>
          </div>}
      </li>;
    })}
  </ul>;
};

const ShopifyTab = ({ go }: { go?: (s: ResellerSection) => void }) => {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['web-orders-status'], queryFn: () => wo<{ premium: boolean; connections: Connection[] }>({ action: 'status' }) });
  const cons = (status.data?.connections ?? []).filter((c) => c.platform === 'shopify');
  const [sel, setSel] = useState<string | null>(null);
  const active = cons.find((c) => c.id === sel) ?? cons[0];
  const [shop, setShop] = useState(''); const [token, setToken] = useState('');
  const [review, setReview] = useState<WebOrder | null>(null);
  const orders = useQuery({ queryKey: ['shopify-orders', active?.id], enabled: !!active, queryFn: () => wo<{ orders: WebOrder[] }>({ action: 'shopify_orders', id: active!.id }), meta: { autoRefresh: false } });
  const connect = useMutation({
    mutationFn: () => wo({ action: 'shopify_connect', shop, token }),
    onSuccess: (d: any) => { toast.success(`Connected ${d.name || d.shop}`); setToken(''); setShop(''); qc.invalidateQueries({ queryKey: ['web-orders-status'] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const disconnect = useMutation({ mutationFn: (id: string) => wo({ action: 'shopify_disconnect', id }), onSuccess: () => qc.invalidateQueries({ queryKey: ['web-orders-status'] }) });

  if (status.isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>;
  if (status.data && !status.data.premium) return <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">Website orders need an active Premium plan. <button type="button" className="font-bold underline" onClick={() => go?.('subscription')}>See plans</button></p>;
  return <div className="space-y-4">
    {cons.length > 0 && <div className="flex flex-wrap items-center gap-2">
      {cons.map((c) => <span key={c.id} className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${active?.id === c.id ? 'border-violet-400 bg-violet-50' : 'bg-white'}`}>
        <button type="button" className="font-semibold" onClick={() => setSel(c.id)}>{c.shop_domain}</button>
        {c.status === 'error' && <span className="text-xs text-red-700">{c.last_error}</span>}
        <button type="button" aria-label={`Disconnect ${c.shop_domain}`} className="text-slate-400 hover:text-red-600" onClick={() => window.confirm(`Disconnect ${c.shop_domain}?`) && disconnect.mutate(c.id)}><Trash2 className="h-4 w-4" /></button>
      </span>)}
      {active && <Button variant="outline" size="sm" className="rounded-full" onClick={() => orders.refetch()} disabled={orders.isFetching}><RefreshCw className={`mr-1.5 h-4 w-4 ${orders.isFetching ? 'animate-spin' : ''}`} />Refresh</Button>}
    </div>}
    {active && (orders.isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      : orders.isError ? <p className="text-sm text-red-700">{(orders.error as Error).message}</p>
        : <>{<p className="text-sm text-slate-500">Open, unfulfilled orders from {active.shop_domain}. Items are matched to Aziz Bazar products by SKU (as in our Shopify CSV export) or by name.</p>}<OrderList orders={orders.data?.orders ?? []} onReview={setReview} /></>)}
    <details className="rounded-2xl border bg-white p-4" open={cons.length === 0}>
      <summary className="cursor-pointer font-bold">{cons.length ? 'Connect another Shopify store' : 'Connect your Shopify store'}</summary>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>In Shopify admin: <strong>Settings → Apps and sales channels → Develop apps</strong> (allow custom app development if asked) → <strong>Create an app</strong>, name it “Aziz Bazar”.</li>
        <li><strong>Configuration → Admin API integration → Configure</strong>: tick <code>read_orders</code> only, save.</li>
        <li><strong>API credentials → Install app</strong>, then reveal and copy the <strong>Admin API access token</strong> (starts with <code>shpat_</code>).</li>
      </ol>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
        <div className="space-y-1"><Label htmlFor="sh-shop">Store address</Label><Input id="sh-shop" placeholder="mystore.myshopify.com" value={shop} onChange={(e) => setShop(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="sh-token">Admin API access token</Label><Input id="sh-token" type="password" autoComplete="off" placeholder="shpat_…" value={token} onChange={(e) => setToken(e.target.value)} /></div>
        <Button onClick={() => connect.mutate()} disabled={!shop || !token || connect.isPending}>{connect.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plug className="mr-2 h-4 w-4" />}Connect</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">The token can only read orders. It is stored encrypted and you can disconnect at any time (also delete the app in Shopify).</p>
    </details>
    {review && <ReviewDialog order={review} go={go} onClose={() => setReview(null)} onSent={() => { setReview(null); qc.invalidateQueries({ queryKey: ['shopify-orders'] }); qc.invalidateQueries({ queryKey: ['reseller-orders-v2'] }); }} />}
  </div>;
};

const CsvTab = ({ go }: { go?: (s: ResellerSection) => void }) => {
  const qc = useQueryClient();
  const [site, setSite] = useState('');
  const [orders, setOrders] = useState<WebOrder[] | null>(null);
  const [review, setReview] = useState<WebOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const last = useRef('');
  const parse = async (text: string) => {
    setBusy(true);
    try { const d = await wo<{ orders: WebOrder[] }>({ action: 'csv_parse', csv: text, site }); setOrders(d.orders); last.current = text; }
    catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    if (f.size > 3_000_000) { toast.error('Choose a CSV file up to 3 MB.'); return; }
    await parse(await f.text());
  };
  return <div className="space-y-4">
    <div className="rounded-2xl border bg-white p-4">
      <p className="text-sm text-slate-600">Upload Shopify's order export (<strong>Orders → Export → CSV for Excel</strong>), or any website's orders in the <a className="font-semibold text-blue-700 hover:underline" href="/downloads/aziz-bazar-order-import-template.csv" download>Aziz Bazar template</a>. Items are matched by SKU or product name; nothing is sent until you press Send.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-1"><Label htmlFor="csv-site">Your website (so order numbers from different sites never mix)</Label><Input id="csv-site" placeholder="myshop.com" value={site} onChange={(e) => setSite(e.target.value)} /></div>
        <Button onClick={() => file.current?.click()} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}Choose CSV file</Button>
      </div>
      <input ref={file} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
    {orders && <OrderList orders={orders} onReview={setReview} />}
    {review && <ReviewDialog order={review} go={go} onClose={() => setReview(null)} onSent={() => { setReview(null); if (last.current) parse(last.current); qc.invalidateQueries({ queryKey: ['reseller-orders-v2'] }); }} />}
  </div>;
};

/** Reseller panel → Website orders: send orders from your own website (Shopify, CSV; WordPress has its own button). */
const ResellerWebsiteOrders = ({ go }: { go?: (s: ResellerSection) => void }) => {
  const [tab, setTab] = useState<'shopify' | 'csv'>('shopify');
  return (
    <div className="space-y-5">
      <PageHead icon={Globe} tone="violet" title="Website orders" sub="Orders from your own website reach Aziz Bazar in one click — you confirm with your customer first, then send." />
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border bg-white p-4 text-sm"><p className="flex items-center gap-2 font-bold"><Link2 className="h-4 w-4 text-violet-600" />WordPress / WooCommerce</p><p className="mt-1 text-slate-600">Install our plugin: a <strong>Send</strong> button appears next to every order in WooCommerce → Orders.</p>{go && <button type="button" className="mt-2 font-semibold text-blue-700 hover:underline" onClick={() => go('api-access')}>Get the plugin →</button>}</div>
        <div className="rounded-2xl border bg-white p-4 text-sm"><p className="flex items-center gap-2 font-bold"><ShoppingBag className="h-4 w-4 text-emerald-600" />Shopify</p><p className="mt-1 text-slate-600">Connect your store below; its open orders appear here with a Send button.</p></div>
        <div className="rounded-2xl border bg-white p-4 text-sm"><p className="flex items-center gap-2 font-bold"><FileSpreadsheet className="h-4 w-4 text-sky-600" />Any other website</p><p className="mt-1 text-slate-600">Upload an order CSV here, or let your developer use the API.</p><a className="mt-2 inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline" href="/developers#send-orders" target="_blank" rel="noreferrer">Developer guide <ExternalLink className="h-3.5 w-3.5" /></a></div>
      </div>
      <div role="tablist" aria-label="Order source" className="inline-flex rounded-xl border bg-white p-1">
        {([['shopify', 'Shopify'], ['csv', 'CSV file']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} type="button" onClick={() => setTab(id)} className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${tab === id ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{label}</button>)}
      </div>
      {tab === 'shopify' ? <ShopifyTab go={go} /> : <CsvTab go={go} />}
    </div>
  );
};

export default ResellerWebsiteOrders;
