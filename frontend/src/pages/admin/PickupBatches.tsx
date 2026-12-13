import { Fragment } from 'react';
import { useEffect, useMemo, useState } from 'react';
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
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Package, Plus, Printer, Truck, X } from 'lucide-react';
import { TONE_CLASSES } from '@/lib/orderLifecycle';
import { cn } from '@/lib/utils';

const BATCH_STATUS: Record<string, { label: string; tone: keyof typeof TONE_CLASSES }> = {
  draft: { label: 'Waiting for rider', tone: 'warning' },
  partial: { label: 'Partly handed over', tone: 'info' },
  handed_over: { label: 'Handed over', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};
const errorText = (e: unknown) => (e as { message?: string })?.message || 'Something went wrong';
const escapeHtml = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

type ReadyOrder = { id: string; order_number: string; customer_name: string; customer_phone: string; customer_address: string; total: number; courier_id: string | null; tracking_code: string | null; consignment_id: string | null; pickup_status: string };

const PickupBatches = ({ embedded = false }: { embedded?: boolean } = {}) => {
  const Shell = embedded ? Fragment : AdminLayout;
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [form, setForm] = useState({ date: format(new Date(), 'yyyy-MM-dd'), courier: '', rider: '', phone: '', notes: '' });
  const [openBatch, setOpenBatch] = useState<string | null>(null);
  const [handed, setHanded] = useState<Set<string>>(new Set());
  const [handoverConfirm, setHandoverConfirm] = useState(false);
  const [releaseReason, setReleaseReason] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string | null>(null);

  useEffect(() => {
    const ids = params.get('orders');
    if (ids) { setPicked(new Set(ids.split(',').filter(Boolean))); setCreateOpen(true); setParams((p) => { p.delete('orders'); return p; }, { replace: true }); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: couriers } = useQuery({
    queryKey: ['active-couriers'],
    queryFn: async () => (await supabase.from('couriers').select('id, name, code, is_active').eq('is_active', true)).data || [],
  });
  const courierName = (id: string | null) => couriers?.find((c) => c.id === id)?.name || '—';

  const { data: ready, isLoading: loadingReady } = useQuery({
    queryKey: ['admin-orders', 'ready-for-batch'],
    enabled: createOpen,
    queryFn: async () => {
      const { data, error } = await supabase.from('orders')
        .select('id, order_number, customer_name, customer_phone, customer_address, total, courier_id, tracking_code, consignment_id, pickup_status')
        .eq('is_deleted', false).in('status', ['confirmed', 'shipped']).eq('fulfillment_status', 'label_created').eq('return_status', 'none').neq('pickup_status', 'picked_up')
        .order('created_at', { ascending: true }).limit(300);
      if (error) throw error;
      return data as ReadyOrder[];
    },
  });

  const { data: batches, isLoading } = useQuery({
    queryKey: ['admin-orders', 'pickup-batches'],
    queryFn: async () => {
      const { data, error } = await supabase.from('pickup_batches').select('*').order('pickup_date', { ascending: false }).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
  });

  const { data: batchItems } = useQuery({
    queryKey: ['admin-orders', 'pickup-batch-items', openBatch],
    enabled: !!openBatch,
    queryFn: async () => {
      const { data, error } = await supabase.from('pickup_batch_items')
        .select('id, order_id, handed_over, handed_over_at, removed_at, order:orders(order_number, customer_name, customer_phone, customer_address, total, tracking_code, consignment_id)')
        .eq('batch_id', openBatch || '').is('removed_at', null);
      if (error) throw error;
      return data as unknown as { id: string; order_id: string; handed_over: boolean; handed_over_at: string | null; order: ReadyOrder }[];
    },
  });
  const current = batches?.find((b) => b.id === openBatch);
  useEffect(() => { setHanded(new Set((batchItems || []).filter((i) => i.handed_over).map((i) => i.order_id))); }, [batchItems]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-orders'] });

  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('create_pickup_batch', {
        _order_ids: [...picked], _pickup_date: form.date, _courier_id: form.courier || null, _rider_name: form.rider, _rider_phone: form.phone, _notes: form.notes,
      } as never);
      if (error) throw error;
      return data as unknown as string;
    },
    onSuccess: (id) => { toast({ title: 'Pickup batch created', description: `${picked.size} parcel(s). Scheduled internally; not yet collected.` }); setCreateOpen(false); setPicked(new Set()); refresh(); setOpenBatch(id); },
    onError: (e) => toast({ title: 'Batch not created', description: errorText(e), variant: 'destructive' }),
  });

  const handover = useMutation({
    mutationFn: async () => {
      const newly = [...handed].filter((id) => !batchItems?.find((i) => i.order_id === id)?.handed_over);
      const { error } = await supabase.rpc('record_pickup_handover', { _batch_id: openBatch || '', _handed_order_ids: newly, _rider_name: current?.rider_name || '', _rider_phone: current?.rider_phone || '' });
      if (error) throw error;
      return newly.length;
    },
    onSuccess: (n) => { toast({ title: 'Handover recorded', description: `${n} parcel(s) marked as physically collected and Shipped.` }); setHandoverConfirm(false); refresh(); },
    onError: (e) => toast({ title: 'Handover not saved', description: errorText(e), variant: 'destructive' }),
  });

  const release = useMutation({
    mutationFn: async (reason: string) => { const { error } = await supabase.rpc('release_pickup_remainder', { _batch_id: openBatch || '', _reason: reason }); if (error) throw error; },
    onSuccess: () => { setReleaseReason(null); refresh(); toast({ title: 'Untaken parcels available for rescheduling' }); },
    onError: e => toast({ title: 'Not released', description: errorText(e), variant: 'destructive' }),
  });
  const { data: reconciliation } = useQuery({ queryKey: ['admin-orders', 'pickup-reconciliation'], queryFn: async () => { const { data, error } = await supabase.rpc('pickup_reconciliation'); if (error) throw error; return data as { id: string; order_number: string; courier_status_raw: string | null }[]; } });
  const cancel = useMutation({
    mutationFn: async (reason: string) => {
      const { error } = await supabase.rpc('cancel_pickup_batch', { _batch_id: openBatch || '', _reason: reason });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: 'Batch cancelled' }); setCancelReason(null); refresh(); },
    onError: (e) => toast({ title: 'Not cancelled', description: errorText(e), variant: 'destructive' }),
  });

  const printManifest = () => {
    if (!current || !batchItems) return;
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) { toast({ title: 'Allow pop-ups to print the manifest', variant: 'destructive' }); return; }
    const rows = batchItems.map((i, n) => `<tr><td>${n + 1}</td><td>${escapeHtml(i.order.order_number)}</td><td>${escapeHtml(i.order.tracking_code || i.order.consignment_id || '')}</td><td>${escapeHtml(i.order.customer_name)}<br/>${escapeHtml(i.order.customer_phone)}</td><td>${escapeHtml(i.order.customer_address)}</td><td>৳${escapeHtml(i.order.total)}</td><td>${i.handed_over ? '✔' : '☐'}</td></tr>`).join('');
    w.document.write(`<html><head><title>${escapeHtml(current.batch_number)}</title><style>body{font-family:sans-serif;padding:24px}table{width:100%;border-collapse:collapse;font-size:12px}td,th{border:1px solid #999;padding:6px;text-align:left;vertical-align:top}h1{font-size:18px}.sig{margin-top:48px;display:flex;justify-content:space-between}</style></head><body>
      <h1>Pickup handover manifest — ${escapeHtml(current.batch_number)}</h1>
      <p>Pickup date: ${escapeHtml(current.pickup_date)} · Courier: ${escapeHtml(courierName(current.courier_id))} · Rider: ${escapeHtml(current.rider_name || '')} ${escapeHtml(current.rider_phone || '')} · Parcels: ${batchItems.length}</p>
      <table><thead><tr><th>#</th><th>Order</th><th>Tracking</th><th>Customer</th><th>Address</th><th>COD</th><th>Handed</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="sig"><div>Handed over by: ____________________</div><div>Rider signature: ____________________</div></div>
      <script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };

  const canCreate = hasPermission('orders.ship');
  const canHand = hasPermission('orders.pickup_confirm');
  const handedChanged = useMemo(() => [...handed].some((id) => !batchItems?.find((i) => i.order_id === id)?.handed_over), [handed, batchItems]);

  return (
    <Shell>
      <AdminPageHeader title="Pickup batches" description="Group booked parcels for the courier rider and record what was physically handed over.">
        {canCreate && <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-2" />New batch</Button>}
      </AdminPageHeader>

      {!!reconciliation?.length && <details className="mb-3 border-b pb-2 text-sm"><summary className="cursor-pointer text-cart">{reconciliation.length} historical pickups need verification</summary><div className="flex flex-wrap gap-2 pt-2">{reconciliation.map(o => <span key={o.id} className="text-xs">{o.order_number} · {o.courier_status_raw || 'No courier evidence'}</span>)}</div></details>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Batches</CardTitle></CardHeader>
          <CardContent className="p-0">
            {isLoading ? <div className="p-4 space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div> : !batches?.length ? (
              <div className="p-8 text-center text-muted-foreground"><Package className="h-10 w-10 mx-auto mb-2 opacity-40" /><p>No pickup batches yet.</p><p className="text-xs">Book parcels, then create a batch.</p></div>
            ) : (
              <ul className="divide-y">
                {batches.map((b) => (
                  <li key={b.id}>
                    <button type="button" onClick={() => setOpenBatch(b.id)} className={cn('w-full text-left px-4 py-3 hover:bg-accent', openBatch === b.id && 'bg-primary/5')}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{b.batch_number}</span>
                        <Badge variant="outline" className={cn('text-[10px]', TONE_CLASSES[BATCH_STATUS[b.status]?.tone || 'neutral'])}>{BATCH_STATUS[b.status]?.label || b.status}</Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">{format(new Date(b.pickup_date), 'dd MMM yyyy')} · {courierName(b.courier_id)} · {b.handed_count}/{b.parcel_count} handed{b.rider_name ? ` · ${b.rider_name}` : ''}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          {!current ? <CardContent className="p-8 text-center text-muted-foreground">Select a batch to see its parcels.</CardContent> : (
            <>
              <CardHeader className="pb-2 flex-row items-start justify-between space-y-0 gap-2">
                <div>
                  <CardTitle className="text-base">{current.batch_number}</CardTitle>
                  <p className="text-xs text-muted-foreground">{format(new Date(current.pickup_date), 'dd MMM yyyy')} · {courierName(current.courier_id)} · Rider {current.rider_name || '—'} {current.rider_phone || ''}</p>
                  {current.handed_over_by_name && <p className="text-xs text-muted-foreground">Handed over by {current.handed_over_by_name}{current.handed_over_at ? ` · ${format(new Date(current.handed_over_at), 'dd MMM, hh:mm a')}` : ''}</p>}
                </div>
                <div className="flex gap-2 flex-wrap justify-end">
                  <Button size="sm" variant="outline" onClick={printManifest} disabled={!batchItems?.length}><Printer className="h-4 w-4 mr-1" />Manifest</Button>
                  {canCreate && current.status === 'draft' && <Button size="sm" variant="ghost" onClick={() => setCancelReason('')}><X className="h-4 w-4 mr-1" />Cancel</Button>}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {!batchItems ? <Skeleton className="h-32" /> : (
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead className="w-10">Handed</TableHead><TableHead>Order</TableHead><TableHead>Customer</TableHead><TableHead>Tracking</TableHead><TableHead className="text-right">COD</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {batchItems.map((i) => (
                          <TableRow key={i.id}>
                            <TableCell>
                              <Checkbox aria-label={`Handed ${i.order.order_number}`} checked={handed.has(i.order_id)} disabled={i.handed_over || !canHand || current.status === 'cancelled'}
                                onCheckedChange={(c) => setHanded((prev) => { const n = new Set(prev); if (c) n.add(i.order_id); else n.delete(i.order_id); return n; })} />
                            </TableCell>
                            <TableCell className="font-medium">{i.order.order_number}</TableCell>
                            <TableCell><div>{i.order.customer_name}</div><div className="text-xs text-muted-foreground">{i.order.customer_phone}</div></TableCell>
                            <TableCell className="text-xs">{i.order.tracking_code || i.order.consignment_id || '—'}</TableCell>
                            <TableCell className="text-right">৳{i.order.total}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                {canHand && current.status !== 'cancelled' && current.status !== 'handed_over' && (
                  <div className="flex items-center justify-between gap-2">
                    <Button variant="outline" size="sm" onClick={() => setHanded(new Set(batchItems?.map((i) => i.order_id)))}>Tick all</Button>{canCreate && <Button size="sm" variant="outline" onClick={() => setReleaseReason('')}>Reschedule untaken</Button>}
                    <Button onClick={() => setHandoverConfirm(true)} disabled={!handedChanged}><Truck className="h-4 w-4 mr-2" />Record handover</Button>
                  </div>
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New pickup batch</DialogTitle>
            <DialogDescription>Choose booked parcels. Creating a batch schedules pickup internally only — parcels count as collected after you record the handover.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Pickup date</Label><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div className="space-y-1">
              <Label>Courier</Label>
              <Select value={form.courier} onValueChange={(v) => setForm({ ...form, courier: v })}>
                <SelectTrigger><SelectValue placeholder="Select courier" /></SelectTrigger>
                <SelectContent>{couriers?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Rider name</Label><Input value={form.rider} maxLength={120} onChange={(e) => setForm({ ...form, rider: e.target.value })} /></div>
            <div className="space-y-1"><Label>Rider phone</Label><Input value={form.phone} maxLength={20} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="space-y-1 sm:col-span-2"><Label>Notes</Label><Textarea rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <div className="rounded-md border max-h-72 overflow-y-auto">
            {loadingReady ? <Skeleton className="h-24 m-2" /> : !ready?.length ? <p className="p-4 text-sm text-muted-foreground">No eligible booked parcels. Create courier bookings first.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead className="w-10"><Checkbox aria-label="Select all" checked={ready.length > 0 && ready.every((o) => picked.has(o.id))} onCheckedChange={(c) => setPicked(c ? new Set(ready.map((o) => o.id)) : new Set())} /></TableHead><TableHead>Order</TableHead><TableHead>Customer</TableHead><TableHead>Courier</TableHead><TableHead>Pickup</TableHead></TableRow></TableHeader>
                <TableBody>
                  {ready.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell><Checkbox aria-label={`Select ${o.order_number}`} checked={picked.has(o.id)} onCheckedChange={(c) => setPicked((p) => { const n = new Set(p); if (c) n.add(o.id); else n.delete(o.id); return n; })} /></TableCell>
                      <TableCell className="font-medium">{o.order_number}</TableCell>
                      <TableCell><div>{o.customer_name}</div><div className="text-xs text-muted-foreground">{o.customer_phone}</div></TableCell>
                      <TableCell className="text-xs">{courierName(o.courier_id)}</TableCell>
                      <TableCell className="text-xs">{o.pickup_status === 'requested' ? 'Requested' : 'Not requested'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
          {picked.size > 0 && ready && [...picked].some((id) => !ready.find((o) => o.id === id)) && (
            <p className="text-xs text-destructive">Some selected parcels are not eligible. Book them first or remove them from this selection.</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={() => create.mutate()} disabled={!picked.size || !form.date || create.isPending}>{create.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Create batch ({picked.size})</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={handoverConfirm} onOpenChange={setHandoverConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm physical handover</DialogTitle>
            <DialogDescription>The ticked parcels will be marked as collected by the rider and their orders set to Shipped. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setHandoverConfirm(false)}>Back</Button>
            <Button onClick={() => handover.mutate()} disabled={handover.isPending}>{handover.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Yes, rider collected them</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={releaseReason !== null} onOpenChange={o => !o && setReleaseReason(null)}><DialogContent><DialogHeader><DialogTitle>Release untaken parcels</DialogTitle><DialogDescription>Already handed parcels stay recorded. Remaining parcels become available for a new dated batch.</DialogDescription></DialogHeader><Input aria-label="Rescheduling reason" maxLength={300} value={releaseReason || ''} onChange={e => setReleaseReason(e.target.value)} placeholder="Reason" /><DialogFooter><Button variant="outline" onClick={() => setReleaseReason(null)}>Back</Button><Button disabled={!releaseReason?.trim() || release.isPending} onClick={() => release.mutate(releaseReason || '')}>Release remainder</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={cancelReason !== null} onOpenChange={(o) => !o && setCancelReason(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel batch</DialogTitle><DialogDescription>Parcels become available for a new batch. Each order's timeline keeps the record.</DialogDescription></DialogHeader>
          <div className="space-y-1"><Label>Reason</Label><Input value={cancelReason || ''} maxLength={300} onChange={(e) => setCancelReason(e.target.value)} /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelReason(null)}>Back</Button>
            <Button variant="destructive" disabled={!cancelReason?.trim() || cancel.isPending} onClick={() => cancel.mutate(cancelReason || '')}>Cancel batch</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
};

export default PickupBatches;
