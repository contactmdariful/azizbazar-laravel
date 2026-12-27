import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BookOpen, Check, CheckCircle2, Code2, Copy, Download, FileSpreadsheet, KeyRound, Loader2, Lock, Plug, RefreshCw, Send, ShoppingBag, Trash2, Webhook } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { rr, shortDate, type Go } from '@/lib/resellerSelf';
import { Card, IconTile, PageHead } from './rui';

interface Delivery { id: string; event: string; status: 'pending' | 'sent' | 'failed'; attempts: number; response_code: number | null; response_excerpt: string | null; created_at: string; order_number: string | null; subject: string | null; site: string | null }
export interface ApiKey { id: string; label: string; prefix: string; created_at: string; last_used_at: string | null; today: { requests: number; errors: number }; week: { requests: number; errors: number } }
export interface Hook { id: string; url: string; active: boolean; secret?: string; consecutive_failures: number }
interface Overview {
  premium: boolean; base_url: string; product_count: number; api_orders: number; api_orders_30d: number;
  keys: ApiKey[]; webhooks: Hook[]; deliveries: Delivery[];
}

export const PLUGIN_URL = '/downloads/azizbazar-reseller-sync.zip';
export const PLUGIN_MANIFEST = '/downloads/azizbazar-reseller-sync.json';
type PluginInfo = { version: string; changelog: { version: string; changes: string[] }[] };

/** Latest WordPress plugin version and what changed (the same file installed plugins check for updates). */
export const usePluginInfo = () => useQuery({
  queryKey: ['wp-plugin-manifest'], staleTime: 10 * 60 * 1000, meta: { autoRefresh: false },
  queryFn: async (): Promise<PluginInfo | null> => { const r = await fetch(PLUGIN_MANIFEST, { cache: 'no-cache' }); return r.ok ? r.json() : null; },
});
export const DOCS_URL = '/developers';

const copy = (text: string, what = 'Copied') => { void navigator.clipboard?.writeText(text); toast.success(what); };

const CopyField = ({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) => (
  <div>
    <Label className="text-xs text-slate-500">{label}</Label>
    <div className="mt-1 flex gap-2">
      <Input readOnly value={value} className={`bg-slate-50 ${mono ? 'font-mono text-[13px]' : ''}`} onFocus={(e) => e.currentTarget.select()} aria-label={label} />
      <Button type="button" variant="outline" size="icon" aria-label={`Copy ${label}`} onClick={() => copy(value, `${label} copied`)}><Copy className="h-4 w-4" /></Button>
    </div>
  </div>
);

const STATUS_CHIP: Record<Delivery['status'], string> = { sent: 'bg-emerald-100 text-emerald-800', pending: 'bg-amber-100 text-amber-800', failed: 'bg-red-100 text-red-800' };

/** Reseller panel → API & integrations: key, website connection options, CSV files, webhook. */
const ResellerApiAccess = ({ go }: { go?: Go }) => {
  const qc = useQueryClient();
  const { data: plugin } = usePluginInfo();
  const { data: ov, isLoading } = useQuery({ queryKey: ['reseller-api-overview'], queryFn: () => rr<Overview>('reseller_api_overview'), refetchInterval: 30000 });
  const [newKey, setNewKey] = useState<string | null>(null);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [fmt, setFmt] = useState<'shopify' | 'woocommerce'>('woocommerce');
  const [pricing, setPricing] = useState('suggested');
  const [markup, setMarkup] = useState('30');
  const [hookUrl, setHookUrl] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['reseller-api-overview'] });

  const [label, setLabel] = useState('');
  const gen = useMutation({
    mutationFn: () => rr<{ api_key: string; label: string }>('reseller_api_key_create', { _label: label.trim() }),
    onSuccess: (d) => { setNewKey(d.api_key); setTest(null); setLabel(''); refresh(); toast.success('New API key created. Copy it now — it is shown only once.'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => rr('reseller_api_key_revoke', { _id: id }),
    onSuccess: () => { refresh(); toast.success('API key revoked. Websites using it stop working now.'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const runTest = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${ov!.base_url}/me`, { headers: { Authorization: `Bearer ${newKey}`, Accept: 'application/json' } });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error?.message || `HTTP ${res.status}`);
      return j.data as { business_name: string };
    },
    onSuccess: (d) => setTest({ ok: true, text: `Connected as ${d.business_name}.` }),
    onError: (e: Error) => setTest({ ok: false, text: e.message }),
  });
  const exportCsv = useMutation({
    mutationFn: () => rr<{ filename: string; csv: string }>('reseller_export_csv', { _format: fmt, _pricing: pricing, _value: Number(markup) || 0 }),
    onSuccess: (d) => {
      const url = URL.createObjectURL(new Blob([d.csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = d.filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success('File downloaded');
    },
    onError: (e: Error) => toast.error(e.message),
    meta: { refresh: false },
  });
  const saveHook = useMutation({
    mutationFn: (v: { id?: string; url: string; active?: boolean; rotate?: boolean }) => rr('reseller_webhook_save', { _id: v.id, _url: v.url, _active: v.active ?? true, _rotate: !!v.rotate }),
    onSuccess: () => { setHookUrl(null); refresh(); toast.success('Webhook saved'); },
    onError: (e: Error) => toast.error(e.message),
  });
  const delHook = useMutation({ mutationFn: (id: string) => rr('reseller_webhook_delete', { _id: id }), onSuccess: () => { refresh(); toast.success('Webhook removed'); }, onError: (e: Error) => toast.error(e.message) });
  const testHook = useMutation({
    mutationFn: (id: string) => rr<{ ok: boolean; message: string }>('reseller_webhook_test', { _id: id }),
    onSuccess: (d) => { (d.ok ? toast.success : toast.error)(d.message); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const retry = useMutation({ mutationFn: (id: string) => rr('reseller_webhook_retry', { _delivery_id: id }), onSuccess: () => { refresh(); toast.success('Will be sent again within a minute'); }, onError: (e: Error) => toast.error(e.message) });

  if (isLoading || !ov) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-label="Loading" /></div>;
  const locked = !ov.premium;
  const urlValue = hookUrl ?? '';

  return (
    <div className="space-y-5">
      <PageHead icon={Plug} tone="slate" title="API & integrations" sub="Bring every reseller product into your own website in one go, keep stock in sync, and send orders here automatically."
        actions={<Button asChild variant="outline" className="rounded-xl bg-white font-bold"><a href={DOCS_URL} target="_blank" rel="noreferrer"><BookOpen className="mr-2 h-4 w-4" />API documentation</a></Button>} />

      {locked && <Card className="flex flex-wrap items-center gap-4 border-violet-200 bg-violet-50 p-5">
        <IconTile icon={Lock} tone="violet" />
        <div className="min-w-0 flex-1"><p className="font-bold">Premium plan needed</p><p className="text-sm text-slate-600">The API, the WordPress plugin and the import files are part of Premium.</p></div>
        {go && <Button className="rounded-xl bg-violet-600 font-bold hover:bg-violet-700" onClick={() => go('subscription')}>See plans</Button>}
      </Card>}

      <section aria-labelledby="ways-h" className="space-y-3">
        <h3 id="ways-h" className="text-lg font-extrabold">Connect your website</h3>
        <div className="grid gap-3 md:grid-cols-3">
          <Card className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2.5"><IconTile icon={Plug} tone="blue" /><div><p className="font-bold">WordPress / WooCommerce</p><p className="text-xs text-slate-500">Plugin{plugin?.version ? ` v${plugin.version}` : ''} · import, sync, one-click order sending</p></div></div>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
              <li>Download the plugin and upload it in WordPress → Plugins → Add New → Upload.</li>
              <li>Open WooCommerce → Aziz Bazar, paste your API key.</li>
              <li>Pick products (or all) and press Import. Stock and prices then stay in sync.</li>
              <li>Orders get a <strong>Send</strong> button in WooCommerce → Orders.</li>
            </ol>
            <p className="text-xs text-slate-500">Already installed? WordPress shows “Update available” for new versions — no need to download again.</p>
            <Button asChild disabled={locked} className="mt-auto rounded-xl bg-blue-600 font-bold hover:bg-blue-700"><a href={locked ? undefined : PLUGIN_URL} download aria-disabled={locked}><Download className="mr-2 h-4 w-4" />Download plugin{plugin?.version ? ` ${plugin.version}` : ''}</a></Button>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2.5"><IconTile icon={ShoppingBag} tone="green" /><div><p className="font-bold">Shopify</p><p className="text-xs text-slate-500">Import file · all products at once</p></div></div>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
              <li>Choose Shopify below and download the file.</li>
              <li>In Shopify admin: Products → Import → choose the file.</li>
              <li>Send Shopify orders from <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => go?.('website-orders')}>Website orders</button> (connect your store once).</li>
            </ol>
            <Button variant="outline" disabled={locked} className="mt-auto rounded-xl bg-white font-bold" onClick={() => { setFmt('shopify'); document.getElementById('csv-h')?.scrollIntoView({ behavior: 'smooth' }); }}><FileSpreadsheet className="mr-2 h-4 w-4" />Get Shopify file</Button>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2.5"><IconTile icon={Code2} tone="orange" /><div><p className="font-bold">Custom website / app</p><p className="text-xs text-slate-500">REST API · JSON · webhooks</p></div></div>
            <p className="text-sm text-slate-600">Give your developer the API key and the documentation. Products, stock, prices, orders and order updates are all available, with ready-made <a className="font-semibold text-blue-700 hover:underline" href="/downloads/azizbazar-api-php.zip" download>PHP</a> and <a className="font-semibold text-blue-700 hover:underline" href="/downloads/azizbazar-api.mjs" download>Node.js</a> libraries.</p>
            <Button asChild variant="outline" className="mt-auto rounded-xl bg-white font-bold"><a href={DOCS_URL} target="_blank" rel="noreferrer"><BookOpen className="mr-2 h-4 w-4" />Open documentation</a></Button>
          </Card>
        </div>
      </section>

      {plugin?.changelog?.length ? <details className="rounded-2xl border border-[#E8EAF0] bg-white p-4 text-sm">
        <summary className="cursor-pointer font-bold">What's new in the WordPress plugin {plugin.changelog[0].version}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-600">{plugin.changelog[0].changes.map((c) => <li key={c}>{c}</li>)}</ul>
        <a className="mt-2 inline-block font-semibold text-blue-700 hover:underline" href={`${DOCS_URL}#changelog`} target="_blank" rel="noreferrer">Full changelog</a>
      </details> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-5">
          <div className="flex items-center gap-2.5"><IconTile icon={KeyRound} tone="amber" /><div><h3 className="text-lg font-extrabold">API keys</h3><p className="text-xs text-slate-500">One key per website or app (up to 5), so you can revoke one without breaking the others.</p></div></div>
          <CopyField label="Base URL" value={ov.base_url} />
          {newKey && <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4">
            <p className="text-sm font-bold text-amber-900">Copy your new key now. For safety it is shown only once.</p>
            <CopyField label="API key" value={newKey} />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" className="bg-white" disabled={runTest.isPending} onClick={() => runTest.mutate()}>{runTest.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}Test connection</Button>
              {test && <span role="status" className={`text-sm font-semibold ${test.ok ? 'text-emerald-700' : 'text-red-700'}`}>{test.text}</span>}
            </div>
          </div>}
          {ov.keys.length > 0 ? <ul className="divide-y rounded-2xl border border-[#E8EAF0]">{ov.keys.map((k) => <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
            <div className="min-w-0"><p className="font-bold">{k.label} <span className="font-mono text-xs font-normal text-slate-500">{k.prefix}…</span></p>
              <p className="text-xs text-slate-500">{k.last_used_at ? `Last used ${shortDate(k.last_used_at, true)}` : 'Not used yet'} · today {k.today.requests} calls{k.today.errors ? `, ${k.today.errors} errors` : ''} · 7 days {k.week.requests}</p></div>
            <Button variant="ghost" size="sm" className="text-red-700" disabled={revoke.isPending} onClick={() => { if (window.confirm(`Revoke "${k.label}"? Websites using this key stop working now.`)) revoke.mutate(k.id); }}><Trash2 className="mr-1 h-4 w-4" />Revoke</Button>
          </li>)}</ul> : <p className="text-sm text-slate-600">No key yet. Create one to connect your website.</p>}
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Key name" className="min-w-[180px] flex-1" placeholder='Name, e.g. "WordPress shop"' value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} disabled={locked} />
            <Button disabled={locked || gen.isPending || !label.trim() || ov.keys.length >= 5} className="rounded-xl bg-orange-500 font-bold text-[#0B1120] hover:bg-orange-400" onClick={() => gen.mutate()}>
              {gen.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}Create key
            </Button>
          </div>
          <p className="text-xs text-slate-500">Keep keys secret, like a password. Use them only on your website's server, never in a public page. {ov.product_count} products available · {ov.api_orders_30d} orders from websites in the last 30 days.</p>
        </Card>

        <Card className="space-y-4 p-5">
          <div className="flex items-center gap-2.5"><IconTile icon={FileSpreadsheet} tone="green" /><h3 id="csv-h" className="text-lg font-extrabold">Import file (no coding)</h3></div>
          <p className="text-sm text-slate-600">All {ov.product_count} reseller products with photos, description, variants and stock, in the format your shop platform imports.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="csv-fmt">Platform</Label><Select value={fmt} onValueChange={(v) => setFmt(v as typeof fmt)}><SelectTrigger id="csv-fmt" className="mt-1"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="woocommerce">WooCommerce</SelectItem><SelectItem value="shopify">Shopify</SelectItem></SelectContent></Select></div>
            <div><Label htmlFor="csv-price">Your selling price</Label><Select value={pricing} onValueChange={setPricing}><SelectTrigger id="csv-price" className="mt-1"><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="suggested">Suggested price</SelectItem><SelectItem value="retail">Aziz Bazar shop price</SelectItem><SelectItem value="markup_percent">My cost + %</SelectItem><SelectItem value="markup_fixed">My cost + fixed ৳</SelectItem>
            </SelectContent></Select></div>
          </div>
          {(pricing === 'markup_percent' || pricing === 'markup_fixed') && <div className="max-w-[200px]"><Label htmlFor="csv-mk">{pricing === 'markup_percent' ? 'Markup (%)' : 'Markup (৳)'}</Label><Input id="csv-mk" type="number" min={0} value={markup} onChange={(e) => setMarkup(e.target.value)} className="mt-1" /></div>}
          <p className="text-xs text-slate-500">Prices are never set below your cost + packaging.</p>
          <Button disabled={locked || exportCsv.isPending} className="rounded-xl bg-emerald-600 font-bold hover:bg-emerald-700" onClick={() => exportCsv.mutate()}>{exportCsv.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Download {fmt === 'shopify' ? 'Shopify' : 'WooCommerce'} file</Button>
        </Card>
      </div>

      <Card className="space-y-4 p-5">
        <div className="flex items-center gap-2.5"><IconTile icon={Webhook} tone="violet" /><div><h3 className="text-lg font-extrabold">Webhooks (instant updates)</h3><p className="text-xs text-slate-500">We call your website within about a minute when stock or a price changes, a product is added or removed, or one of your orders changes. One per website, up to 5. The WordPress plugin adds its own.</p></div></div>
        {ov.webhooks.map((h) => <div key={h.id} className="space-y-3 rounded-2xl border border-[#E8EAF0] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-all font-mono text-sm font-semibold">{h.url}</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm font-semibold"><Switch checked={h.active} disabled={saveHook.isPending} onCheckedChange={(v) => saveHook.mutate({ id: h.id, url: h.url, active: v })} aria-label={`Webhook ${h.url} on or off`} />{h.active ? 'On' : 'Off'}</label>
              <Button variant="outline" size="sm" className="bg-white" disabled={testHook.isPending} onClick={() => testHook.mutate(h.id)}><Send className="mr-1 h-4 w-4" />Test</Button>
              <Button variant="outline" size="sm" className="bg-white" onClick={() => { if (window.confirm('Create a new signing secret? Update it on that website too.')) saveHook.mutate({ id: h.id, url: h.url, active: h.active, rotate: true }); }}><RefreshCw className="mr-1 h-4 w-4" />New secret</Button>
              <Button variant="ghost" size="sm" className="text-red-700" onClick={() => { if (window.confirm('Remove this webhook?')) delHook.mutate(h.id); }}>Remove</Button>
            </div>
          </div>
          {h.secret && <CopyField label="Signing secret (verify X-AzizBazar-Signature)" value={h.secret} />}
          {h.consecutive_failures >= 3 && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">This website has not accepted the last {h.consecutive_failures} calls. Check that the address works and answers with status 200.</p>}
        </div>)}
        {ov.webhooks.length < 5 && <div className="flex flex-wrap gap-2">
          <Input aria-label="New webhook URL" className="min-w-[260px] flex-1" placeholder="https://yourshop.com/azizbazar-webhook" value={urlValue} onChange={(e) => setHookUrl(e.target.value)} disabled={locked} />
          <Button disabled={locked || !urlValue.trim() || saveHook.isPending} className="rounded-xl font-bold" onClick={() => saveHook.mutate({ url: urlValue.trim() })}>{saveHook.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}Add webhook</Button>
        </div>}
        {ov.deliveries.length > 0 && <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs font-bold uppercase text-slate-500"><tr><th scope="col" className="py-2">Time</th><th scope="col">Website</th><th scope="col">Event</th><th scope="col">About</th><th scope="col">Result</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{ov.deliveries.map((d) => <tr key={d.id} className="border-t">
              <td className="py-2 text-slate-600">{shortDate(d.created_at, true)}</td>
              <td className="max-w-[140px] truncate text-xs text-slate-600">{d.site ?? '—'}</td>
              <td className="font-mono text-xs">{d.event}</td>
              <td className="max-w-[200px] truncate">{d.subject ?? '—'}</td>
              <td><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_CHIP[d.status]}`}>{d.status}</span> <span className="text-xs text-slate-500">{d.response_code ? `HTTP ${d.response_code}` : ''}{d.attempts > 1 ? ` · ${d.attempts} tries` : ''}</span>{d.status === 'failed' && d.response_excerpt && <p className="max-w-[320px] truncate text-xs text-red-700" title={d.response_excerpt}>{d.response_excerpt}</p>}</td>
              <td className="text-right">{d.status === 'failed' && d.event !== 'ping' && <Button size="sm" variant="ghost" onClick={() => retry.mutate(d.id)}>Send again</Button>}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </Card>

      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2.5"><IconTile icon={Code2} tone="orange" /><h3 className="text-lg font-extrabold">Quick test for developers</h3></div>
        <pre className="overflow-x-auto rounded-2xl bg-[#0B1120] p-4 text-[13px] leading-relaxed text-slate-100"><code>{`curl ${ov.base_url}/products?per_page=5 \\\n  -H "Authorization: Bearer ${newKey ?? 'YOUR_API_KEY'}"`}</code></pre>
        <p className="text-sm text-slate-600">Full reference with every field, examples in PHP and JavaScript, and webhook verification: <a className="font-bold text-orange-700 hover:underline" href={DOCS_URL} target="_blank" rel="noreferrer">API documentation</a>.</p>
      </Card>
    </div>
  );
};

export default ResellerApiAccess;
