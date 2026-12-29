import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, Menu, X } from 'lucide-react';
import { useSiteInfo } from '@/hooks/useSettings';

/**
 * Public developer documentation for the Reseller API v1 (/developers).
 * Standalone page (not the shop layout). The machine-readable spec is served at /api/reseller/v1/openapi.json
 * by the backend; keep both in step when the API changes.
 */

const API_ORIGIN = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/api\/?$/, '') || (typeof window !== 'undefined' ? window.location.origin : 'https://azizbazar.com');
const BASE = `${API_ORIGIN}/api/reseller/v1`;
const SPEC = `${BASE}/openapi.json`;

const NAV: { id: string; label: string; sub?: { id: string; label: string }[] }[] = [
  { id: 'intro', label: 'Introduction' },
  { id: 'quickstart', label: 'Quick start' },
  { id: 'auth', label: 'Authentication' },
  { id: 'conventions', label: 'Requests & responses' },
  { id: 'errors', label: 'Errors' },
  { id: 'limits', label: 'Rate limits' },
  { id: 'sync', label: 'Syncing a shop' },
  { id: 'ref', label: 'API reference', sub: [
    { id: 'get-me', label: 'GET /me' }, { id: 'get-shipping', label: 'GET /shipping' }, { id: 'get-products', label: 'GET /products' }, { id: 'get-product', label: 'GET /products/{id}' },
    { id: 'get-inventory', label: 'GET /inventory' }, { id: 'get-categories', label: 'GET /categories' }, { id: 'post-orders', label: 'POST /orders' }, { id: 'post-preview', label: 'POST /orders/preview' }, { id: 'get-orders', label: 'GET /orders' },
    { id: 'get-risk', label: 'GET /customers/risk' }, { id: 'get-order', label: 'GET /orders/{ref}' }, { id: 'post-note', label: 'POST /orders/{ref}/notes' }, { id: 'post-cancel', label: 'POST /orders/{ref}/cancel' }, { id: 'post-courier', label: 'POST /orders/{ref}/courier-status' }, { id: 'export', label: 'GET /export/{format}' },
  ] },
  { id: 'send-orders', label: 'Send to Aziz Bazar button' },
  { id: 'self-booked', label: 'Parcels you booked yourself' },
  { id: 'upgrade', label: 'Update an existing integration' },
  { id: 'money', label: 'How order money works' },
  { id: 'stages', label: 'Order stages' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'wordpress', label: 'WordPress plugin' },
  { id: 'shopify', label: 'Shopify' },
  { id: 'libraries', label: 'Code libraries' },
  { id: 'changelog', label: 'Changelog' },
];

// ---------------------------------------------------------------- small building blocks

const CopyBtn = ({ text }: { text: string }) => {
  const [ok, setOk] = useState(false);
  return <button type="button" aria-label="Copy code" onClick={() => { void navigator.clipboard?.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}
    className="absolute right-2 top-2 rounded-md bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white">{ok ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</button>;
};

const Code = ({ children, lang }: { children: string; lang?: string }) => (
  <div className="group relative my-3">
    {lang && <span className="absolute left-3 top-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{lang}</span>}
    <pre className={`overflow-x-auto rounded-xl bg-[#0B1120] p-4 ${lang ? 'pt-7' : ''} text-[13px] leading-relaxed text-slate-100`}><code>{children}</code></pre>
    <CopyBtn text={children} />
  </div>
);

const Tabs = ({ items }: { items: { label: string; code: string }[] }) => {
  const [i, setI] = useState(0);
  return <div className="my-3">
    <div role="tablist" aria-label="Code language" className="flex gap-1 rounded-t-xl bg-[#131B2E] px-2 pt-2">
      {items.map((t, k) => <button key={t.label} role="tab" type="button" aria-selected={i === k} onClick={() => setI(k)} className={`rounded-t-lg px-3 py-1.5 text-xs font-semibold ${i === k ? 'bg-[#0B1120] text-white' : 'text-slate-400 hover:text-white'}`}>{t.label}</button>)}
    </div>
    <div className="relative" role="tabpanel"><pre className="overflow-x-auto rounded-b-xl bg-[#0B1120] p-4 text-[13px] leading-relaxed text-slate-100"><code>{items[i].code}</code></pre><CopyBtn text={items[i].code} /></div>
  </div>;
};

const H2 = ({ id, children }: { id: string; children: ReactNode }) => <h2 id={id} className="scroll-mt-24 border-t border-slate-200 pt-10 text-2xl font-extrabold tracking-tight text-slate-900 first:border-0 first:pt-0">{children}</h2>;
const H3 = ({ id, children }: { id?: string; children: ReactNode }) => <h3 id={id} className="scroll-mt-24 pt-6 text-lg font-bold text-slate-900">{children}</h3>;
const P = ({ children }: { children: ReactNode }) => <p className="my-3 leading-7 text-slate-700">{children}</p>;
const C = ({ children }: { children: ReactNode }) => <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[13px] text-slate-800">{children}</code>;
const Note = ({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'amber' }) => <div className={`my-4 rounded-xl border p-4 text-sm leading-6 ${tone === 'amber' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>{children}</div>;

const Method = ({ m }: { m: 'GET' | 'POST' | 'PUT' }) => <span className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${m === 'GET' ? 'bg-emerald-100 text-emerald-800' : m === 'POST' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>{m}</span>;

type Param = [name: string, type: string, desc: ReactNode, required?: boolean];
const Params = ({ title = 'Parameters', rows }: { title?: string; rows: Param[] }) => (
  <div className="my-4">
    <p className="pb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</p>
    <table className="hidden w-full text-left text-sm sm:table">
      <thead className="border-b text-xs text-slate-500"><tr><th scope="col" className="py-2 pr-4 font-semibold">Name</th><th scope="col" className="py-2 pr-4 font-semibold">Type</th><th scope="col" className="py-2 font-semibold">Description</th></tr></thead>
      <tbody>{rows.map(([n, t, d, r]) => <tr key={n} className="border-b border-slate-100 align-top"><td className="py-2 pr-4 font-mono text-[13px] font-semibold text-slate-900">{n}{r && <span className="ml-1 font-sans text-[11px] font-bold text-red-600">required</span>}</td><td className="py-2 pr-4 font-mono text-xs text-slate-500">{t}</td><td className="py-2 text-slate-700">{d}</td></tr>)}</tbody>
    </table>
    <dl className="divide-y divide-slate-100 border-y border-slate-100 sm:hidden">{rows.map(([n, t, d, r]) => <div key={n} className="py-2.5 text-sm">
      <dt className="flex flex-wrap items-baseline gap-x-2"><span className="break-all font-mono text-[13px] font-semibold text-slate-900">{n}</span>{t && <span className="font-mono text-xs text-slate-500">{t}</span>}{r && <span className="text-[11px] font-bold text-red-600">required</span>}</dt>
      <dd className="mt-1 text-slate-700">{d}</dd>
    </div>)}</dl>
  </div>
);

const Endpoint = ({ id, m, path, title, children }: { id: string; m: 'GET' | 'POST' | 'PUT'; path: string; title: string; children: ReactNode }) => (
  <section aria-labelledby={`${id}-h`} className="pt-8">
    <h3 id={id} className="flex scroll-mt-24 flex-wrap items-center gap-2 text-lg font-bold text-slate-900"><span id={`${id}-h`}>{title}</span></h3>
    <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm"><Method m={m} /><span className="break-all text-slate-800">{path}</span></div>
    {children}
  </section>
);

// ---------------------------------------------------------------- examples

const productExample = `{
  "data": [
    {
      "id": "9b2f6c1e-5a3d-4f0e-9d8a-2c1b7e4f5a60",
      "sku": "SH-1",
      "slug": "cotton-shirt",
      "name": "Cotton Shirt",
      "short_description": "Soft everyday shirt",
      "description_html": "<p>Soft <b>cotton</b></p>",
      "description_text": "Soft cotton",
      "highlights": ["100% cotton", "Easy wash"],
      "categories": [{ "id": "…", "name": "Men", "slug": "men", "parent_id": null }],
      "brand": null,
      "images": [
        { "url": "https://azizbazar.com/storage/products/shirt-1.jpg", "alt": "Cotton Shirt", "position": 1 }
      ],
      "video_url": null,
      "retail_price": 800,
      "compare_price": 1000,
      "your_cost": 500,
      "suggested_price": 750,
      "min_selling_price": 510,
      "has_variants": true,
      "variants": [
        { "id": "4c1d…", "sku": "SH-1-4C1D2E", "size": "M", "color": null, "color_hex": null, "image": null, "stock": 5, "in_stock": true },
        { "id": "8e7f…", "sku": "SH-1-8E7F90", "size": "L", "color": null, "color_hex": null, "image": null, "stock": 0, "in_stock": false }
      ],
      "total_stock": 5,
      "in_stock": true,
      "updated_at": "2026-12-28T06:15:00Z"
    }
  ],
  "meta": { "page": 1, "per_page": 50, "total": 132, "total_pages": 3, "has_more": true }
}`;

const orderExample = `{
  "data": {
    "id": "0c5e9a…",
    "order_number": "RS-20261228-0042",
    "external_id": "WC-1001",
    "status": "pending",
    "stage": "pending_confirmation",
    "next_step": "Aziz Bazar will call to confirm",
    "customer": { "name": "Karim", "phone": "01712345678", "address": "House 5, Road 2, Mirpur, Dhaka" },
    "shipping_zone": "inside_dhaka",
    "items": [
      { "product_id": "9b2f…", "variant_id": "4c1d…", "name": "Cotton Shirt", "size": "M", "color": null, "quantity": 2, "your_cost_each": 500 }
    ],
    "money": {
      "customer_pays": 1560, "items": 1500, "delivery": 60,
      "your_cost": 1000, "packaging": 10, "your_profit": 490,
      "profit_state": "pending", "prepaid_reserved": 70
    },
    "courier": { "name": null, "consignment_id": null, "tracking_code": null, "status": null, "updated_at": null },
    "return_status": "none",
    "cancel_reason": null,
    "notes": [],
    "created_at": "2026-12-28T06:20:11Z",
    "delivered_at": null,
    "updated_at": "2026-12-28T06:20:11Z"
  }
}`;

const createOrder = {
  curl: `curl -X POST ${BASE}/orders \\
  -H "Authorization: Bearer $AZB_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: wc-1001" \\
  -d '{
    "external_id": "WC-1001",
    "customer": { "name": "Karim", "phone": "01712345678", "address": "House 5, Road 2, Mirpur, Dhaka" },
    "shipping_zone": "inside_dhaka",
    "items": [ { "product_id": "9b2f…", "variant_id": "4c1d…", "quantity": 2 } ],
    "sale_amount": 1500,
    "notes": "Call before delivery"
  }'`,
  php: `<?php
$res = (new GuzzleHttp\\Client())->post('${BASE}/orders', [
    'headers' => [
        'Authorization'   => 'Bearer ' . getenv('AZB_KEY'),
        'Idempotency-Key' => 'wc-' . $order->get_id(),
    ],
    'json' => [
        'external_id'   => (string) $order->get_id(),
        'customer'      => ['name' => 'Karim', 'phone' => '01712345678', 'address' => 'House 5, Road 2, Mirpur, Dhaka'],
        'shipping_zone' => 'inside_dhaka',
        'items'         => [['product_id' => '9b2f…', 'variant_id' => '4c1d…', 'quantity' => 2]],
        'sale_amount'   => 1500,
    ],
    'http_errors' => false,
]);
$body = json_decode((string) $res->getBody(), true);
if ($res->getStatusCode() >= 400) {
    // $body['error']['code'] e.g. insufficient_balance, out_of_stock, validation_failed
    throw new RuntimeException($body['error']['message']);
}
echo $body['data']['order_number']; // RS-20261228-0042`,
  js: `// Node.js 18+ (server side only — never put the key in browser code)
const res = await fetch('${BASE}/orders', {
  method: 'POST',
  headers: {
    Authorization: \`Bearer \${process.env.AZB_KEY}\`,
    'Content-Type': 'application/json',
    'Idempotency-Key': 'web-' + order.id,
  },
  body: JSON.stringify({
    external_id: String(order.id),
    customer: { name: 'Karim', phone: '01712345678', address: 'House 5, Road 2, Mirpur, Dhaka' },
    shipping_zone: 'inside_dhaka',
    items: [{ product_id: '9b2f…', variant_id: '4c1d…', quantity: 2 }],
    sale_amount: 1500,
  }),
});
const body = await res.json();
if (!res.ok) throw new Error(\`\${body.error.code}: \${body.error.message}\`);
console.log(body.data.order_number);`,
};

const listProducts = {
  curl: `curl "${BASE}/products?per_page=100&page=1" \\
  -H "Authorization: Bearer $AZB_KEY"`,
  php: `<?php
$page = 1;
do {
    $ch = curl_init('${BASE}/products?per_page=100&page=' . $page);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER     => ['Authorization: Bearer ' . getenv('AZB_KEY'), 'Accept: application/json'],
        CURLOPT_TIMEOUT        => 30,
    ]);
    $body = json_decode(curl_exec($ch), true);
    curl_close($ch);
    foreach ($body['data'] as $product) {
        save_product_in_my_shop($product); // create or update by $product['id']
    }
    $page++;
} while ($body['meta']['has_more']);`,
  js: `async function allProducts() {
  const out = [];
  for (let page = 1; ; page++) {
    const res = await fetch(\`${BASE}/products?per_page=100&page=\${page}\`, {
      headers: { Authorization: \`Bearer \${process.env.AZB_KEY}\` },
    });
    if (res.status === 429) { await new Promise(r => setTimeout(r, 1000 * Number(res.headers.get('Retry-After') || 5))); page--; continue; }
    const body = await res.json();
    if (!res.ok) throw new Error(body.error.message);
    out.push(...body.data);
    if (!body.meta.has_more) return out;
  }
}`,
};

const verify = {
  php: `<?php
// Your webhook URL, e.g. https://yourshop.com/azizbazar-webhook.php
$secret = getenv('AZB_WEBHOOK_SECRET');           // whsec_… from the reseller panel
$body   = file_get_contents('php://input');        // raw body — do not re-encode
$header = $_SERVER['HTTP_X_AZIZBAZAR_SIGNATURE'] ?? '';
parse_str(str_replace(',', '&', $header), $sig);   // ['t' => …, 'v1' => …]

$expected = hash_hmac('sha256', ($sig['t'] ?? '') . '.' . $body, $secret);
if (empty($sig['v1']) || !hash_equals($expected, $sig['v1']) || abs(time() - (int) $sig['t']) > 600) {
    http_response_code(401);
    exit('bad signature');
}

$event = json_decode($body, true);
if (already_processed($event['id'])) { http_response_code(200); exit; } // retries reuse the same id

switch ($event['event']) {
    case 'inventory.updated':
        foreach ($event['data']['items'] as $item) {
            $item['available'] ? update_my_stock_and_price($item) : hide_my_product($item['product_id']);
        }
        break;
    case 'product.created': import_product($event['data']['product']); break;
    case 'product.updated': update_product_details($event['data']['product']); break;
    case 'product.removed': hide_my_product($event['data']['product_id']); break;
    case 'order.created': case 'order.updated': case 'order.note_added':
        $o = $event['data']['order'];
        update_my_order($o['external_id'], $o['stage'], $o['courier']['tracking_code']);
        break;
}
http_response_code(200);`,
  js: `// Express — use the raw body for the signature
import crypto from 'node:crypto';
import express from 'express';
const app = express();

app.post('/azizbazar-webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const header = req.get('X-AzizBazar-Signature') || '';
  const sig = Object.fromEntries(header.split(',').map(p => p.split('=')));
  const expected = crypto.createHmac('sha256', process.env.AZB_WEBHOOK_SECRET)
    .update(\`\${sig.t}.\${req.body}\`).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(sig.v1 || '');
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b)
    && Math.abs(Date.now() / 1000 - Number(sig.t)) < 600;
  if (!ok) return res.status(401).send('bad signature');

  const event = JSON.parse(req.body);
  // event.id is unique per delivery — ignore ids you already handled
  if (event.event === 'inventory.updated') event.data.items.forEach(applyStockAndPrice);
  else if (event.event === 'product.created') importProduct(event.data.product);
  else if (event.event === 'product.updated') updateProduct(event.data.product);
  else if (event.event === 'product.removed') hideProduct(event.data.product_id);
  else if (event.event.startsWith('order.')) updateMyOrder(event.data.order);
  res.sendStatus(200);
});`,
};

// ---------------------------------------------------------------- page

const DeveloperDocs = () => {
  const { data: site } = useSiteInfo();
  const [menu, setMenu] = useState(false);
  const [active, setActive] = useState('intro');
  const siteName = (site as { name_en?: string } | undefined)?.name_en || 'Aziz Bazar';

  useEffect(() => { document.title = `Reseller API documentation — ${siteName}`; }, [siteName]);
  useEffect(() => {
    const ids = NAV.flatMap((n) => [n.id, ...(n.sub?.map((s) => s.id) ?? [])]);
    const io = new IntersectionObserver((es) => { const v = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) setActive(v.target.id); }, { rootMargin: '-80px 0px -70% 0px' });
    ids.forEach((id) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  const Nav = () => <nav aria-label="Documentation" className="space-y-0.5 text-sm">
    {NAV.map((n) => <div key={n.id}>
      <a href={`#${n.id}`} onClick={() => setMenu(false)} aria-current={active === n.id ? 'location' : undefined} className={`block rounded-lg px-3 py-1.5 ${active === n.id ? 'bg-orange-50 font-bold text-orange-800' : 'text-slate-700 hover:bg-slate-100'}`}>{n.label}</a>
      {n.sub && <div className="ml-3 border-l border-slate-200 pl-2">{n.sub.map((s) => <a key={s.id} href={`#${s.id}`} onClick={() => setMenu(false)} aria-current={active === s.id ? 'location' : undefined} className={`block rounded-md px-2 py-1 font-mono text-[12px] ${active === s.id ? 'font-bold text-orange-800' : 'text-slate-500 hover:text-slate-900'}`}>{s.label}</a>)}</div>}
    </div>)}
  </nav>;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-4 px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button type="button" className="rounded-lg p-2 hover:bg-slate-100 lg:hidden" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} onClick={() => setMenu((v) => !v)}>{menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
            <a href="/" className="whitespace-nowrap font-extrabold">{siteName}</a>
            <span className="hidden whitespace-nowrap rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-800 sm:inline">Reseller API v1</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <a href={SPEC} target="_blank" rel="noreferrer" className="hidden items-center gap-1 rounded-lg px-3 py-2 font-semibold text-slate-700 hover:bg-slate-100 sm:inline-flex">OpenAPI spec<ExternalLink className="h-3.5 w-3.5" /></a>
            <a href="/reseller" className="whitespace-nowrap rounded-lg bg-[#0B1120] px-3 py-2 font-semibold text-white hover:bg-slate-800">Reseller panel</a>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1400px] gap-10 px-4 lg:px-8">
        <aside className={`${menu ? 'fixed inset-x-0 bottom-0 top-16 z-20 block overflow-y-auto bg-white p-4' : 'hidden'} lg:sticky lg:top-16 lg:block lg:h-[calc(100vh-4rem)] lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:py-8`}><Nav /></aside>

        <main id="main" className="min-w-0 max-w-3xl flex-1 py-8 lg:py-10">
          <H2 id="intro">Aziz Bazar Reseller API</H2>
          <P>The Reseller API lets an Aziz Bazar reseller run their own online shop — custom-built, WordPress/WooCommerce, Shopify or anything else — on top of the Aziz Bazar catalogue. With one integration you can:</P>
          <ul className="my-3 list-disc space-y-1.5 pl-6 text-slate-700">
            <li><strong>Import every reseller product</strong> with title, description, photos, category, variants (size / colour), stock and prices.</li>
            <li><strong>Stay in sync instantly:</strong> webhooks tell your shop within about a minute when stock or a price changes, a product sells out, a new product is added or one is removed.</li>
            <li><strong>Send your customers' orders</strong> to Aziz Bazar, which packs and delivers them under the same rules as orders placed in the reseller panel.</li>
            <li><strong>Get order updates</strong> (confirmed, shipped, delivered, returned, tracking code) by webhook or by polling.</li>
          </ul>
          <P>It is a JSON REST API over HTTPS. Base URL:</P>
          <Code>{BASE}</Code>
          <Note>No coding? Use the <a className="font-bold underline" href="#wordpress">WordPress plugin</a> or the <a className="font-bold underline" href="#shopify">Shopify import file</a> from the reseller panel → <strong>API &amp; integrations</strong>.</Note>

          <H2 id="quickstart">Quick start</H2>
          <ol className="my-3 list-decimal space-y-2 pl-6 text-slate-700">
            <li>Sign in to the <a className="font-semibold text-orange-700 underline" href="/reseller">reseller panel</a> (an active <strong>Premium</strong> plan is required) and open <strong>API &amp; integrations</strong>.</li>
            <li>Press <strong>Create API key</strong> and copy the key (it starts with <C>rsk_</C> and is shown only once).</li>
            <li>Call the API from your server:</li>
          </ol>
          <Code lang="bash">{`curl ${BASE}/me \\
  -H "Authorization: Bearer rsk_your_key_here"`}</Code>
          <P>A <C>200</C> response with your business name means you are connected. Next, list products:</P>
          <Tabs items={[{ label: 'cURL', code: listProducts.curl }, { label: 'PHP', code: listProducts.php }, { label: 'Node.js', code: listProducts.js }]} />

          <H2 id="auth">Authentication</H2>
          <P>Every request (except the OpenAPI spec) needs your API key in the <C>Authorization</C> header:</P>
          <Code>{'Authorization: Bearer rsk_8f3c…'}</Code>
          <P>The header <C>X-Api-Key: rsk_…</C> is accepted too. A reseller can have up to <strong>5 named keys</strong> — use one per website or app (e.g. "WordPress shop", "Mobile app") so you can revoke one without breaking the others. Each key's requests and errors per day are shown in the panel. Keys work only while the reseller account is approved and the Premium plan is active.</P>
          <Note tone="amber"><strong>Keep the key on your server.</strong> Anyone with the key can see your prices and place orders that use your prepaid balance. Never put it in browser JavaScript, a mobile app bundle, or a public repository.</Note>

          <H2 id="conventions">Requests &amp; responses</H2>
          <ul className="my-3 list-disc space-y-1.5 pl-6 text-slate-700">
            <li>Send and receive JSON (<C>Content-Type: application/json</C>), UTF-8. Bangla text is returned as-is.</li>
            <li>Money is in Bangladeshi Taka (BDT) as numbers, e.g. <C>750</C> or <C>99.5</C>.</li>
            <li>Times are ISO-8601 in UTC, e.g. <C>2026-12-28T06:20:11Z</C>.</li>
            <li>Successful responses wrap results in <C>data</C>. Lists add <C>meta</C> with <C>page</C>, <C>per_page</C> (max 100), <C>total</C>, <C>total_pages</C> and <C>has_more</C>.</li>
            <li>Every response carries an <C>X-Request-Id</C> header — include it when you contact support.</li>
            <li>Ids are UUID strings. Unknown fields may be added in the future; ignore fields you do not use.</li>
          </ul>

          <H2 id="errors">Errors</H2>
          <P>Errors use normal HTTP status codes and one body shape:</P>
          <Code lang="json">{`{
  "error": {
    "code": "validation_failed",
    "message": "Some fields are missing or invalid.",
    "details": {
      "customer.phone": "Must be a Bangladeshi mobile number like 01712345678",
      "items.0.variant_id": "This product has sizes/colours: send variant_id"
    }
  }
}`}</Code>
          <Params title="Error codes" rows={[
            ['missing_api_key', '401', 'No key was sent.'], ['invalid_api_key', '401', 'The key is wrong or was revoked.'],
            ['account_inactive', '403', 'The reseller account is not approved.'], ['premium_required', '403', 'The Premium plan has ended. Renew it in the panel.'],
            ['not_found', '404', 'The product or order does not exist for you.'], ['idempotency_conflict', '409', 'An Idempotency-Key was reused with a different body.'],
            ['validation_failed', '422', <>See <C>details</C> for each field.</>], ['price_too_low', '422', <><C>sale_amount</C> is below cost + packaging.</>],
            ['insufficient_balance', '422', 'Prepaid balance (plus credit) cannot cover the reservation. Top up in the panel.'], ['credit_overdue', '422', 'Your credit is overdue; repay it first.'],
            ['out_of_stock', '422', 'Not enough stock for an item.'], ['order_rejected', '422', 'Any other reason the order was refused (message explains).'],
            ['rate_limited', '429', <>Too many requests; wait <C>Retry-After</C> seconds.</>], ['server_error', '500', 'Our fault. Retry later; contact support with the X-Request-Id.'],
          ]} />

          <H2 id="limits">Rate limits</H2>
          <P>Each key may make <strong>300 requests per minute</strong>. Responses include <C>X-RateLimit-Limit</C> and <C>X-RateLimit-Remaining</C>. Above the limit you get <C>429</C> with a <C>Retry-After</C> header (seconds). Fetch 100 products per page and use <C>/inventory</C> for stock checks to stay well inside the limit.</P>

          <H2 id="sync">Syncing a shop (recommended pattern)</H2>
          <P>Stock is the part that must never be wrong: if Aziz Bazar sells the last unit, your shop must stop selling it. Use all three layers below.</P>
          <ol className="my-3 list-decimal space-y-2 pl-6 text-slate-700">
            <li><strong>First import:</strong> page through <C>GET /products?per_page=100</C> until <C>has_more</C> is false. Store each product's <C>id</C> (and each variant's <C>id</C>) next to the product you create in your shop.</li>
            <li><strong>Instant updates by <a className="underline" href="#webhooks">webhook</a>:</strong> <C>inventory.updated</C> (stock or price changed, sold out, restocked), <C>product.created</C> (new product — import it), <C>product.updated</C> (title, photos, description, sizes changed), <C>product.removed</C> (hide it). They arrive within about a minute.</li>
            <li><strong>Safety-net sync</strong> (every 15–60 minutes, or when you cannot receive webhooks): <C>GET /inventory?updated_since=&lt;last run&gt;</C> returns every product whose stock or price changed, or that was added or removed; or send all your stored ids to <C>GET /inventory?ids=…</C> in batches of 100. <C>GET /products?updated_since=…</C> returns products whose content changed.</li>
            <li><strong>Check before you accept an order:</strong> at checkout, call <C>GET /inventory?ids=…</C> for the products in the cart and refuse quantities above <C>stock</C>. This closes the last minute between a sale on Aziz Bazar and the webhook.</li>
            <li><strong>Orders:</strong> when your customer orders, <C>POST /orders</C> with your own order id as <C>external_id</C>. If stock ran out in the meantime you get <C>422 out_of_stock</C> and nothing is charged. Follow the order by webhook or by polling <C>GET /orders?updated_since=…</C>.</li>
          </ol>
          <Note>Products without variants do not track stock (<C>total_stock</C> is <C>null</C> and <C>in_stock</C> is <C>true</C>); Aziz Bazar confirms availability when it calls to confirm the order.</Note>

          <H2 id="ref">API reference</H2>
          <P>Machine-readable OpenAPI 3.1 spec (for Postman, Insomnia or code generators): <a className="font-semibold text-orange-700 underline" href={SPEC} target="_blank" rel="noreferrer">{SPEC}</a></P>

          <Endpoint id="get-me" m="GET" path="/me" title="Your account">
            <P>Business name, plan, balances and the order rules. Use it as a connection test.</P>
            <Code lang="json">{`{
  "data": {
    "reseller_id": "…", "business_name": "Rafi Mart", "store_name": "Rafi Mart",
    "plan": { "premium": true, "name": "Premium (Monthly)", "renews_or_ends_at": "2027-01-27T00:00:00Z", "auto_renew": true },
    "balances": { "prepaid": 1000, "pending_profit": 490, "withdrawable": 1250, "credit_available": 0 },
    "rules": { "currency": "BDT", "packaging_cost": 10, "delivery_charges": { "inside_dhaka": 60, "outside_dhaka": 120 }, "min_selling_price": "…", "prepaid": "…" },
    "api_key": { "prefix": "rsk_8f3c1a2b", "created_at": "2026-12-28T05:00:00Z" }
  }
}`}</Code>
          </Endpoint>

          <Endpoint id="get-shipping" m="GET" path="/shipping" title="Delivery zones and charges">
            <P>Same <C>rules</C> object plus <C>zones</C>: <C>inside_dhaka</C> (Dhaka city) and <C>outside_dhaka</C> (rest of Bangladesh) with their delivery charge. Show these charges at your checkout.</P>
          </Endpoint>

          <Endpoint id="get-products" m="GET" path="/products" title="List products">
            <P>All products Aziz Bazar offers to resellers, sorted by name.</P>
            <Params title="Query parameters" rows={[
              ['page', 'integer', 'Page number, default 1.'], ['per_page', 'integer', 'Default 50, max 100.'],
              ['updated_since', 'date-time', 'Only products changed after this time.'], ['category', 'string', 'Category id or slug; includes its direct sub-categories.'],
              ['search', 'string', 'Matches name or SKU.'], ['ids', 'string', 'Comma-separated ids (max 100).'], ['in_stock', 'boolean', <><C>true</C> to skip sold-out products.</>],
            ]} />
            <Params title="Product fields" rows={[
              ['id', 'string', 'Use this to link your product to ours.'], ['sku', 'string', <>Our SKU, or a generated <C>AZB-…</C> code.</>],
              ['name / slug', 'string', 'Title and URL-friendly name.'], ['short_description', 'string|null', 'One-line summary.'],
              ['description_html', 'string|null', 'Full description (HTML).'], ['description_text', 'string', 'Same description as plain text.'],
              ['highlights', 'string[]', 'Bullet points.'], ['categories', 'object[]', 'id, name, slug, parent_id.'], ['brand', 'object|null', 'id, name, slug.'],
              ['images', 'object[]', 'Absolute url, alt, position (1 = main photo). You may download and host them yourself.'],
              ['retail_price', 'number', 'Price on the Aziz Bazar shop.'], ['compare_price', 'number|null', 'Crossed-out "regular" price, if any.'],
              ['your_cost', 'number', 'What Aziz Bazar charges you per unit.'], ['suggested_price', 'number|null', 'Our suggested selling price.'],
              ['min_selling_price', 'number', 'your_cost + packaging, for a one-unit order.'], ['variants', 'object[]', 'id, sku, size, color, color_hex, image, stock, in_stock.'],
              ['total_stock', 'integer|null', 'Sum of variant stock; null when the product has no variants.'], ['in_stock', 'boolean', 'Can be ordered now.'], ['updated_at', 'date-time', 'Last change.'],
            ]} />
            <Code lang="json">{productExample}</Code>
          </Endpoint>

          <Endpoint id="get-product" m="GET" path="/products/{id}" title="Get one product">
            <P><C>id</C> may be the product id or slug. Returns <C>404 not_found</C> if the product is not offered to resellers.</P>
          </Endpoint>

          <Endpoint id="get-inventory" m="GET" path="/inventory" title="Stock and price feed">
            <P>A light response for frequent syncing. Send <C>ids</C> (up to 100) — every id gets an answer, and products no longer offered come back as <C>{'{ "product_id": "…", "available": false }'}</C>. Alternatively send <C>updated_since</C>.</P>
            <Code lang="json">{`{
  "data": [
    { "product_id": "9b2f…", "available": true, "retail_price": 800, "compare_price": 1000, "your_cost": 500,
      "suggested_price": 750, "min_selling_price": 510, "total_stock": 5, "in_stock": true,
      "variants": [ { "id": "4c1d…", "stock": 5, "in_stock": true }, { "id": "8e7f…", "stock": 0, "in_stock": false } ] },
    { "product_id": "71aa…", "available": false }
  ],
  "meta": { "generated_at": "2026-12-28T06:30:00Z" }
}`}</Code>
          </Endpoint>

          <Endpoint id="get-categories" m="GET" path="/categories" title="Categories">
            <P>Active categories that contain reseller products, with <C>id</C>, <C>name</C>, <C>slug</C>, <C>parent_id</C>, <C>image</C> and <C>product_count</C>. Build your menu from <C>parent_id</C>.</P>
          </Endpoint>

          <Endpoint id="post-orders" m="POST" path="/orders" title="Send an order">
            <P>Places an order exactly as the reseller panel does. Aziz Bazar calls the customer to confirm, packs, books the courier and collects cash on delivery.</P>
            <Params title="Body" rows={[
              ['external_id', 'string', <>Your own order id (max 100), unique per reseller. Use <C>yourdomain#orderid</C> (e.g. <C>myshop.com#1234</C>) so two websites never collide. A second request with the same value returns the first order instead of creating another.</>],
              ['external_number', 'string', 'Your order number as your customer sees it (shown in the panel).'], ['source_site', 'string', <>Your website domain, e.g. <C>myshop.com</C>.</>],
              ['customer.name', 'string', 'Customer name.', true], ['customer.phone', 'string', <>Bangladeshi mobile <C>01XXXXXXXXX</C> (<C>+880…</C> accepted).</>, true],
              ['customer.address', 'string', 'Full delivery address with area and district.', true], ['shipping_zone', 'string', <><C>inside_dhaka</C> or <C>outside_dhaka</C>.</>, true],
              ['items[].product_id', 'string', 'Product id.', true], ['items[].variant_id', 'string', 'Required when the product has variants.'], ['items[].quantity', 'integer', '1–999.', true],
              ['sale_amount', 'number', <>What your customer pays for the items, <strong>without</strong> delivery. At least Σ(your_cost × qty) + packaging. Send this <strong>or</strong> <C>customer_total</C>.</>],
              ['customer_total', 'number', <>Instead of <C>sale_amount</C>: everything your customer was charged for these items <strong>including</strong> delivery (your website's order total). <C>sale_amount = customer_total − Aziz Bazar delivery</C>, so the courier collects exactly what your customer was told.</>],
              ['customer_paid', 'number', <>What the customer already paid <strong>you</strong> (advance or online). The courier collects only the rest. Default 0.</>],
              ['notes', 'string', 'Delivery instructions (max 1000).'],
              ['courier', 'object', <>Only when <strong>you already booked</strong> the parcel with your own courier: <C>{'{ provider, consignment_id, tracking_code }'}</C>. See <a className="underline" href="#self-booked">Parcels you booked yourself</a>.</>],
            ]} />
            <Params title="Headers" rows={[['Idempotency-Key', 'string', 'Optional unique string per order attempt (max 120). Safe retries even without external_id.']]} />
            <Tabs items={[{ label: 'cURL', code: createOrder.curl }, { label: 'PHP', code: createOrder.php }, { label: 'Node.js', code: createOrder.js }]} />
            <P>Response <C>201 Created</C> (or <C>200</C> with <C>meta.duplicate: true</C> for a retry):</P>
            <Code lang="json">{orderExample}</Code>
            <Note>If the request times out, simply send it again with the same <C>external_id</C> / <C>Idempotency-Key</C>. You will never be charged twice.</Note>
          </Endpoint>

          <Endpoint id="post-preview" m="POST" path="/orders/preview" title="Preview an order (nothing is placed)">
            <P>Same body and checks as <C>POST /orders</C>, but nothing is created, charged or reserved. Returns whether the order would be accepted right now, every problem found (<C>out_of_stock</C>, <C>price_too_low</C>, <C>insufficient_balance</C>, <C>credit_overdue</C>) and the exact money. Use it at your checkout, and to test your integration safely.</P>
            <Code lang="json">{`{
  "data": {
    "can_place": false,
    "problems": [ { "code": "out_of_stock", "item": 0, "message": "Not enough stock for Cotton Shirt (only 1 left)" } ],
    "money": { "customer_pays": 1560, "items": 1500, "delivery": 60, "your_cost": 1000, "packaging": 10,
               "your_profit": 490, "prepaid_reserved": 70, "own_courier": false, "prepaid_balance": 930, "credit_available": 0 }
  }
}`}</Code>
          </Endpoint>

          <Endpoint id="get-orders" m="GET" path="/orders" title="List orders">
            <Params title="Query parameters" rows={[
              ['page / per_page', 'integer', 'Paging (max 100).'], ['updated_since', 'date-time', 'Orders changed after this time — ideal for polling.'],
              ['stage', 'string', <>One <a className="underline" href="#stages">stage</a>.</>], ['status', 'string', 'Raw status, comma separated.'], ['external_id', 'string', 'Find by your order id.'],
            ]} />
          </Endpoint>

          <Endpoint id="get-risk" m="GET" path="/customers/risk" title="Customer delivery record (?phone=01712345678)">
            <P>Before you send an order, see how this customer's earlier parcels went: delivered and returned parcels across Bangladeshi couriers (when available) and their orders with Aziz Bazar. Counts only — no names or addresses. <C>level</C> is <C>new</C>, <C>low</C>, <C>medium</C> (some returns — call first) or <C>high</C>.</P>
            <Code lang="json">{`{ "data": { "phone": "01712345678", "level": "low",
  "aziz_bazar": { "orders": 3, "delivered": 3, "returned": 0, "cancelled": 0 },
  "couriers": { "total": 12, "delivered": 11, "failed": 1, "success_rate": 92, "rating": "excellent" } } }`}</Code>
          </Endpoint>

          <Endpoint id="get-order" m="GET" path="/orders/{ref}" title="Get one order">
            <P><C>ref</C> can be the order <C>id</C>, the order number (<C>RS-…</C>) or <C>ext:&lt;your external_id&gt;</C>, e.g. <C>/orders/ext:WC-1001</C>.</P>
          </Endpoint>

          <Endpoint id="post-note" m="POST" path="/orders/{ref}/notes" title="Add a note">
            <P>Message the Aziz Bazar team about an order (changes, cancellation requests, questions) or leave an instruction for the delivery rider. Team replies arrive as <C>notes</C> with <C>from: "aziz_bazar"</C> and trigger an <C>order.note_added</C> webhook.</P>
            <Code lang="json">{`POST /orders/RS-20261228-0042/notes
{ "text": "Customer wants size L instead of M", "for": "team" }`}</Code>
            <P><C>for: "rider"</C> before the parcel is booked attaches the note to the parcel (<C>meta.sent_to_courier: true</C>); after booking, the team passes it on.</P>
          </Endpoint>

          <Endpoint id="post-cancel" m="POST" path="/orders/{ref}/cancel" title="Cancel an order">
            <P>Body (optional): <C>{'{ "reason": "Customer changed mind" }'}</C>.</P>
            <ul className="my-3 list-disc space-y-1.5 pl-6 text-slate-700">
              <li><strong>Not confirmed yet</strong> (stage <C>pending_confirmation</C>, not on hold): cancelled at once; the prepaid reservation and the stock are given back. <C>200</C>, <C>meta.result: "cancelled"</C>.</li>
              <li><strong>Already confirmed / packed / shipped:</strong> a cancellation request goes to the Aziz Bazar team (<C>202</C>, <C>meta.result: "requested"</C>). You get <C>order.updated</C> when they act.</li>
              <li>Delivered or returned orders: <C>422 not_cancellable</C>. Cancelling twice is safe (<C>already_cancelled</C>).</li>
            </ul>
          </Endpoint>

          <Endpoint id="post-courier" m="POST" path="/orders/{ref}/courier-status" title="Report your own courier's status">
            <P>Only for parcels <a className="underline" href="#self-booked">you booked yourself</a>, after Aziz Bazar has handed them to your courier. Body: <C>{'{ "status": "…" }'}</C> — <C>in_transit</C>, <C>out_for_delivery</C>, <C>hold</C>, <C>delivered</C>, <C>return_in_transit</C> or <C>returned</C>. Returns the order. Errors: <C>not_self_booked</C>, <C>not_handed_over</C>. It never moves money.</P>
          </Endpoint>

          <Endpoint id="export" m="GET" path="/export/{format}" title="Catalogue as an import file">
            <P><C>format</C> = <C>shopify</C> or <C>woocommerce</C>. Returns a CSV (UTF-8) ready for the platform's product importer. <C>pricing</C> = <C>suggested</C> | <C>retail</C> | <C>markup_percent</C> | <C>markup_fixed</C> with <C>value</C> for markups. Prices are never set below cost + packaging.</P>
          </Endpoint>

          <H2 id="send-orders">A “Send to Aziz Bazar” button in your admin</H2>
          <P>Your customer orders on your website; you confirm with them your own way. For an order you want Aziz Bazar to deliver, put a button next to it in your admin that does this:</P>
          <ol className="my-3 list-decimal space-y-2 pl-6 text-slate-700">
            <li>Build the body from your order: <C>external_id = "yourdomain#" + order id</C>, <C>external_number</C>, <C>source_site</C>, the customer, <C>shipping_zone</C>, the Aziz Bazar items (product_id / variant_id from your import), and <C>customer_total</C> = your order total (or <C>sale_amount</C> when the order also has your own products — then Aziz Bazar sends its items as a separate parcel and collects their price plus its delivery charge). If the customer paid online or gave an advance, send it as <C>customer_paid</C>.</li>
            <li><C>POST /orders/preview</C> and <C>GET /customers/risk</C>: show your staff what the courier collects, your profit, the prepaid hold, any problem (out of stock, price too low, prepaid too low) and the customer's record.</li>
            <li>On confirm, <C>POST /orders</C> with the same body. Store the returned <C>id</C> and <C>order_number</C> on your order; a retry with the same <C>external_id</C> never creates a second order.</li>
            <li>Keep the status in sync with <a className="font-semibold text-blue-700 hover:underline" href="#webhooks">webhooks</a> (<C>order.updated</C>) or by polling <C>GET /orders?updated_since=…</C>. If your customer cancels, call <C>POST /orders/{'{ref}'}/cancel</C>.</li>
          </ol>
          <Note>No code needed: WordPress/WooCommerce resellers get this button from our plugin; Shopify resellers connect their store in the reseller panel → <strong>Website orders</strong>; any other website can upload an order CSV there.</Note>

          <H2 id="self-booked">Parcels you booked yourself</H2>
          <P>There are two ways to send an order:</P>
          <div className="my-4 overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><tbody>
            {[['', 'Aziz Bazar books the courier', 'You already booked your courier'], ['What you send', 'No courier field', 'courier { provider, consignment_id, tracking_code }'], ['Taken from prepaid', 'Delivery charge + packaging', 'Your product cost + packaging'], ['Who collects the cash', 'Aziz Bazar; your profit is paid to you', 'Your courier pays you directly'], ['Tracking', 'Automatic, by webhook or GET', 'From your courier (you may report it to us)'], ['Returns', 'Come back to Aziz Bazar', 'Go to you']].map(([a, b, c], i) =>
              <tr key={i} className="border-b border-slate-100 align-top"><th scope="row" className="py-2 pr-4 text-left font-semibold text-slate-700">{a}</th><td className={`py-2 pr-4 ${i ? '' : 'font-semibold'}`}>{b}</td><td className={`py-2 ${i ? '' : 'font-semibold'}`}>{c}</td></tr>)}
          </tbody></table></div>
          <Code lang="json">{`{
  "external_id": "myshop.com#1234",
  "customer": { "name": "Karim", "phone": "01712345678", "address": "House 5, Mirpur, Dhaka" },
  "shipping_zone": "inside_dhaka",
  "items": [ { "product_id": "…", "variant_id": "…", "quantity": 2 } ],
  "customer_total": 1600,
  "courier": { "provider": "steadfast", "consignment_id": "123456789", "tracking_code": "ABC123" }
}`}</Code>
          <ul className="my-3 list-disc space-y-1.5 pl-6 text-slate-700">
            <li>You need the full amount (your_cost × quantity + packaging) as real prepaid balance. Credit is not used. There is no delivery charge, and <C>customer_total</C> / <C>sale_amount</C> is what your courier collects for you.</li>
            <li>Aziz Bazar confirms, packs and hands the parcel to your courier. Make sure your courier will pick it up from Aziz Bazar.</li>
            <li>Cancelled before we hand it over: the money returns to prepaid. After handover it is not returned, even if the parcel comes back to you.</li>
            <li>One <C>consignment_id</C> can be used on one order only (<C>duplicate_parcel</C>).</li>
            <li>Aziz Bazar cannot see your courier account. After handover you may report progress with <C>POST /orders/{'{ref}'}/courier-status</C> and <C>{'{ "status": "delivered" }'}</C> (<C>in_transit</C>, <C>out_for_delivery</C>, <C>hold</C>, <C>delivered</C>, <C>return_in_transit</C>, <C>returned</C>). It never moves money.</li>
          </ul>

          <H2 id="upgrade">Update an existing integration (v1.4)</H2>
          <P>Nothing breaks: orders sent without <C>courier</C> work as before. To add the new features:</P>
          <ol className="my-3 list-decimal space-y-2 pl-6 text-slate-700">
            <li>When an order is accepted, set your own order status to <strong>Sent to Aziz Bazar</strong> and store the returned <C>id</C>.</li>
            <li>Keep statuses current from <C>order.updated</C> webhooks or <C>GET /orders?updated_since=…</C>: show <C>stage</C>, <C>courier.tracking_code</C> and <C>notes</C>.</li>
            <li>If your staff book their own courier, add fields for courier name, parcel ID and tracking code to your send screen and pass them as <C>courier</C>. Call <C>/orders/preview</C> first to show the amount that will be taken.</li>
            <li>For those orders, update the status from your courier's own API, and optionally report it with <C>courier-status</C>.</li>
            <li>WordPress users only need to update the plugin to 1.4.</li>
          </ol>

          <H2 id="money">How order money works</H2>
          <P>Example: you sell 2 shirts (your_cost 500 each) for 1,500, delivery inside Dhaka 60, packaging 10.</P>
          <div className="my-4 overflow-x-auto"><table className="w-full min-w-[420px] text-sm"><tbody>
            {[['Customer pays the courier', '1,500 + 60 = 1,560'], ['Your cost', '2 × 500 = 1,000'], ['Packaging', '10'], ['Your profit', '1,500 − 1,000 − 10 = 490'], ['Reserved from prepaid when ordering', '60 + 10 = 70 (returned if cancelled before pickup)']].map(([a, b]) =>
              <tr key={a} className="border-b border-slate-100"><th scope="row" className="py-2 pr-4 text-left font-semibold text-slate-700">{a}</th><td className="py-2 font-mono text-slate-900">{b}</td></tr>)}
          </tbody></table></div>
          <H3>When the customer already paid you</H3>
          <P>Same order, the customer paid you 500 by bKash (<C>customer_paid: 500</C>): the courier collects 1,560 − 500 = <strong>1,060</strong>. Your profit is still 490, but you already hold 500, so on delivery Aziz Bazar credits 490 − 500 = 0 to you, and the extra 10 is held from prepaid with the delivery reservation (60 + 10 + 10 = 80). If the order is cancelled or returned the 10 comes back to prepaid — you refund your customer. Paid in full online (<C>customer_paid: 1560</C>): the courier collects 0 and 1,560 − 490 = 1,070 is held from prepaid on top of the usual 70 (it covers your cost, packaging and delivery that the courier no longer collects).</P>
          <P>Profit is <C>pending</C> until the customer receives the parcel, then becomes withdrawable (<C>credited</C>). If the order is returned, the profit is <C>void</C>. With your own courier (your courier account, or a parcel you booked yourself) the product cost plus packaging is reserved instead, and no profit is paid out because you collect the money. Top up prepaid in the reseller panel.</P>

          <H2 id="stages">Order stages</H2>
          <Params title="stage" rows={[
            ['pending_confirmation', '', 'New; Aziz Bazar will call the customer.'], ['on_hold', '', 'Paused (e.g. customer asked to wait).'], ['confirmed', '', 'Confirmed, being prepared.'],
            ['ready_to_ship', '', 'Packed, courier being booked.'], ['pickup_pending', '', 'Booked, waiting for courier pickup (consignment_id set).'],
            ['in_transit', '', 'With the courier (tracking_code set).'], ['delivery_pending', '', 'Delivery attempt failed; courier will retry.'], ['delivered', '', 'Received by the customer. Final.'],
            ['return_in_transit', '', 'Coming back.'], ['returned', '', 'Returned to Aziz Bazar. Final.'], ['cancelled', '', 'Cancelled before shipping. Final.'],
          ]} />
          <P>Map stages to your shop's statuses, e.g. WooCommerce: <C>delivered</C> → Completed, <C>cancelled</C>/<C>returned</C> → Cancelled, everything else → Processing.</P>

          <H2 id="webhooks">Webhooks</H2>
          <P>Set an <strong>https</strong> URL in the panel (or <C>PUT /webhook</C> with <C>{'{ "url": "https://…" }'}</C>). Aziz Bazar checks for changes every minute and POSTs an event to that URL for catalogue changes and for changes to your orders. You can have <strong>up to 5 webhooks</strong> — one per website. <C>PUT /webhook</C> creates or updates the webhook <em>for that URL only</em> (<C>201</C> with its <C>secret</C> when new; send <C>rotate_secret: true</C> for a new secret), <C>GET /webhooks</C> lists them, <C>DELETE /webhook?url=…</C> removes one, <C>POST /webhook/test?url=…</C> sends a <C>ping</C>.</P>
          <Params title="Events" rows={[
            ['inventory.updated', 'items[]', <>Stock or price changed for one or more products (sold out, restocked, new price, new product). <C>items</C> has the same shape as <a className="underline" href="#get-inventory">/inventory</a>, up to 500 per event; <C>available: false</C> means hide it.</>],
            ['product.created', 'product', 'A product was added to the reseller list (or offered again). Import it if you want all products.'],
            ['product.updated', 'product', 'Title, description, photos, categories or sizes/colours changed.'],
            ['product.removed', 'product_id', 'No longer offered to resellers. Hide or unpublish it.'],
            ['order.created', 'order', 'An order of yours was created (by the API, the panel or a landing page).'],
            ['order.updated', 'order', 'Status, stage, courier, tracking, return or profit changed.'],
            ['order.note_added', 'order', 'The Aziz Bazar team replied on the order.'],
            ['ping', 'message', 'Test from the panel or POST /webhook/test.'],
          ]} />
          <Code lang="json">{`POST https://yourshop.com/azizbazar-webhook
X-AzizBazar-Event: inventory.updated
X-AzizBazar-Delivery: 9a41d3c2-…
X-AzizBazar-Signature: t=1766903000,v1=1f0e9b…

{
  "id": "9a41d3c2-…",
  "event": "inventory.updated",
  "created_at": "2026-12-28T07:03:20Z",
  "data": {
    "items": [
      { "product_id": "9b2f…", "available": true, "your_cost": 500, "suggested_price": 750, "min_selling_price": 510,
        "retail_price": 800, "compare_price": 1000, "total_stock": 3, "in_stock": true,
        "variants": [ { "id": "4c1d…", "stock": 3, "in_stock": true }, { "id": "8e7f…", "stock": 0, "in_stock": false } ] },
      { "product_id": "71aa…", "available": false }
    ]
  }
}`}</Code>
          <Code lang="json">{`POST https://yourshop.com/azizbazar-webhook
X-AzizBazar-Event: order.updated
X-AzizBazar-Delivery: 5f0c2b9e-…
X-AzizBazar-Signature: t=1766903000,v1=6b1f0c…

{
  "id": "5f0c2b9e-…",
  "event": "order.updated",
  "created_at": "2026-12-28T07:03:20Z",
  "data": { "order": { …same object as GET /orders/{ref}… } }
}`}</Code>
          <ul className="my-3 list-disc space-y-1.5 pl-6 text-slate-700">
            <li>Events: <C>order.created</C>, <C>order.updated</C>, <C>order.note_added</C>, and <C>ping</C> (the panel's test button / <C>POST /webhook/test</C>).</li>
            <li>Answer with any <C>2xx</C> within 10 seconds. Otherwise we retry after 1, 5, 30, 120 and 360 minutes; the panel shows every delivery and lets you resend failed ones.</li>
            <li>The same delivery can arrive more than once — use <C>id</C> to ignore repeats.</li>
            <li>Every payload is built <strong>when it is sent</strong> and carries the current state (stock, price, status), not a list of changes. A late retry therefore never brings back an old stock figure — just apply what you receive.</li>
            <li>Verify <C>X-AzizBazar-Signature</C>: HMAC-SHA256 of <C>{'"<t>.<raw body>"'}</C> with your signing secret (<C>whsec_…</C>, in the panel), compared in constant time; reject timestamps older than 10 minutes.</li>
          </ul>
          <Tabs items={[{ label: 'PHP', code: verify.php }, { label: 'Node.js', code: verify.js }]} />

          <H2 id="wordpress">WordPress / WooCommerce plugin</H2>
          <P>The free <strong>Aziz Bazar Reseller Sync</strong> plugin does all of the above without code. Download it from the reseller panel → API &amp; integrations.</P>
          <ol className="my-3 list-decimal space-y-2 pl-6 text-slate-700">
            <li>WordPress admin → Plugins → Add New → Upload Plugin → choose <C>azizbazar-reseller-sync.zip</C> → Activate (WooCommerce must be active).</li>
            <li>WooCommerce → <strong>Aziz Bazar</strong> → Settings: paste your API key → <strong>Test connection</strong>. Choose how your prices are set (suggested, shop price, cost + %, cost + fixed).</li>
            <li>Import tab: search or filter, tick products (or <strong>Select all</strong>) → <strong>Import</strong>. Photos go into your Media Library; sizes/colours become variations.</li>
            <li>Stock, prices, new products and removed products update <strong>instantly</strong> by webhook (HTTPS sites), with a scheduled full sync as a safety net. New Aziz Bazar products are added automatically (or as drafts, or not at all — your choice). Products we stop offering are set to draft and published again if they come back.</li>
            <li>A live stock check in the cart and at checkout stops customers from ordering what Aziz Bazar has just sold out.</li>
            <li>Cancel a WooCommerce order that was sent and it is cancelled here too (or a cancellation request goes to the team if it was already confirmed).</li>
            <li>Orders: a <strong>Send</strong> button in the Aziz Bazar column of WooCommerce → Orders (and on each order), plus a bulk <strong>Send to Aziz Bazar</strong> action. A review window shows the products, the customer's delivery record, what the courier collects, your profit and the prepaid hold, with every problem and its fix, before anything is sent — or choose one-click sending when nothing needs a look. Online / advance payments are taken off what the courier collects; products you created yourself can be linked to an Aziz Bazar product once, right from the order; orders changed after sending are flagged; cancelled orders can be sent again. Or turn on automatic sending for Processing orders.</li>
            <li>The Aziz Bazar order number, status and tracking code appear on the order (optionally also for your customer), and delivered orders are marked Completed.</li>
            <li>Updates itself: WordPress shows <strong>Update available</strong> as soon as we publish a new version.</li>
          </ol>
          <P>Requirements: WordPress 6.0+, WooCommerce 7.0+, PHP 7.4+, HTTPS. Compatible with WooCommerce High-Performance Order Storage.</P>

          <H2 id="shopify">Shopify</H2>
          <P><strong>Products:</strong> download the Shopify file from the reseller panel (or <C>GET /export/shopify</C>) and import it in Shopify admin → <strong>Products → Import</strong>. Titles, descriptions, photos, sizes/colours, stock and your chosen prices are filled in, with our SKUs.</P>
          <P><strong>Orders:</strong> reseller panel → <strong>Website orders</strong> → connect your store with a custom-app token that can only read orders (Shopify admin → Settings → Apps and sales channels → Develop apps → create an app → Admin API scope <C>read_orders</C> → Install → copy the <C>shpat_…</C> token). Your open, unfulfilled orders then appear in the panel, matched to our products by SKU, each with <strong>Review &amp; send</strong>. Without connecting, you can upload Shopify's order export CSV on the same page.</P>

          <H2 id="libraries">Code libraries</H2>
          <P>Single-file clients with retries, idempotency and webhook signature checks — copy them into your project:</P>
          <ul className="my-3 list-disc space-y-1.5 pl-6 text-slate-700">
            <li><a className="font-semibold text-blue-700 hover:underline" href="/downloads/azizbazar-api-php.zip" download>azizbazar-api-php.zip</a> (azizbazar-api.php) — PHP 7.4+ (cURL). <C>{"$az = new AzizBazarApi('rsk_…'); $az->previewOrder($body); $az->sendOrder($body);"}</C></li>
            <li><a className="font-semibold text-blue-700 hover:underline" href="/downloads/azizbazar-api.mjs" download>azizbazar-api.mjs</a> — Node.js 18+ (fetch). <C>const az = new AzizBazarApi(process.env.AZB_KEY); await az.sendOrder(body);</C></li>
          </ul>

          <H2 id="changelog">Changelog</H2>
          <ul className="my-3 list-disc space-y-1.5 pl-6 text-slate-700">
            <li><strong>v1.4 — 29 Dec 2026:</strong> send parcels you booked with your own courier (<C>courier</C> on <C>POST /orders</C>), <C>POST /orders/{'{ref}'}/courier-status</C>, <C>courier.booked_by</C>. Own-courier orders now reserve product cost plus packaging. WordPress plugin 1.4 (own-courier fields, “Sent to Aziz Bazar” order status).</li>
            <li><strong>v1.3 — 28 Dec 2026:</strong> “Send to Aziz Bazar” from your own admin: <C>customer_total</C> (courier collects what your website charged), <C>customer_paid</C> (advance / online payment taken off), <C>source_site</C> and <C>external_number</C>, <C>GET /customers/risk</C>; orders show <C>source</C>, <C>courier_collects</C> and <C>paid_to_you_on_delivery</C>. WordPress plugin 1.3 (Send button in the orders list, bulk send, review window, automatic updates). Shopify store connection and order CSV upload in the reseller panel. PHP and Node.js libraries.</li>
            <li><strong>v1.2 — 28 Dec 2026:</strong> up to 5 named API keys and 5 webhooks per reseller (one per website), <C>POST /orders/preview</C>, <C>POST /orders/{'{ref}'}/cancel</C>, <C>GET /webhooks</C>, <C>DELETE /webhook</C>, daily usage per key in the panel. WordPress plugin 1.2 (cancelling a WooCommerce order cancels it here; the plugin manages only its own webhook).</li>
            <li><strong>v1.1 — 28 Dec 2026:</strong> product webhooks (<C>inventory.updated</C>, <C>product.created</C>, <C>product.updated</C>, <C>product.removed</C>); webhook payloads always carry the current state; <C>updated_since</C> now also covers stock changes and removed products. WordPress plugin 1.1.</li>
            <li><strong>v1.0 — 28 Dec 2026:</strong> products, inventory, categories, shipping, orders (idempotent), order notes, webhooks, Shopify/WooCommerce export, OpenAPI spec. The older <C>/api/reseller-products/v1</C> endpoint keeps working.</li>
          </ul>
          <p className="mt-12 border-t pt-6 text-sm text-slate-500">Questions? Contact Aziz Bazar from the reseller panel → Support, and include the <C>X-Request-Id</C> of the request.</p>
        </main>
      </div>
    </div>
  );
};

export default DeveloperDocs;
