import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Search, Trash2, ShoppingBag } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

// Tables are new; cast until generated types refresh.
const db = supabase as unknown as { from: (t: string) => any };

type Settings = {
  enabled: boolean; mode: 'real' | 'demo' | 'mixed'; position: 'bottom-left' | 'bottom-right';
  display_seconds: number; initial_delay_seconds: number; interval_seconds: number; max_per_session: number;
  page_targets: string[]; real_statuses: string[]; real_lookback_days: number; show_location: boolean;
};
type Entry = { id: string; product_id: string; display_name: string; location: string | null; is_active: boolean; sort_order: number;
  products: { name_en: string; is_active: boolean; product_images: { image_url: string; sort_order: number }[] } | null };
type Product = { id: string; name_en: string; product_images: { image_url: string; sort_order: number }[] };

const firstImage = (imgs?: { image_url: string; sort_order: number }[]) => imgs?.slice().sort((a, b) => a.sort_order - b.sort_order)[0]?.image_url ?? null;
const PAGE = 10;

const Preview = ({ name, image, location, demo }: { name: string; image: string | null; location: string | null; demo: boolean }) => (
  <div className="flex w-72 items-center gap-3 rounded-xl border bg-card p-2.5 shadow-lg">
    {image ? <img src={image} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-muted"><ShoppingBag className="h-6 w-6 text-muted-foreground" /></span>}
    <div className="min-w-0 text-sm">
      {demo ? <p className="font-medium text-muted-foreground">🔥 জনপ্রিয় পণ্য</p>
        : <p className="truncate"><span className="font-medium">একজন ক্রেতা</span>{location && <span className="text-muted-foreground"> · {location}</span>}<span className="text-muted-foreground"> কিনেছেন</span></p>}
      <p className="truncate font-semibold text-primary">{name}</p>
      <p className="text-xs text-muted-foreground">{demo ? 'এখনই দেখুন →' : '✓ যাচাইকৃত অর্ডার · ২ ঘণ্টা আগে'}</p>
    </div>
  </div>
);

const EntryDialog = ({ entry, open, onClose }: { entry: Entry | null; open: boolean; onClose: () => void }) => {
  const qc = useQueryClient(); const { toast } = useToast();
  const [productId, setProductId] = useState(''); const [active, setActive] = useState(true); const [q, setQ] = useState('');
  useEffect(() => {
    if (!open) return;
    setProductId(entry?.product_id ?? ''); setActive(entry?.is_active ?? true); setQ('');
  }, [open, entry]);
  const { data: products, isFetching } = useQuery({
    queryKey: ['pn-products', q], enabled: open,
    queryFn: async () => {
      let req = db.from('products').select('id, name_en, product_images(image_url, sort_order)').eq('is_active', true).order('name_en').limit(20);
      if (q.trim()) req = req.ilike('name_en', `%${q.trim().replace(/[%_]/g, '')}%`);
      const { data, error } = await req; if (error) throw error; return data as Product[];
    },
  });
  const selected = products?.find((p) => p.id === productId);
  const selName = selected?.name_en ?? entry?.products?.name_en ?? '';
  const selImg = selected ? firstImage(selected.product_images) : firstImage(entry?.products?.product_images);
  const save = useMutation({
    mutationFn: async () => {
      if (!productId) throw new Error('Choose a product');
      const row = { product_id: productId, is_active: active };
      const { error } = entry ? await db.from('purchase_notification_entries').update(row).eq('id', entry.id) : await db.from('purchase_notification_entries').insert(row);
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: entry ? 'Entry updated' : 'Entry added' }); qc.invalidateQueries({ queryKey: ['pn-entries'] }); qc.invalidateQueries({ queryKey: ['purchase-notifications'] }); onClose(); },
    onError: (e: Error) => toast({ title: 'Could not save', description: e.message, variant: 'destructive' }),
  });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{entry ? 'Edit highlight' : 'Add highlighted product'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Product</Label>
            <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <div className="max-h-48 overflow-y-auto rounded-md border">
              {isFetching && <p className="p-2 text-sm text-muted-foreground">Loading…</p>}
              {!isFetching && !products?.length && <p className="p-2 text-sm text-muted-foreground">No products found</p>}
              {products?.map((p) => (
                <button key={p.id} type="button" onClick={() => setProductId(p.id)} className={cn('flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-accent', productId === p.id && 'bg-primary/10')}>
                  {firstImage(p.product_images) ? <img src={firstImage(p.product_images)!} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="h-8 w-8 rounded bg-muted" />}
                  <span className="truncate">{p.name_en}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={active} onCheckedChange={setActive} />Active</label>
          {selName && <div><p className="mb-1 text-xs text-muted-foreground">Preview</p><Preview name={selName} image={selImg} location={null} demo /></div>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const PurchaseNotifications = () => {
  const qc = useQueryClient(); const { toast } = useToast();
  const [form, setForm] = useState<Settings | null>(null);
  const [pagesText, setPagesText] = useState('');
  const [search, setSearch] = useState(''); const [status, setStatus] = useState('all'); const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Entry | null>(null); const [dialogOpen, setDialogOpen] = useState(false);

  const settingsQ = useQuery({
    queryKey: ['pn-settings'],
    queryFn: async () => { const { data, error } = await db.from('purchase_notification_settings').select('*').maybeSingle(); if (error) throw error; return data as Settings; },
  });
  useEffect(() => { if (settingsQ.data) { setForm(settingsQ.data); setPagesText(settingsQ.data.page_targets.join(', ')); } }, [settingsQ.data]);

  const entriesQ = useQuery({
    queryKey: ['pn-entries', search, status, page],
    queryFn: async () => {
      let req = db.from('purchase_notification_entries')
        .select('*, products!inner(name_en, is_active, product_images(image_url, sort_order))', { count: 'exact' })
        .order('sort_order').order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
      if (status !== 'all') req = req.eq('is_active', status === 'active');
      if (search.trim()) req = req.ilike('products.name_en', `%${search.trim().replace(/[%_]/g, '')}%`);
      const { data, error, count } = await req; if (error) throw error; return { rows: data as Entry[], count: count ?? 0 };
    },
  });

  const invalidate = () => { qc.invalidateQueries({ queryKey: ['pn-entries'] }); qc.invalidateQueries({ queryKey: ['pn-settings'] }); qc.invalidateQueries({ queryKey: ['purchase-notifications'] }); };
  const saveSettings = useMutation({
    mutationFn: async (s: Settings) => {
      const pages = pagesText.split(',').map((p) => p.trim()).filter(Boolean);
      if (pages.some((p) => !/^\/[A-Za-z0-9/_-]{0,80}$/.test(p))) throw new Error('Pages must look like /shop or /product (comma separated)');
      if (!s.real_statuses.length) throw new Error('Choose at least one order status');
      const { enabled, mode, position, display_seconds, initial_delay_seconds, interval_seconds, max_per_session, real_statuses, real_lookback_days, show_location } = s;
      const { error } = await db.from('purchase_notification_settings').update({ enabled, mode, position, display_seconds, initial_delay_seconds, interval_seconds, max_per_session, real_statuses, real_lookback_days, show_location, page_targets: pages }).eq('id', true);
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: 'Settings saved' }); invalidate(); },
    onError: (e: Error) => toast({ title: 'Could not save', description: e.message, variant: 'destructive' }),
  });
  const toggleEntry = useMutation({
    mutationFn: async (e: Entry) => { const { error } = await db.from('purchase_notification_entries').update({ is_active: !e.is_active }).eq('id', e.id); if (error) throw error; },
    onSuccess: invalidate, onError: (e: Error) => toast({ title: 'Could not update', description: e.message, variant: 'destructive' }),
  });
  const deleteEntry = useMutation({
    mutationFn: async (id: string) => { const { error } = await db.from('purchase_notification_entries').delete().eq('id', id); if (error) throw error; },
    onSuccess: () => { toast({ title: 'Entry deleted' }); invalidate(); }, onError: (e: Error) => toast({ title: 'Could not delete', description: e.message, variant: 'destructive' }),
  });

  if (settingsQ.isLoading || !form) return <AdminLayout><div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div></AdminLayout>;
  if (settingsQ.error) return <AdminLayout><p className="text-destructive">Could not load settings: {(settingsQ.error as Error).message}</p></AdminLayout>;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm({ ...form, [k]: v });
  const num = (k: keyof Settings, label: string, min: number, max: number) => (
    <div className="space-y-1"><Label>{label}</Label><Input type="number" min={min} max={max} value={form[k] as number} onChange={(e) => set(k, Number(e.target.value) as never)} /></div>
  );
  const totalPages = Math.max(1, Math.ceil((entriesQ.data?.count ?? 0) / PAGE));

  return (
    <AdminLayout>
      <AdminPageHeader title="Purchase Notifications" description="Small cards on the store showing recent purchases. Never shown on cart, checkout, payment, account or admin pages." />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div><CardTitle>Settings</CardTitle><CardDescription>{form.enabled ? 'Showing on the store' : 'Off — nothing is shown to shoppers'}</CardDescription></div>
            <Switch aria-label="Enable purchase notifications" checked={form.enabled} onCheckedChange={(v) => set('enabled', v)} />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
              {(['mixed', 'real', 'demo'] as const).map((m) => (
                <button key={m} type="button" onClick={() => set('mode', m)} className={cn('rounded-lg border p-3 text-left', form.mode === m && 'border-primary bg-primary/5 ring-1 ring-primary')}>
                  <p className="font-medium">{{ mixed: 'Real + Highlights', real: 'Real orders only', demo: 'Highlights only' }[m]}</p>
                  <p className="text-xs text-muted-foreground">{{ mixed: 'Real orders first, then your highlighted products fill in automatically.', real: 'Only genuine eligible orders, buyer shown as “একজন ক্রেতা”.', demo: 'Only your highlighted products, shown as “জনপ্রিয় পণ্য”.' }[m]}</p>
                </button>
              ))}
            </div>
            {form.mode !== 'demo' && (
              <div className="space-y-3 rounded-lg border p-3">
                <div><Label>Eligible order statuses</Label>
                  <div className="mt-1 flex gap-4">{['confirmed', 'shipped', 'delivered'].map((s) => (
                    <label key={s} className="flex items-center gap-1.5 text-sm capitalize"><Checkbox checked={form.real_statuses.includes(s)} onCheckedChange={(c) => set('real_statuses', c ? [...form.real_statuses, s] : form.real_statuses.filter((x) => x !== s))} />{s}</label>
                  ))}</div>
                  <p className="mt-1 text-xs text-muted-foreground">Pending, cancelled, flagged, deleted and returned orders are always excluded.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {num('real_lookback_days', 'Orders from last (days)', 1, 60)}
                  <label className="flex items-center gap-2 self-end pb-2 text-sm"><Switch checked={form.show_location} onCheckedChange={(v) => set('show_location', v)} />Show district</label>
                </div>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1"><Label>Position</Label>
                <Select value={form.position} onValueChange={(v) => set('position', v as Settings['position'])}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="bottom-left">Bottom left</SelectItem><SelectItem value="bottom-right">Bottom right</SelectItem></SelectContent></Select>
              </div>
              {num('display_seconds', 'Show for (sec, 3–20)', 3, 20)}
              {num('initial_delay_seconds', 'First after (sec)', 0, 300)}
              {num('interval_seconds', 'Gap between (sec, 10–600)', 10, 600)}
              {num('max_per_session', 'Max per visit (1–30)', 1, 30)}
            </div>
            <div className="space-y-1"><Label htmlFor="pn-pages">Only on these pages (optional)</Label>
              <Input id="pn-pages" placeholder="e.g. /, /shop, /product" value={pagesText} onChange={(e) => setPagesText(e.target.value)} />
              <p className="text-xs text-muted-foreground">Leave empty for all store pages. Comma separated.</p>
            </div>
            <Button onClick={() => saveSettings.mutate(form)} disabled={saveSettings.isPending}>{saveSettings.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save settings</Button>
          </CardContent>
        </Card>
        <Card className="h-fit"><CardHeader><CardTitle className="text-base">Preview</CardTitle></CardHeader>
          <CardContent>{form.mode !== 'demo' && !entriesQ.data?.rows[0]?.products
            ? <Preview name="Product name" image={null} location={form.show_location ? 'Dhaka' : null} demo={false} />
            : entriesQ.data?.rows[0]?.products ? <Preview name={entriesQ.data.rows[0].products.name_en} image={firstImage(entriesQ.data.rows[0].products.product_images)} location={null} demo />
            : <p className="text-sm text-muted-foreground">Add a demo entry to preview.</p>}</CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div><CardTitle>Highlighted products</CardTitle><CardDescription>Shown as “জনপ্রিয় পণ্য” cards in Real + Highlights and Highlights modes.</CardDescription></div>
          <Button onClick={() => { setEditing(null); setDialogOpen(true); }}><Plus className="mr-2 h-4 w-4" />Add entry</Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Search by product…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></div>
            <Select value={status} onValueChange={(v) => { setStatus(v); setPage(0); }}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select>
          </div>
          {entriesQ.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p>
            : entriesQ.error ? <p className="text-sm text-destructive">{(entriesQ.error as Error).message}</p>
            : !entriesQ.data?.rows.length ? <p className="py-6 text-center text-sm text-muted-foreground">No highlighted products yet.</p>
            : <div className="divide-y rounded-md border">{entriesQ.data.rows.map((e) => (
                <div key={e.id} className="flex items-center gap-3 p-2">
                  {firstImage(e.products?.product_images) ? <img src={firstImage(e.products?.product_images)!} alt="" className="h-10 w-10 rounded object-cover" /> : <span className="h-10 w-10 rounded bg-muted" />}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="truncate font-medium">{e.products?.name_en ?? 'Deleted product'}{e.products && !e.products.is_active && <Badge variant="outline" className="ml-2">Product hidden</Badge>}</p>
                    
                  </div>
                  <Switch aria-label="Active" checked={e.is_active} onCheckedChange={() => toggleEntry.mutate(e)} />
                  <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => { setEditing(e); setDialogOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => { if (confirm('Remove this product?')) deleteEntry.mutate(e.id); }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </div>))}</div>}
          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 text-sm">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
              <span>{page + 1} / {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page + 1 >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </CardContent>
      </Card>
      <EntryDialog entry={editing} open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </AdminLayout>
  );
};

export default PurchaseNotifications;
