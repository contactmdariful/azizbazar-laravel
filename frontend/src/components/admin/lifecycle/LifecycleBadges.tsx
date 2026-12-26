import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { FULFILLMENT_LABELS, PICKUP_LABELS, RETURN_LABELS, TONE_CLASSES, isTrackingStale, labelFor, courierStage, hasPickupEvidence } from '@/lib/orderLifecycle';
import { AlertTriangle, Clock } from 'lucide-react';

export type LifecycleOrder = {
  status: string;
  fulfillment_status?: string | null;
  pickup_status?: string | null;
  courier_status?: string | null;
  courier_status_raw?: string | null;
  return_status?: string | null;
  has_open_exception?: boolean | null;
  consignment_id?: string | null;
  courier_last_sync_at?: string | null;
  courier_status_at?: string | null;
  label_created_at?: string | null;
  updated_at?: string | null;
  pickup_source?: string | null;
  pickup_verified?: boolean;
};

export const StatusPill = ({ map, value, title, className }: { map: Parameters<typeof labelFor>[0]; value?: string | null; title?: string; className?: string }) => {
  const l = labelFor(map, value);
  return <Badge variant="outline" title={title} className={cn('text-[10px] px-1.5 py-0 font-medium whitespace-nowrap', TONE_CLASSES[l.tone], className)}>{l.label}</Badge>;
};

/** Compact pickup / courier / return state shown under the order status. */
/** `compact` leaves out pickup and courier state, for places that already write them out. */
const LifecycleBadges = ({ order, compact }: { order: LifecycleOrder; compact?: boolean }) => {
  const showFulfillment = ['confirmed', 'shipped'].includes(order.status) && order.pickup_status === 'none' && order.fulfillment_status && order.fulfillment_status !== 'none';
  const showPickup = order.pickup_status && order.pickup_status !== 'none' && !(order.status === 'delivered');
  const stale = isTrackingStale(order);
  const courier = courierStage(order);
  const unverified = order.pickup_status === 'picked_up' && !hasPickupEvidence(order);
  return (
    <div className="flex flex-wrap gap-1 mt-1 max-w-[220px]">
      {!compact && showFulfillment && <StatusPill map={FULFILLMENT_LABELS} value={order.fulfillment_status} />}
      {!compact && showPickup && (unverified ? <Badge variant="outline" className={cn('text-[10px]', TONE_CLASSES.warning)}>Pickup unverified</Badge> : <StatusPill map={PICKUP_LABELS} value={order.pickup_status} />)}
      {!compact && order.courier_status && order.status !== 'delivered' && (
        <Badge variant="outline" className={cn('text-[10px] max-w-[220px] whitespace-normal', TONE_CLASSES[courier.tone])} title={order.courier_status_raw || undefined}>{courier.label}</Badge>
      )}
      {order.return_status && order.return_status !== 'none' && <StatusPill map={RETURN_LABELS} value={order.return_status} />}
      {order.has_open_exception && (
        <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 gap-1', TONE_CLASSES.danger)}><AlertTriangle className="h-3 w-3" />Follow-up</Badge>
      )}
      {stale && (
        <Badge variant="outline" title="No courier update for over 48 hours" className={cn('text-[10px] px-1.5 py-0 gap-1', TONE_CLASSES.warning)}><Clock className="h-3 w-3" />Stale</Badge>
      )}
    </div>
  );
};

export default LifecycleBadges;
