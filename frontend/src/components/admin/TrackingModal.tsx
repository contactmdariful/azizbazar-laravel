import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { 
  Package, 
  Truck, 
  MapPin, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  Phone,
  User
} from 'lucide-react';
import { format } from 'date-fns';
import { useTrackConsignment } from '@/hooks/useCourier';

interface TrackingEvent {
  status: string;
  timestamp: string;
  location?: string;
  note?: string;
}

interface TrackingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: {
    order_number: string;
    customer_name: string;
    customer_phone: string;
    consignment_id: string | null;
    tracking_code: string | null;
  };
  courierCode: string;
  courierName: string;
}

const statusIcons: Record<string, React.ReactNode> = {
  pending: <Clock className="h-4 w-4" />,
  picked: <Package className="h-4 w-4" />,
  in_transit: <Truck className="h-4 w-4" />,
  out_for_delivery: <MapPin className="h-4 w-4" />,
  delivered: <CheckCircle2 className="h-4 w-4" />,
  returned: <AlertCircle className="h-4 w-4" />,
  cancelled: <AlertCircle className="h-4 w-4" />,
};

const statusColors: Record<string, string> = {
  pending: 'bg-yellow-500',
  picked: 'bg-blue-500',
  in_transit: 'bg-purple-500',
  out_for_delivery: 'bg-orange-500',
  delivered: 'bg-green-500',
  returned: 'bg-red-500',
  cancelled: 'bg-gray-500',
};

const getStatusKey = (status: string): string => {
  const normalized = status.toLowerCase().replace(/[^a-z]/g, '_');
  if (normalized.includes('deliver')) return 'delivered';
  if (normalized.includes('transit') || normalized.includes('way')) return 'in_transit';
  if (normalized.includes('pick')) return 'picked';
  if (normalized.includes('out_for') || normalized.includes('dispatch')) return 'out_for_delivery';
  if (normalized.includes('return')) return 'returned';
  if (normalized.includes('cancel')) return 'cancelled';
  return 'pending';
};

const TrackingModal = ({
  open,
  onOpenChange,
  order,
  courierCode,
  courierName,
}: TrackingModalProps) => {
  const trackConsignment = useTrackConsignment();
  const [trackingData, setTrackingData] = useState<{
    status: string;
    events: TrackingEvent[];
  } | null>(null);

  useEffect(() => {
    if (open && order.consignment_id) {
      trackConsignment.mutate(
        {
          courier_code: courierCode,
          consignment_id: order.consignment_id,
          tracking_code: order.tracking_code || undefined,
        },
        {
          onSuccess: (data) => {
            // Parse the tracking details into timeline events
            const events = parseTrackingDetails(data.details, data.status);
            setTrackingData({
              status: data.status,
              events,
            });
          },
        }
      );
    }
  }, [open, order.consignment_id]);

  const parseTrackingDetails = (details: unknown, currentStatus: string): TrackingEvent[] => {
    // Handle different courier response formats
    if (Array.isArray(details)) {
      return details.map((event: Record<string, unknown>) => ({
        status: String(event.status || event.message || 'Update'),
        timestamp: String(event.timestamp || event.created_at || event.date || new Date().toISOString()),
        location: event.location as string | undefined,
        note: event.note as string | undefined || event.remarks as string | undefined,
      }));
    }

    // If details is an object with history/timeline
    if (details && typeof details === 'object') {
      const detailsObj = details as Record<string, unknown>;
      const history = detailsObj.history || detailsObj.timeline || detailsObj.tracking_history;
      if (Array.isArray(history)) {
        return history.map((event: Record<string, unknown>) => ({
          status: String(event.status || event.message || 'Update'),
          timestamp: String(event.timestamp || event.created_at || event.date || new Date().toISOString()),
          location: event.location as string | undefined,
          note: event.note as string | undefined || event.remarks as string | undefined,
        }));
      }
    }

    // Fallback: create a single event from current status
    return [
      {
        status: currentStatus,
        timestamp: new Date().toISOString(),
      },
    ];
  };

  const formatTimestamp = (timestamp: string) => {
    try {
      return format(new Date(timestamp), 'MMM dd, yyyy • hh:mm a');
    } catch {
      return timestamp;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" />
            Delivery Tracking
          </DialogTitle>
        </DialogHeader>

        {/* Order Info */}
        <div className="bg-muted/50 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Order</span>
            <span className="font-mono text-sm font-medium">{order.order_number}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Courier</span>
            <Badge variant="outline">{courierName}</Badge>
          </div>
          {order.tracking_code && (
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Tracking ID</span>
              <span className="font-mono text-xs">{order.tracking_code}</span>
            </div>
          )}
          <div className="flex items-center gap-4 pt-1 border-t">
            <div className="flex items-center gap-1.5 text-sm">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{order.customer_name}</span>
            </div>
            <div className="flex items-center gap-1.5 text-sm">
              <Phone className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{order.customer_phone}</span>
            </div>
          </div>
        </div>

        {/* Current Status */}
        {trackingData && (
          <div className="flex items-center justify-center py-2">
            <Badge
              className={`${statusColors[getStatusKey(trackingData.status)]} text-white px-4 py-1.5 text-sm`}
            >
              {trackingData.status}
            </Badge>
          </div>
        )}

        {/* Timeline */}
        <ScrollArea className="flex-1 pr-4">
          {trackConsignment.isPending ? (
            <div className="space-y-4 py-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="h-8 w-8 rounded-full shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : trackingData ? (
            <div className="relative py-2">
              {/* Timeline line */}
              <div className="absolute left-4 top-6 bottom-6 w-0.5 bg-border" />

              <div className="space-y-4">
                {trackingData.events.map((event, index) => {
                  const statusKey = getStatusKey(event.status);
                  const isLatest = index === 0;

                  return (
                    <div key={index} className="relative flex gap-4">
                      {/* Timeline dot */}
                      <div
                        className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          isLatest
                            ? statusColors[statusKey] + ' text-white'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {statusIcons[statusKey] || <Clock className="h-4 w-4" />}
                      </div>

                      {/* Event details */}
                      <div className="flex-1 pb-4">
                        <p
                          className={`font-medium ${
                            isLatest ? 'text-foreground' : 'text-muted-foreground'
                          }`}
                        >
                          {event.status}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {formatTimestamp(event.timestamp)}
                        </p>
                        {event.location && (
                          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {event.location}
                          </p>
                        )}
                        {event.note && (
                          <p className="text-sm text-muted-foreground mt-1 italic">
                            "{event.note}"
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : trackConsignment.isError ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <AlertCircle className="h-10 w-10 text-destructive mb-3" />
              <p className="font-medium">Failed to load tracking</p>
              <p className="text-sm text-muted-foreground mt-1">
                {trackConsignment.error?.message || 'Please try again later'}
              </p>
            </div>
          ) : null}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};

export default TrackingModal;
