import { Fragment } from 'react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import OrderLifecyclePanel from '@/components/admin/lifecycle/OrderLifecyclePanel';
import { CheckCircle2, ImagePlus, Loader2, PackageOpen, ShieldCheck } from 'lucide-react';
import { StatusPill } from '@/components/admin/lifecycle/LifecycleBadges';
import { InspectionQuantities, PACKAGING_CONDITIONS, PRODUCT_CONDITIONS, RETURN_LABELS, validateInspection } from '@/lib/orderLifecycle';
import { cn } from '@/lib/utils';

const QUEUES = {
  incoming: { label: 'On the way back', statuses: ['expected', 'in_transit', 'returned_to_merchant'] },
  inspection: { label: 'Awaiting inspection', statuses: ['inspection_pending', 'inspected'] },
  done: { label: 'Settled', statuses: ['restocked', 'damaged', 'missing_item', 'disputed'] },
} as const;
type Queue = keyof typeof QUEUES;
const QTY_FIELDS: { key: keyof InspectionQuantities; label: string; hint: string }[] = [
  { key: 'restock_qty', label: 'Restock', hint: 'Saleable, back to stock' },
  { key: 'damaged_qty', label: 'Damaged', hint: 'Not saleable' },
  { key: 'quarantine_qty', label: 'Quarantine', hint: 'Hold for checking' },
  { key: 'missing_qty', label: 'Missing', hint: 'Not in parcel' },
  { key: 'disputed_qty', label: 'Disputed', hint: 'Claim with courier' },
];
const errorText = (e: unknown) => (e as { message?: string })?.message || 'Something went wrong';

type ReturnItem = {
  id: string; product_id: string | null; product_name: string; size: string | null; color: string | null; expected_qty: number; received_qty: number | null;
  restock_qty: number; damaged_qty: number; quarantine_qty: number; missing_qty: number; disputed_qty: number; outcome: string | null; variant_id: string | null;
  packaging_condition: string | null; product_condition: string | null; accessories_complete: boolean | null; damage_details: string | null; missing_parts: string | null;
  notes: string | null; photos: string[]; inspected_at: string | null; inspected_by_name: string | null; disposition_applied_at: string | null;
};

const PhotoThumb = ({ path }: { path: string }) => {
  const { data } = useQuery({
    queryKey: ['return-photo', path],
    queryFn: async () => (await supabase.storage.from('return-inspections').createSignedUrl(path, 3600)).data?.signedUrl || null,
    staleTime: 50 * 60 * 1000,
  });
  return data ? <a href={data} target="_blank" rel="noreferrer"><img src={data} alt="Inspection photo" className="h-14 w-14 rounded object-cover border" /></a> : <Skeleton className="h-14 w-14" />;
};

const InspectionDialog = ({ item, orderId, onClose }: { item: ReturnItem; orderId: string; onClose: () => void }) => {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [q, setQ] = useState<InspectionQuantities>({ restock_qty: item.restock_qty, damaged_qty: item.damaged_qty, quarantine_qty: item.quarantine_qty, missing_qty: item.missing_qty, disputed_qty: item.disputed_qty });
  const [f, setF] = useState({ product_condition: item.product_condition || '', packaging_condition: item.packaging_condition || '', accessories_complete: item.accessories_complete === false ? 'no' : 'yes', damage_details: item.damage_details || '', missing_parts: item.missing_parts || '', notes: item.notes || '', variant_id: item.variant_id || '' });
  const [photos, setPhotos] = useState<string[]>(item.photos || []);
  const [uploading, setUploading] = useState(false);
  const { data: variants } = useQuery({
    queryKey: ['return-variants', item.product_id],
    enabled: !!item.product_id,
    queryFn: async () => (await supabase.from('product_variants').select('id, stock, size:sizes(name), color:colors(name)').eq('product_id', item.product_id || '')).data || [],
  });
  const problem = validateInspection(item.expected_qty, q, { damageDetails: f.damage_details, hasVariant: !!f.variant_id })
    || (!f.product_condition ? 'Choose the product condition' : !f.packaging_condition ? 'Choose the packaging condition' : null);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files).slice(0, 6 - photos.length)) {
        if (!file.type.startsWith('image/')) throw new Error('Only images can be uploaded');
        if (file.size > 8 * 1024 * 1024) throw new Error('Each photo must be under 8 MB');
        const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const path = `${orderId}/${item.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from('return-inspections').upload(path, file, { contentType: file.type });
        if (error) throw error;
        setPhotos((p) => [...p, path]);
      }
    } catch (e) { toast({ title: 'Photo not uploaded', description: errorText(e), variant: 'destructive' }); } finally { setUploading(false); }
  };

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('inspect_return_item', { _item_id: item.id, _data: { ...q, ...f, accessories_complete: f.accessories_complete === 'yes', photos } as never });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: 'Inspection saved', description: 'Stock has not changed yet — settle stock when all items are inspected.' }); qc.invalidateQueries({ queryKey: ['admin-orders'] }); qc.invalidateQueries({ queryKey: ['admin-returns'] }); onClose(); },
    onError: (e) => toast({ title: 'Inspection not saved', description: errorText(e), variant: 'destructive' }),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Inspect: {item.product_name}</DialogTitle>
          <DialogDescription>{[item.size, item.color].filter(Boolean).join(' · ')} · Expected {item.expected_qty} unit(s). Every unit needs one outcome.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {QTY_FIELDS.map((x) => (
            <div key={x.key} className="space-y-1">
              <Label className="text-xs">{x.label}</Label>
              <Input type="number" min={0} max={item.expected_qty} inputMode="numeric" value={q[x.key]} onChange={(e) => setQ({ ...q, [x.key]: Math.max(0, parseInt(e.target.value || '0', 10) || 0) })} />
              <p className="text-[10px] text-muted-foreground">{x.hint}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Received: {item.expected_qty - q.missing_qty} of {item.expected_qty}</p>
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="space-y-1"><Label>Product condition</Label>
            <Select value={f.product_condition} onValueChange={(v) => setF({ ...f, product_condition: v })}><SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>{Object.entries(PRODUCT_CONDITIONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Packaging</Label>
            <Select value={f.packaging_condition} onValueChange={(v) => setF({ ...f, packaging_condition: v })}><SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>{Object.entries(PACKAGING_CONDITIONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><Label>Accessories complete</Label>
            <Select value={f.accessories_complete} onValueChange={(v) => setF({ ...f, accessories_complete: v })}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="yes">Yes</SelectItem><SelectItem value="no">No</SelectItem></SelectContent></Select></div>
        </div>
        {q.restock_qty > 0 && (
          <div className="space-y-1"><Label>Restock into variant</Label>
            <Select value={f.variant_id} onValueChange={(v) => setF({ ...f, variant_id: v })}><SelectTrigger><SelectValue placeholder="Choose variant" /></SelectTrigger>
              <SelectContent>{(variants as { id: string; stock: number; size: { name: string } | null; color: { name: string } | null }[] | undefined)?.map((v) => (
                <SelectItem key={v.id} value={v.id}>{[v.size?.name, v.color?.name].filter(Boolean).join(' · ') || 'Default'} (stock {v.stock})</SelectItem>
              ))}</SelectContent></Select></div>
        )}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1"><Label>Damage details{q.damaged_qty > 0 ? ' *' : ''}</Label><Textarea rows={2} maxLength={1000} value={f.damage_details} onChange={(e) => setF({ ...f, damage_details: e.target.value })} /></div>
          <div className="space-y-1"><Label>Missing parts</Label><Textarea rows={2} maxLength={500} value={f.missing_parts} onChange={(e) => setF({ ...f, missing_parts: e.target.value })} /></div>
        </div>
        <div className="space-y-1"><Label>Notes</Label><Textarea rows={2} maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <div className="space-y-1">
          <Label>Photos ({photos.length}/6)</Label>
          <div className="flex flex-wrap gap-2 items-center">
            {photos.map((p) => <PhotoThumb key={p} path={p} />)}
            {photos.length < 6 && (
              <label className="h-14 w-14 rounded border border-dashed flex items-center justify-center cursor-pointer hover:bg-accent" aria-label="Add inspection photos">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => upload(e.target.files)} disabled={uploading} />
              </label>
            )}
          </div>
        </div>
        {problem && <p className="text-sm text-destructive">{problem}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={!!problem || save.isPending || uploading}>{save.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save inspection</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const Returns = ({ embedded = false }: { embedded?: boolean } = {}) => {
  const Shell = embedded ? Fragment : AdminLayout;
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [queue, setQueue] = useState<Queue>('inspection');
  const [selected, setSelected] = useState<string | null>(params.get('order'));
  const [inspecting, setInspecting] = useState<ReturnItem | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);

  const { data: orders, isLoading } = useQuery({
    queryKey: ['admin-returns', queue],
    queryFn: async () => {
      const { data, error } = await supabase.from('orders')
        .select('id, order_number, customer_name, customer_phone, status, return_status, courier_status_raw, last_activity_at, updated_at, total')
        .eq('is_deleted', false).in('return_status', [...QUEUES[queue].statuses]).order('last_activity_at', { ascending: false, nullsFirst: false }).limit(200);
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => { if (!selected && orders?.length) setSelected(orders[0].id); }, [orders, selected]);

  const { data: detail } = useQuery({
    queryKey: ['admin-returns', 'detail', selected],
    enabled: !!selected,
    queryFn: async () => {
      const [o, r] = await Promise.all([
        supabase.from('orders').select('id, order_number, customer_name, customer_phone, status, return_status').eq('id', selected || '').single(),
        supabase.from('order_returns').select('*').eq('order_id', selected || '').maybeSingle(),
      ]);
      if (o.error) throw o.error;
      if (r.error) throw r.error;
      const result = r.data ? await supabase.from('order_return_items').select('*').eq('return_id', r.data.id).order('created_at') : { data: [], error: null };
      if (result.error) throw result.error;
      const items = result.data || [];
      return { order: o.data, ret: r.data, items: items as ReturnItem[] };
    },
  });

  const settle = useMutation({
    mutationFn: async () => {
      if (!detail?.ret) throw new Error('Select a received return');
      const { data, error } = await supabase.rpc('apply_return_disposition', { _return_id: detail.ret.id });
      if (error) throw error;
      return data as { restocked: number; already_applied: boolean };
    },
    onSuccess: (d) => {
      toast({ title: d.already_applied ? 'Stock was already settled' : 'Stock settled', description: d.already_applied ? 'Nothing changed.' : `${d.restocked} unit(s) returned to saleable stock. Damaged and other units were recorded separately.` });
      setSettleOpen(false); qc.invalidateQueries({ queryKey: ['admin-returns'] }); qc.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (e) => toast({ title: 'Stock not settled', description: errorText(e), variant: 'destructive' }),
  });

  const canInspect = hasPermission('orders.return_inspect');
  const canSettle = hasPermission('inventory.adjust');
  const allInspected = !!detail?.items.length && detail.items.every((i) => i.inspected_at);
  const settled = !!detail?.ret?.disposition_applied_at;
  const restockTotal = detail?.items.reduce((a, i) => a + i.restock_qty, 0) || 0;

  return (
    <Shell>
      <AdminPageHeader title="Returns" description="Track parcels coming back, inspect each item, then settle stock. Stock never increases before inspection." />
      <Tabs value={queue} onValueChange={(v) => { setQueue(v as Queue); setSelected(null); }} className="mb-4">
        <TabsList>{(Object.keys(QUEUES) as Queue[]).map((k) => <TabsTrigger key={k} value={k}>{QUEUES[k].label}</TabsTrigger>)}</TabsList>
      </Tabs>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Card>
          <CardContent className="p-0">
            {isLoading ? <div className="p-4 space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div> : !orders?.length ? (
              <div className="p-8 text-center text-muted-foreground"><PackageOpen className="h-10 w-10 mx-auto mb-2 opacity-40" /><p>Nothing here.</p></div>
            ) : (
              <ul className="divide-y">
                {orders.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => setSelected(o.id)} className={cn('w-full text-left px-4 py-3 hover:bg-accent', selected === o.id && 'bg-primary/5')}>
                      <div className="flex items-center justify-between gap-2"><span className="font-medium">{o.order_number}</span><StatusPill map={RETURN_LABELS} value={o.return_status} /></div>
                      <div className="text-xs text-muted-foreground">{o.customer_name} · {o.customer_phone} · order {o.status}{o.courier_status_raw ? ` · courier “${o.courier_status_raw}”` : ''}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          {!detail ? <CardContent className="p-8 text-center text-muted-foreground">{selected ? <Skeleton className="h-32" /> : 'Select a return.'}</CardContent> : (
            <>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">{detail.order.order_number}<StatusPill map={RETURN_LABELS} value={detail.order.return_status} /></CardTitle>
                <p className="text-xs text-muted-foreground">
                  {detail.ret?.reason ? `Reason: ${detail.ret.reason} · ` : ''}
                  {detail.ret?.received_at ? `Received ${format(new Date(detail.ret.received_at), 'dd MMM yyyy, hh:mm a')} by ${detail.ret.received_by_name || 'staff'} · packaging ${detail.ret.packaging_condition}` : 'Parcel not received yet — record physical receipt below.'}
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {!detail.ret?.received_at && <OrderLifecyclePanel orderId={detail.order.id} />}
                {detail.ret?.receive_note && <p className="text-sm whitespace-pre-wrap">Receipt note: {detail.ret.receive_note}</p>}
                {!detail.items.length && <p className="text-sm text-muted-foreground">Items appear here once the parcel is recorded as received.</p>}
                {detail.items.map((i) => (
                  <div key={i.id} className="rounded-md border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-sm">{i.product_name}</div>
                        <div className="text-xs text-muted-foreground">{[i.size, i.color].filter(Boolean).join(' · ')} · expected {i.expected_qty}{i.received_qty != null ? ` · received ${i.received_qty}` : ''}</div>
                      </div>
                      {i.inspected_at ? (
                        <Badge variant="outline" className="text-[10px] gap-1"><CheckCircle2 className="h-3 w-3" />{i.outcome}</Badge>
                      ) : canInspect && detail.ret?.received_at && !settled ? (
                        <Button size="sm" onClick={() => setInspecting(i)}>Inspect</Button>
                      ) : <Badge variant="outline" className="text-[10px]">Not inspected</Badge>}
                    </div>
                    {i.inspected_at && (
                      <div className="mt-2 text-xs space-y-1">
                        <div>Restock {i.restock_qty} · Damaged {i.damaged_qty} · Quarantine {i.quarantine_qty} · Missing {i.missing_qty} · Disputed {i.disputed_qty}</div>
                        <div className="text-muted-foreground">Product {i.product_condition} · packaging {i.packaging_condition} · accessories {i.accessories_complete ? 'complete' : 'incomplete'} · by {i.inspected_by_name} {format(new Date(i.inspected_at), 'dd MMM, hh:mm a')}</div>
                        {i.damage_details && <div>Damage: {i.damage_details}</div>}
                        {i.missing_parts && <div>Missing: {i.missing_parts}</div>}
                        {i.notes && <div>Notes: {i.notes}</div>}
                        {!!i.photos?.length && <div className="flex gap-2 flex-wrap pt-1">{i.photos.map((p) => <PhotoThumb key={p} path={p} />)}</div>}
                        {canInspect && !settled && <Button size="sm" variant="link" className="px-0 h-auto" onClick={() => setInspecting(i)}>Re-inspect</Button>}
                      </div>
                    )}
                  </div>
                ))}
                {settled ? (
                  <p className="text-sm flex items-center gap-2 text-muted-foreground"><ShieldCheck className="h-4 w-4" />Stock settled {format(new Date(detail.ret?.disposition_applied_at || ''), 'dd MMM yyyy, hh:mm a')}. This return is locked.</p>
                ) : canSettle && detail.ret && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <p className="text-xs text-muted-foreground">{allInspected ? `Ready: ${restockTotal} unit(s) will return to saleable stock.` : 'Inspect every item before settling stock.'}</p>
                    <Button onClick={() => setSettleOpen(true)} disabled={!allInspected}>Settle stock</Button>
                  </div>
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>

      {inspecting && detail && <InspectionDialog item={inspecting} orderId={detail.order.id} onClose={() => setInspecting(null)} />}

      <Dialog open={settleOpen} onOpenChange={setSettleOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Settle stock for {detail?.order.order_number}</DialogTitle>
            <DialogDescription>{restockTotal} unit(s) go back to saleable stock. Damaged, quarantined, missing and disputed units are recorded but never added to saleable stock. This can only be done once.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSettleOpen(false)}>Back</Button>
            <Button onClick={() => settle.mutate()} disabled={settle.isPending}>{settle.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Settle stock</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
};

export default Returns;
