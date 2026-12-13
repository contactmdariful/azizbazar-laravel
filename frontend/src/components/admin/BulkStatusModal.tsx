import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useSendOrderNotification } from '@/hooks/useSmsNotification';
import { Loader2, AlertTriangle, CheckCircle, RefreshCw } from 'lucide-react';
import { Order, OrderStatus } from '@/types/database';

interface BulkStatusModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedOrders: Order[];
  onComplete: () => void;
}

const ORDER_STATUSES: OrderStatus[] = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned'];

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
  abandoned: 'Incomplete',
};

const statusColors: Record<OrderStatus, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  shipped: 'bg-purple-100 text-purple-800',
  delivered: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
  returned: 'bg-gray-100 text-gray-800',
  abandoned: 'bg-cyan-100 text-cyan-800',
};

const BulkStatusModal = ({
  open,
  onOpenChange,
  selectedOrders,
  onComplete,
}: BulkStatusModalProps) => {
  const [targetStatus, setTargetStatus] = useState<OrderStatus | ''>('');
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const sendNotification = useSendOrderNotification();

  const updateStatusMutation = useMutation({
    mutationFn: async ({ orderIds, status }: { orderIds: string[]; status: OrderStatus }) => {
      const results = await Promise.allSettled(
        orderIds.map(async (id) => {
          const { error } = await supabase
            .from('orders')
            .update({ status })
            .eq('id', id);
          if (error) throw error;
          return id;
        })
      );

      const successful = results.filter((r) => r.status === 'fulfilled').length;
      const failed = results.filter((r) => r.status === 'rejected').length;

      return { successful, failed, status };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });

      if (data.failed === 0) {
        toast({
          title: 'Status updated successfully',
          description: `${data.successful} order(s) marked as ${data.status}`,
        });
      } else {
        toast({
          title: 'Partial update',
          description: `${data.successful} succeeded, ${data.failed} failed`,
          variant: 'destructive',
        });
      }

      // Send SMS notifications for relevant status changes
      if (['pending', 'confirmed', 'shipped', 'delivered'].includes(data.status)) {
        selectedOrders.forEach((order) => {
          sendNotification.mutate({
            order_id: order.id,
            new_status: data.status,
          });
        });
      }

      onComplete();
      onOpenChange(false);
      setTargetStatus('');
    },
    onError: (error) => {
      toast({
        title: 'Error updating status',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const handleSubmit = () => {
    if (!targetStatus) return;

    const orderIds = selectedOrders.map((o) => o.id);
    updateStatusMutation.mutate({ orderIds, status: targetStatus });
  };

  const getStatusBreakdown = () => {
    const breakdown: Record<OrderStatus, number> = {
      pending: 0,
      confirmed: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
      returned: 0,
      abandoned: 0,
    };
    selectedOrders.forEach((order) => {
      breakdown[order.status]++;
    });
    return Object.entries(breakdown).filter(([, count]) => count > 0);
  };

  const statusBreakdown = getStatusBreakdown();
  const hasCancelledOrders = selectedOrders.some((o) => o.status === 'cancelled');
  const hasDeliveredOrders = selectedOrders.some((o) => o.status === 'delivered');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-5 w-5" />
            Bulk Status Update
          </DialogTitle>
          <DialogDescription>
            Change the status of {selectedOrders.length} selected order(s)
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Current status breakdown */}
          <div>
            <p className="text-sm font-medium mb-2">Current Status Breakdown:</p>
            <div className="flex flex-wrap gap-2">
              {statusBreakdown.map(([status, count]) => (
                <Badge
                  key={status}
                  className={statusColors[status as OrderStatus]}
                >
                  {STATUS_LABELS[status as OrderStatus] || status}: {count}
                </Badge>
              ))}
            </div>
          </div>

          {/* Warning for cancelled/delivered orders */}
          {(hasCancelledOrders || hasDeliveredOrders) && (
            <div className="flex items-start gap-2 p-3 bg-yellow-50 rounded-lg border border-yellow-200">
              <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5" />
              <div className="text-sm">
                <p className="font-medium text-yellow-800">Warning</p>
                <p className="text-yellow-700">
                  {hasCancelledOrders && 'Changing cancelled orders may affect stock levels. '}
                  {hasDeliveredOrders && 'Delivered orders will have payment status changed if reverted.'}
                </p>
              </div>
            </div>
          )}

          {/* Target status selector */}
          <div>
            <p className="text-sm font-medium mb-2">New Status:</p>
            <Select
              value={targetStatus}
              onValueChange={(val) => setTargetStatus(val as OrderStatus)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select target status" />
              </SelectTrigger>
              <SelectContent>
                {ORDER_STATUSES.map((status) => (
                  <SelectItem key={status} value={status} className="capitalize">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-2 h-2 rounded-full ${statusColors[status].split(' ')[0]}`}
                      />
                      {STATUS_LABELS[status]}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Preview of changes */}
          {targetStatus && (
            <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
              <CheckCircle className="h-5 w-5 text-primary" />
              <p className="text-sm">
                {selectedOrders.length} order(s) will be marked as{' '}
                <Badge className={statusColors[targetStatus]}>{targetStatus}</Badge>
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!targetStatus || updateStatusMutation.isPending}
          >
            {updateStatusMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Updating...
              </>
            ) : (
              'Update Status'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default BulkStatusModal;
