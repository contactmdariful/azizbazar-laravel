import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Truck, Loader2, SkipForward } from 'lucide-react';
import { Order } from '@/types/database';

interface ShippingConfirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Order | null;
  onConfirm: (orderId: string, courierId?: string, courierCode?: string, trackingCode?: string) => void | Promise<void>;
  onSkip: (orderId: string) => void;
  isLoading?: boolean;
}

const ShippingConfirmModal = ({
  open,
  onOpenChange,
  order,
  onConfirm,
  onSkip,
  isLoading = false,
}: ShippingConfirmModalProps) => {
  const [selectedCourier, setSelectedCourier] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const busy = isLoading || submitting;

  const { data: couriers } = useQuery({
    queryKey: ['active-couriers-shipping'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('couriers')
        .select('id, name, code, is_active')
        .eq('is_active', true)
        .order('name');
      if (error) throw error;
      return data;
    },
    enabled: open,
  });

  const handleClose = () => {
    if (!busy) {
      setSelectedCourier('');
      setTrackingCode('');
      onOpenChange(false);
    }
  };

  const handleConfirm = async () => {
    if (!order || busy) return;
    const courier = couriers?.find(c => c.id === selectedCourier);
    setSubmitting(true);
    try {
      await onConfirm(order.id, selectedCourier || undefined, courier?.code || undefined, trackingCode || undefined);
    } finally {
      setSubmitting(false);
    }
    setSelectedCourier('');
    setTrackingCode('');
  };
  const sendingCourierName = couriers?.find(c => c.id === selectedCourier)?.name;

  const handleSkip = () => {
    if (!order || busy) return;
    onSkip(order.id);
    setSelectedCourier('');
    setTrackingCode('');
  };

  if (!order) return null;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md" onInteractOutside={(e) => busy && e.preventDefault()} onEscapeKeyDown={(e) => busy && e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" />
            Ship Order - {order.order_number}
          </DialogTitle>
        </DialogHeader>

        {busy && (
          <div role="status" aria-live="polite" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-lg bg-background/95 p-6 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="font-semibold">
              {sendingCourierName ? `Sending to ${sendingCourierName}…` : 'Shipping order…'}
            </p>
            <p className="text-sm text-muted-foreground">Please wait — don't close or click again. This can take a few seconds.</p>
          </div>
        )}
        <div className="space-y-4 py-2">
          <div className="bg-muted/50 rounded-lg p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Customer</span>
              <span className="font-medium">{order.customer_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Phone</span>
              <span>{order.customer_phone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total</span>
              <span className="font-medium">৳{order.total}</span>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Courier Service</label>
            <Select value={selectedCourier} onValueChange={setSelectedCourier} disabled={busy}>
              <SelectTrigger>
                <SelectValue placeholder="Select courier (optional)" />
              </SelectTrigger>
              <SelectContent className="bg-background border shadow-lg z-50">
                {couriers?.map((courier) => (
                  <SelectItem key={courier.id} value={courier.id}>
                    {courier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Tracking Code</label>
            <Input
              placeholder="Enter tracking code (optional)"
              value={trackingCode}
              onChange={(e) => setTrackingCode(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="flex gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={handleSkip}
            disabled={busy}
            className="gap-1"
          >
            <SkipForward className="h-4 w-4" />
            Skip & Ship
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={busy}
            className="gap-1"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Truck className="h-4 w-4" />
            )}
            {busy ? 'Sending…' : 'Confirm & Ship'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ShippingConfirmModal;
