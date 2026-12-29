import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, formatDistanceToNow } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertTriangle, CheckCircle2, History, Loader2, MessageSquarePlus, PackageCheck, RotateCcw, Truck } from 'lucide-react';
import {
  COURIER_LABELS, EVENT_LABELS, FULFILLMENT_LABELS, MANUAL_COURIER_STATUSES, NOTE_REASONS, NOTE_SOURCES, NOTE_SOURCE_LABEL, PACKAGING_CONDITIONS,
  PICKUP_LABELS, RETURN_LABELS, isTrackingStale, labelFor, courierStage, hasPickupEvidence, TONE_CLASSES,
} from '@/lib/orderLifecycle';
import { StatusPill } from './LifecycleBadges';

type Action = { kind: 'ready_to_ship' | 'undo_ready' | 'record_label' | 'request_pickup' | 'confirm_pickup' | 'manual_courier' | 'return_status' | 'receive_return' | 'add_note' };

const errorText = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message || 'Something went wrong');

const OrderLifecyclePanel = ({ orderId, readOnly = false }: { orderId: string; readOnly?: boolean }) => {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [toReseller, setToReseller] = useState(false);
  const [followUp, setFollowUp] = useState(false);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [resolving, setResolving] = useState<{ id: string; text: string } | null>(null);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  // Another staff member currently has this order locked (see OrderDetails/useOrderLock): block
  // every status-changing action here, same as the customer-edit/add-item/discount triggers do.
  const blockIfLocked = () => {
    if (readOnly) { toast({ title: 'Someone else is editing this order now', variant: 'destructive' }); return true; }
    return false;
  };

  const { data: order, isLoading } = useQuery({
    queryKey: ['admin-orders', 'lifecycle', orderId],
    queryFn: async () => {
      const { data, error } = await supabase.from('orders').select('*').eq('id', orderId).single();
      if (error) throw error;
      const { data: verified, error: evidenceError } = await supabase.rpc('order_has_pickup_evidence', { o: data });
      if (evidenceError) throw evidenceError;
      return { ...data, pickup_verified: verified };
    },
  });
  const { data: returnItems } = useQuery({
    queryKey: ['admin-orders', 'return-selection', orderId],
    enabled: action?.kind === 'receive_return',
    queryFn: async () => {
      const { data, error } = await supabase.from('order_items').select('id, product_name, quantity, size, color').eq('order_id', orderId);
      if (error) throw error;
      return data;
    },
  });
  const { data: couriers } = useQuery({
    queryKey: ['active-couriers'],
    queryFn: async () => (await supabase.from('couriers').select('id, name, code, is_active').eq('is_active', true)).data || [],
  });
  const { data: notes } = useQuery({
    queryKey: ['admin-orders', 'notes', orderId],
    queryFn: async () => {
      const { data, error } = await supabase.from('order_courier_notes').select('*').eq('order_id', orderId).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const { data: timeline } = useQuery({
    queryKey: ['admin-orders', 'timeline', orderId],
    queryFn: async () => {
      const [ev, ce] = await Promise.all([
        supabase.from('order_events').select('*').eq('order_id', orderId).order('created_at', { ascending: false }).limit(200),
        supabase.from('courier_tracking_events').select('id, provider, raw_status, normalized_status, message, event_at, source').eq('order_id', orderId).order('event_at', { ascending: false }).limit(200),
      ]);
      if (ev.error) throw ev.error;
      if (ce.error) throw ce.error;
      const rows = [
        ...(ev.data || []).filter((e) => e.event_type !== 'courier_status_changed').map((e) => ({ id: e.id, at: e.created_at, kind: 'event' as const, e })),
        ...(ce.data || []).map((c) => ({ id: c.id, at: c.event_at, kind: 'courier' as const, c })),
      ];
      return rows.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
    },
  });
  const { data: lastCheck, isError: checkHistoryError } = useQuery({
    queryKey: ['admin-orders', 'courier-check', orderId],
    queryFn: async () => {
      const { data, error } = await supabase.from('webhook_logs')
        .select('created_at, processing_result, status_received, error_message')
        .eq('order_id', orderId).in('event', ['auto_status_check', 'bulk_status_check', 'manual_status_check'])
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-orders'] });

  const run = useMutation({
    mutationFn: async (a: Action) => {
      const note = form.note?.trim() || null;
      let res: { error: unknown } = { error: null };
      switch (a.kind) {
        case 'ready_to_ship': case 'undo_ready': case 'request_pickup':
          res = await supabase.rpc('order_fulfillment_action', { _order_id: orderId, _action: a.kind, _note: note, _data: {} });
          break;
        case 'record_label':
          res = await supabase.rpc('order_fulfillment_action', { _order_id: orderId, _action: 'record_label', _note: note, _data: { tracking_code: form.tracking?.trim() || '', courier_id: form.courier || '' } });
          break;
        case 'confirm_pickup':
          res = await supabase.rpc('order_fulfillment_action', { _order_id: orderId, _action: 'confirm_pickup', _note: note, _data: { courier_id: form.courier || '' } });
          break;
        case 'manual_courier':
          if (!form.courierStatus) throw new Error('Choose the courier status');
          res = await supabase.rpc('record_manual_courier_status', { _order_id: orderId, _status: form.courierStatus, _note: note || '' });
          break;
        case 'return_status':
          if (!form.returnStatus) throw new Error('Choose the return stage');
          res = await supabase.rpc('update_order_return', { _order_id: orderId, _status: form.returnStatus, _reason: form.reason?.trim() || '', _return_tracking: form.returnTracking?.trim() || '' });
          break;
        case 'receive_return':
          if (!form.packaging) throw new Error('Choose the parcel packaging condition');
          res = await supabase.rpc('receive_selected_order_return', { _order_id: orderId, _packaging_condition: form.packaging, _note: note || '', _items: (returnItems || []).filter(i => (returnQuantities[i.id] || 0) > 0).map(i => ({ order_item_id: i.id, quantity: returnQuantities[i.id] })) });
          break;
        case 'add_note':
          if (!note) throw new Error('Write a note');
          res = await supabase.rpc('add_order_courier_note', {
            _order_id: orderId, _source: form.source || 'staff', _reason: form.reason || null, _courier_status: order?.courier_status_raw || order?.courier_status || null,
            _note: note, _requires_follow_up: followUp, _follow_up_at: form.followUpAt ? new Date(form.followUpAt).toISOString() : null,
            _visible_to_reseller: !!order?.reseller_id && toReseller,
          } as never);
          break;
      }
      if (res.error) throw res.error;
    },
    onSuccess: () => {
      toast({ title: 'Saved', description: 'The order timeline was updated.' });
      setAction(null); setForm({}); setFollowUp(false); refresh();
    },
    onError: (e) => toast({ title: 'Not saved', description: errorText(e), variant: 'destructive' }),
  });

  const resolve = useMutation({
    mutationFn: async ({ id, text }: { id: string; text: string }) => {
      const { error } = await supabase.rpc('resolve_order_courier_note', { _note_id: id, _resolution: text });
      if (error) throw error;
    },
    onSuccess: () => { setResolving(null); refresh(); toast({ title: 'Issue resolved' }); },
    onError: (e) => toast({ title: 'Not resolved', description: errorText(e), variant: 'destructive' }),
  });

  if (isLoading || !order) return <Skeleton className="h-48 w-full" />;

  const canShip = hasPermission('orders.ship');
  const canPickup = hasPermission('orders.pickup_confirm');
  const canStatus = hasPermission('orders.status_update');
  const canReturn = hasPermission('orders.return_receive');
  const canNote = hasPermission('orders.edit') || canStatus;
  const shipStage = ['confirmed', 'shipped'].includes(order.status);
  const returnReceived = ['inspection_pending', 'inspected', 'restocked', 'damaged', 'missing_item', 'disputed'].includes(order.return_status);
  const courierName = couriers?.find((c) => c.id === order.courier_id)?.name;
  const stale = isTrackingStale(order);

  const open = (kind: Action['kind'], preset: Record<string, string> = {}) => { if (blockIfLocked()) return; setReturnQuantities({}); setForm(preset); setFollowUp(false); setAction({ kind }); };

  const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b last:border-0">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="text-right text-sm">{children}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Truck className="h-4 w-4" />Shipping & courier</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Row label="Packing"><StatusPill map={FULFILLMENT_LABELS} value={order.fulfillment_status} /></Row>
            <Row label="Pickup">
              <Badge variant="outline" className={TONE_CLASSES[hasPickupEvidence(order) ? "success" : "warning"]}>{order.pickup_status === "picked_up" && !hasPickupEvidence(order) ? "Pickup unverified" : labelFor(PICKUP_LABELS, order.pickup_status).label}</Badge>
              {order.picked_up_at && hasPickupEvidence(order) && order.pickup_source === "staff" && <div className="text-[11px] text-muted-foreground">Collected {format(new Date(order.picked_up_at), 'dd MMM, hh:mm a')}{order.pickup_source ? ` · by ${order.pickup_source}` : ''}</div>}
              {order.pickup_status === 'requested' && <div className="text-[11px] text-muted-foreground">Not yet collected by the rider</div>}
            </Row>
            <Row label="Courier">
              {order.courier_status ? <Badge variant="outline" className={TONE_CLASSES[courierStage(order).tone]}>{courierStage(order).label}</Badge> : <span className="text-muted-foreground text-xs">No courier update yet</span>}
              {order.courier_status_raw && <div className="text-[11px] text-muted-foreground">Courier said “{order.courier_status_raw}”</div>}
              <div className="text-[11px] text-muted-foreground">{courierName || 'No courier'}{order.tracking_code ? ` · ${order.tracking_code}` : ''}{order.consignment_id ? ` · CN ${order.consignment_id}` : ''}</div>
              <div className={stale ? 'text-[11px] text-destructive' : 'text-[11px] text-muted-foreground'}>
                {order.courier_last_sync_at ? `Last synced ${formatDistanceToNow(new Date(order.courier_last_sync_at), { addSuffix: true })}` : order.consignment_id ? 'Never synced with the courier' : 'No live tracking — manual updates only'}
                {stale && ' · stale'}
              </div>
              <div className="mt-1 max-w-sm text-xs text-muted-foreground break-words">
                {checkHistoryError ? 'Last courier check could not be verified.' : lastCheck?.processing_result === 'no_change'
                  ? `Checked ${format(new Date(lastCheck.created_at), 'dd MMM, hh:mm a')}: courier still reports “${lastCheck.status_received || 'unchanged'}”.`
                  : lastCheck?.processing_result === 'unsupported_status' ? `Courier returned “${lastCheck.status_received}”; this status is not recognized. The saved status was preserved.`
                  : lastCheck?.error_message ? `Courier check failed: ${lastCheck.error_message}`
                  : null}
                {order.status === 'shipped' && (order.consignment_id || order.tracking_code) && <p>Waiting for the next courier callback or automatic check (every 30 minutes).</p>}
              </div>
            </Row>
            <Row label="Return"><StatusPill map={RETURN_LABELS} value={order.return_status} /></Row>
            <Row label="Courier COD remittance"><span className="text-xs text-muted-foreground">Not verified by delivery status</span></Row>
            {(order.courier_delivery_charge != null || order.courier_return_charge != null) && (
              <Row label="Courier charges">
                {order.courier_delivery_charge != null && <div>Delivery ৳{order.courier_delivery_charge}</div>}
                {order.courier_return_charge != null && <div>Return ৳{order.courier_return_charge}</div>}
              </Row>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {canShip && order.status === 'confirmed' && order.fulfillment_status === 'none' && <Button size="sm" onClick={() => open('ready_to_ship')}><PackageCheck className="h-4 w-4 mr-1" />Packing / branding complete</Button>}
            {canShip && order.fulfillment_status === 'ready_to_ship' && order.pickup_status === 'none' && <Button size="sm" variant="outline" onClick={() => open('undo_ready')}>Undo Ready to Ship</Button>}
            {canShip && shipStage && <Button size="sm" variant="outline" onClick={() => open('record_label', { tracking: order.tracking_code || '', courier: order.courier_id || '' })}>Record label / tracking ID</Button>}
            {canShip && shipStage && order.fulfillment_status !== 'none' && order.pickup_status === 'none' && <Button size="sm" variant="outline" onClick={() => open('request_pickup')}>Record pickup request</Button>}
            {canPickup && shipStage && order.fulfillment_status === 'label_created' && order.return_status === 'none' && !hasPickupEvidence(order) && <Button size="sm" variant="outline" onClick={() => open('confirm_pickup', { courier: order.courier_id || '' })}>Confirm physical pickup</Button>}
            {canStatus && order.pickup_status === 'picked_up' && order.status === 'shipped' && <Button size="sm" variant="outline" onClick={() => open('manual_courier')}>Manual courier update</Button>}
            <Button size="sm" variant="ghost" asChild><Link to="/admin/orders?view=pickups">Pickup batches</Link></Button>
          </div>
        </CardContent>
      </Card>

      {(order.return_status !== 'none' || ['shipped', 'delivered', 'cancelled', 'returned'].includes(order.status)) && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><RotateCcw className="h-4 w-4" />Return</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-xs text-muted-foreground">
              Cancelling an order before the courier picks it up puts its stock back on the shelf (reopening takes it again). A parcel the courier returns only goes back into stock after inspection.
            </p>
            <div className="flex flex-wrap gap-2">
              {canReturn && !returnReceived && order.pickup_status === 'picked_up' && (
                <Button size="sm" variant="outline" onClick={() => open('return_status', { returnStatus: order.return_status === 'none' ? 'expected' : order.return_status })}>Update return stage</Button>
              )}
              {canReturn && !returnReceived && order.return_status !== 'none' && <Button size="sm" onClick={() => open('receive_return')}>Record parcel received</Button>}
              {returnReceived && <Button size="sm" variant="outline" asChild><Link to={`/admin/orders?view=returns&order=${order.id}`}>Open inspection</Link></Button>}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base flex items-center gap-2"><MessageSquarePlus className="h-4 w-4" />Courier notes & issues</CardTitle>
          {canNote && <Button size="sm" variant="outline" onClick={() => open('add_note')}>Add note</Button>}
        </CardHeader>
        <CardContent className="space-y-2">
          {!notes?.length && <p className="text-sm text-muted-foreground">No courier notes received. Rider notes may be unavailable from this courier.</p>}
          {notes?.map((n) => {
            const open_ = n.requires_follow_up && !n.resolved_at;
            return (
              <div key={n.id} className={open_ ? 'rounded-md border border-destructive/40 bg-destructive/5 p-2' : 'rounded-md border p-2'}>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {open_ && <AlertTriangle className="h-3.5 w-3.5 text-destructive" />}
                  {n.reason && <Badge variant="outline" className="text-[10px]">{NOTE_REASONS[n.reason] || n.reason}</Badge>}
                  <span className="text-muted-foreground">{n.provider_event_id ? `${n.provider} · imported` : (n.source === 'reseller' || n.source === 'reseller_rider') ? `From reseller · ${NOTE_SOURCE_LABEL[n.source]}` : `Staff-recorded · ${NOTE_SOURCE_LABEL[n.source] || n.source}`} · {n.created_by_name || 'System'} · {format(new Date(n.created_at), 'dd MMM yyyy, hh:mm a')}</span>
                  {n.courier_status && <span className="text-muted-foreground">· courier: {n.courier_status}</span>}
                  {(n as any).visible_to_reseller && n.source !== 'reseller' && n.source !== 'reseller_rider' && <Badge variant="outline" className="border-orange-300 text-[10px] text-orange-800">Shown to reseller</Badge>}
                </div>
                <p className="text-sm mt-1 whitespace-pre-wrap">{n.note}</p>{n.provider_event_id && <p className="text-[11px] text-muted-foreground">{n.occurred_at ? `Courier time: ${format(new Date(n.occurred_at), "dd MMM, hh:mm a")}` : "Courier occurrence time unavailable"}</p>}
                {n.follow_up_at && !n.resolved_at && <p className="text-xs text-muted-foreground">Follow up by {format(new Date(n.follow_up_at), 'dd MMM, hh:mm a')}</p>}
                {n.resolved_at ? (
                  <p className="text-xs text-muted-foreground mt-1"><CheckCircle2 className="inline h-3 w-3 mr-1" />Resolved by {n.resolved_by_name} · {format(new Date(n.resolved_at), 'dd MMM, hh:mm a')}: {n.resolution}</p>
                ) : open_ && canNote && (
                  resolving?.id === n.id ? (
                    <div className="flex gap-2 mt-2">
                      <Input value={resolving.text} onChange={(e) => setResolving({ id: n.id, text: e.target.value })} placeholder="How was it resolved?" maxLength={1000} />
                      <Button size="sm" disabled={!resolving.text.trim() || resolve.isPending} onClick={() => resolve.mutate(resolving)}>{resolve.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setResolving(null)}>Cancel</Button>
                    </div>
                  ) : <Button size="sm" variant="link" className="px-0 h-auto mt-1" onClick={() => { if (!blockIfLocked()) setResolving({ id: n.id, text: '' }); }}>Mark resolved</Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><History className="h-4 w-4" />Timeline</CardTitle></CardHeader>
        <CardContent>
          {!timeline ? <Skeleton className="h-24 w-full" /> : !timeline.length ? <p className="text-sm text-muted-foreground">No events recorded yet.</p> : (
            <ol className="relative border-l ml-2 space-y-3">
              {timeline.map((t) => (
                <li key={t.kind + t.id} className="ml-4">
                  <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  {t.kind === 'event' ? (
                    <div className="text-sm">
                      <span className="font-medium">{EVENT_LABELS[t.e.event_type] || t.e.event_type.replace(/_/g, ' ')}</span>
                      {(t.e.from_value || t.e.to_value) && t.e.field !== 'note' && (
                        <span className="text-muted-foreground"> {t.e.from_value ? `${t.e.from_value.replace(/_/g, ' ')} → ` : ''}{t.e.to_value?.replace(/_/g, ' ')}</span>
                      )}
                      <div className="text-[11px] text-muted-foreground">{format(new Date(t.at), 'dd MMM yyyy, hh:mm a')} · {t.e.actor_name || (t.e.source === 'system' ? 'System' : t.e.source)}{t.e.source !== 'staff' && t.e.actor_name ? ` · ${t.e.source}` : ''}</div>
                      {(t.e.reason || t.e.note) && <div className="text-xs mt-0.5">{[t.e.reason, t.e.note].filter(Boolean).join(' — ')}</div>}
                    </div>
                  ) : (
                    <div className="text-sm">
                      <span className="font-medium">Courier: {labelFor(COURIER_LABELS, t.c.normalized_status).label}</span>
                      <span className="text-muted-foreground"> (“{t.c.raw_status}”)</span>
                      <div className="text-[11px] text-muted-foreground">{format(new Date(t.at), 'dd MMM yyyy, hh:mm a')} · {t.c.provider} · {t.c.source}</div>
                      {t.c.message && <div className="text-xs mt-0.5">{t.c.message}</div>}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!action} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{({
              ready_to_ship: 'Confirm packing / branding complete', undo_ready: 'Undo Ready to Ship', record_label: 'Record label / tracking ID', request_pickup: 'Record pickup request',
              confirm_pickup: 'Confirm physical pickup', manual_courier: 'Manual courier update', return_status: 'Update return stage', receive_return: 'Record return parcel received', add_note: 'Add courier note',
            } as Record<Action['kind'], string>)[action?.kind || 'add_note']}</DialogTitle>
            <DialogDescription>
              {action?.kind === 'confirm_pickup' && 'Only confirm when the rider has physically taken the parcel. This marks the order Shipped and cannot be undone.'}
              {action?.kind === 'request_pickup' && 'This records internal pickup scheduling, not a request sent to the courier.'}
              {action?.kind === 'record_label' && 'A label or booking does not mean the parcel was collected.'}
              {action?.kind === 'manual_courier' && 'Use this when the courier has no live tracking. A note is required.'}
              {action?.kind === 'receive_return' && 'Confirm the parcel is physically with you. Stock does not change until each item is inspected.'}
              {action?.kind === 'return_status' && 'Stock does not change at this stage.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {(action?.kind === 'record_label' || (action?.kind === 'confirm_pickup' && !(order as any)?.courier_self_booked)) && (
              <div className="space-y-1">
                <Label>Courier</Label>
                <Select value={form.courier || ''} onValueChange={(v) => set('courier', v)}>
                  <SelectTrigger><SelectValue placeholder="Select courier" /></SelectTrigger>
                  <SelectContent>{couriers?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {action?.kind === 'record_label' && (
              <div className="space-y-1"><Label>Tracking ID</Label><Input value={form.tracking || ''} onChange={(e) => set('tracking', e.target.value)} maxLength={120} placeholder="Letters, numbers, - or _" /></div>
            )}
            {action?.kind === 'manual_courier' && (
              <div className="space-y-1">
                <Label>Courier status</Label>
                <Select value={form.courierStatus || ''} onValueChange={(v) => set('courierStatus', v)}>
                  <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
                  <SelectContent>{MANUAL_COURIER_STATUSES.map((s) => <SelectItem key={s} value={s}>{COURIER_LABELS[s].label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {action?.kind === 'return_status' && (
              <>
                <div className="space-y-1">
                  <Label>Return stage</Label>
                  <Select value={form.returnStatus || ''} onValueChange={(v) => set('returnStatus', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{['expected', 'in_transit', 'returned_to_merchant'].map((s) => <SelectItem key={s} value={s}>{RETURN_LABELS[s].label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Return reason</Label><Input value={form.reason || ''} onChange={(e) => set('reason', e.target.value)} maxLength={300} /></div>
                <div className="space-y-1"><Label>Return tracking ID (optional)</Label><Input value={form.returnTracking || ''} onChange={(e) => set('returnTracking', e.target.value)} maxLength={120} /></div>
              </>
            )}
            {action?.kind === 'receive_return' && (
              <div className="space-y-1">
                <Label>Parcel packaging</Label>
                <Select value={form.packaging || ''} onValueChange={(v) => set('packaging', v)}>
                  <SelectTrigger><SelectValue placeholder="Choose condition" /></SelectTrigger>
                  <SelectContent>{Object.entries(PACKAGING_CONDITIONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {action?.kind === 'add_note' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>From</Label>
                    <Select value={form.source || 'staff'} onValueChange={(v) => set('source', v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.entries(NOTE_SOURCES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Reason</Label>
                    <Select value={form.reason || ''} onValueChange={(v) => set('reason', v)}>
                      <SelectTrigger><SelectValue placeholder="Optional" /></SelectTrigger>
                      <SelectContent>{Object.entries(NOTE_REASONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={followUp} onCheckedChange={(c) => setFollowUp(c === true)} />Needs follow-up</label>
                {order?.reseller_id && <label className="flex items-center gap-2 text-sm"><Checkbox checked={toReseller} onCheckedChange={(c) => setToReseller(c === true)} />Show to the reseller (they get WhatsApp/SMS)</label>}
                {followUp && <div className="space-y-1"><Label>Follow up by (optional)</Label><Input type="datetime-local" value={form.followUpAt || ''} onChange={(e) => set('followUpAt', e.target.value)} /></div>}
              </>
            )}
            {action?.kind === 'receive_return' && <div className="space-y-2"><Label>Returning items · expected quantities</Label>{returnItems?.map(i => <div key={i.id} className="flex items-center justify-between gap-3"><span className="text-sm">{i.product_name} {[i.size, i.color].filter(Boolean).join(' · ')} · ordered {i.quantity}</span><Input aria-label={`Return quantity ${i.product_name}`} className="w-20 shrink-0" type="number" min={0} max={i.quantity} value={returnQuantities[i.id] || 0} onChange={e => setReturnQuantities(q => ({ ...q, [i.id]: Number(e.target.value) }))} /></div>)}</div>}
            {action?.kind !== 'return_status' && (
              <div className="space-y-1">
                <Label>{action?.kind === 'add_note' || action?.kind === 'manual_courier' ? 'Note' : 'Note (optional)'}</Label>
                <Textarea value={form.note || ''} onChange={(e) => set('note', e.target.value)} maxLength={1000} rows={3} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAction(null)}>Cancel</Button>
            <Button onClick={() => action && run.mutate(action)} disabled={run.isPending}>{run.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OrderLifecyclePanel;
