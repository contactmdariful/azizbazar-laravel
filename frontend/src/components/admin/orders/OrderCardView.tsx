import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { AlertTriangle, Check, CreditCard, Loader2, Send, Truck } from 'lucide-react';
import type { Order, OrderStatus } from '@/types/database';
import { allowedNextStatuses, operationalStage } from '@/lib/orderLifecycle';
import LifecycleBadges from '@/components/admin/lifecycle/LifecycleBadges';
import ShippingLabelButton from '@/components/admin/ShippingLabelButton';
import OrderActionsMenu from '@/components/admin/orders/OrderActionsMenu';
import OrderLockBadge from '@/components/admin/orders/OrderLockBadge';
import { courierRatingBadgeLabel } from '@/hooks/useAdminCourierRatings';
import { courierPhoneKey } from '@/lib/courierRating';
import type { OrderLockHolder } from '@/hooks/useOrderLock';
import {
  ORDER_STATUSES,
  STATUS_LABELS,
  statusColors,
  advancePaymentStatusColors,
  advancePaymentStatusLabels,
} from '@/pages/admin/Orders';
import { OrderMoneyBreakdown, type OrderMoney } from '@/components/admin/orders/OrderMoneyBreakdown';

type PagedOrder = Order & Record<string, any> & { item_summary?: string | null; item_quantity?: number; money?: OrderMoney };

interface CourierRatingRow {
  total_deliveries: number;
  successful_deliveries: number;
  failed_deliveries: number;
  rating: number;
}

interface OrderCardViewProps {
  orders: PagedOrder[];
  selectedOrderIds: Set<string>;
  onToggleSelection: (id: string) => void;
  onView: (order: PagedOrder) => void;
  onPrintInvoice: (order: PagedOrder) => void;
  onDelete: (id: string) => void;
  onStatusChange: (id: string, status: OrderStatus) => void;
  onShippingNeedsConfirm: (order: PagedOrder) => void;
  orderLocksMap: Map<string, OrderLockHolder>;
  ratingMap: Map<string, CourierRatingRow>;
  onRatingDetails: (phone: string) => void;
  resendingRetryLink: string | null;
  onResendRetryLink: (order: PagedOrder) => void;
  onConfirmPayment: (order: PagedOrder) => void;
  confirmPaymentPending: boolean;
  checkingCourierId: string | null;
  onCheckCourierStatus: (order: PagedOrder) => void;
}

/**
 * Mobile layout for the Orders list (< 768px), swapped in by `Orders.tsx` instead of the
 * horizontally-scrolled <Table>. Ported from Zabely's `OrderCardView.tsx` pattern — one Card
 * per order with the same top-row/customer-row/status-row structure — but wired to Aziz
 * Bazar's own data (order locks, white-label-courier badge, Meta purchase tracking stays
 * table-only as a deliberately minor omission on the card) and reusing the exact same
 * status/advance-payment label+color maps and OrderActionsMenu/LifecycleBadges/
 * ShippingLabelButton components as the desktop table, so the two views can never drift apart
 * on wording or color.
 */
export default function OrderCardView({
  orders,
  selectedOrderIds,
  onToggleSelection,
  onView,
  onPrintInvoice,
  onDelete,
  onStatusChange,
  onShippingNeedsConfirm,
  orderLocksMap,
  ratingMap,
  onRatingDetails,
  resendingRetryLink,
  onResendRetryLink,
  onConfirmPayment,
  confirmPaymentPending,
  checkingCourierId,
  onCheckCourierStatus,
}: OrderCardViewProps) {
  return (
    <div className="space-y-3">
      {orders.map((order) => {
        const isPendingAdvancePayment = order.advance_payment_status === 'pending';
        const isFailedAdvancePayment = order.advance_payment_status === 'failed';
        const needsPaymentAction = isPendingAdvancePayment || isFailedAdvancePayment;
        const lock = orderLocksMap.get(order.id);
        const fraud = ratingMap.get(courierPhoneKey(order.customer_phone));

        return (
          <Card
            key={order.id}
            className={cn(
              'overflow-hidden',
              selectedOrderIds.has(order.id) && 'ring-2 ring-primary',
              isPendingAdvancePayment && 'border-l-4 border-l-orange-500',
              isFailedAdvancePayment && 'border-l-4 border-l-red-500'
            )}
          >
            <CardContent className="p-4 space-y-3">
              {/* Top row: checkbox, order #, badges, date, total */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-3 min-w-0">
                  <Checkbox
                    className="mt-0.5 shrink-0"
                    checked={selectedOrderIds.has(order.id)}
                    onCheckedChange={() => onToggleSelection(order.id)}
                    aria-label={`Select order ${order.order_number}`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-sm">{order.order_number}</span>
                      {lock && <OrderLockBadge lock={lock} />}
                      {order.reseller_id && (
                        <Badge variant="secondary" className="text-[10px]" title="Placed by a reseller">
                          Reseller
                        </Badge>
                      )}
                      {order.reseller_id && order.courier_source === 'reseller' && (
                        <Badge variant="outline" className="text-[10px] border-amber-500 text-amber-700 dark:text-amber-400">
                          White-label
                        </Badge>
                      )}
                      {isPendingAdvancePayment && (
                        <Badge variant="destructive" className="text-[10px] animate-pulse gap-1">
                          <CreditCard className="h-3 w-3" />Payment Due
                        </Badge>
                      )}
                      {order.is_flagged && <AlertTriangle className="h-3.5 w-3.5 text-yellow-500 shrink-0" />}
                      {order.consignment_id && <Truck className="h-3.5 w-3.5 text-purple-500 shrink-0" />}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {format(new Date(order.created_at), 'dd MMM yyyy, hh:mm a')}
                    </p>
                  </div>
                </div>
                <span className="text-base font-bold text-primary whitespace-nowrap">৳{order.total}</span>
              </div>

              {/* Customer row */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{order.customer_name}</p>
                  <div className="text-sm text-muted-foreground flex items-center gap-1.5">
                    {order.customer_phone}
                    {fraud && fraud.total_deliveries > 0 && (
                      <TooltipProvider delayDuration={200}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] px-1 py-0 cursor-pointer',
                                fraud.rating >= 80 ? 'bg-green-100 text-green-800' : fraud.rating >= 50 ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800'
                              )}
                              onClick={() => onRatingDetails(order.customer_phone)}
                            >
                              {fraud.rating}%
                            </Badge>
                          </TooltipTrigger>
                          <TooltipContent>
                            <div className="text-xs space-y-1">
                              <p>মোট: {fraud.total_deliveries}টি</p>
                              <p>সফল: {fraud.successful_deliveries}টি</p>
                              <p>ব্যর্থ: {fraud.failed_deliveries}টি</p>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}
                  </div>
                  {order.item_summary && (
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                      {order.item_summary}{order.item_quantity ? ` · Qty ${order.item_quantity}` : ''}
                    </p>
                  )}
                </div>
                <Badge variant="outline" className="capitalize text-[10px] shrink-0">
                  {order.shipping_zone?.replace('_', ' ')}
                </Badge>
              </div>

              {order.advance_payment_status !== 'not_required' && (
                <Badge variant="outline" className={cn('text-xs', advancePaymentStatusColors[order.advance_payment_status as keyof typeof advancePaymentStatusColors])}>
                  Advance: {advancePaymentStatusLabels[order.advance_payment_status as keyof typeof advancePaymentStatusLabels]}
                </Badge>
              )}

              {order.money && (
                <div className="rounded-md bg-muted/40 px-2.5 py-2">
                  <OrderMoneyBreakdown money={order.money} />
                </div>
              )}

              {/* Status + actions row */}
              <div className="flex flex-col gap-2 pt-2 border-t">
                <div className="flex items-center gap-2">
                  <Select
                    value={order.status}
                    onValueChange={(status) => {
                      if (status === 'shipped' && !order.consignment_id) {
                        onShippingNeedsConfirm(order);
                        return;
                      }
                      onStatusChange(order.id, status as OrderStatus);
                    }}
                  >
                    <SelectTrigger className={`flex-1 min-h-8 h-auto text-xs ${statusColors[order.status]}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ORDER_STATUSES.filter((s) => s === order.status || allowedNextStatuses(order).includes(s)).map((status) => (
                        <SelectItem key={status} value={status} className="capitalize">
                          {status === order.status && status === 'shipped' ? operationalStage(order).label : STATUS_LABELS[status]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {order.courier_id && (order.consignment_id || order.tracking_code) && (
                    <Button
                      variant="ghost" size="icon" className="shrink-0"
                      aria-label={`Check courier status for ${order.order_number}`}
                      disabled={checkingCourierId !== null}
                      onClick={() => onCheckCourierStatus(order)}
                    >
                      {checkingCourierId === order.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
                <LifecycleBadges order={order} />
                {['confirmed', 'shipped'].includes(order.status) && <ShippingLabelButton order={order} compact />}

                <div className="flex items-center justify-end gap-1">
                  {isFailedAdvancePayment && (
                    <Button
                      variant="ghost" size="icon" className="h-8 w-8 text-orange-600"
                      onClick={() => onResendRetryLink(order)}
                      disabled={resendingRetryLink === order.id}
                    >
                      {resendingRetryLink === order.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </Button>
                  )}
                  {needsPaymentAction && (
                    <Button
                      variant="ghost" size="icon" className="h-8 w-8 text-green-600"
                      onClick={() => onConfirmPayment(order)}
                      disabled={confirmPaymentPending}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  )}
                  <OrderActionsMenu
                    orderNumber={order.order_number}
                    customerPhone={order.customer_phone}
                    onView={() => onView(order)}
                    onPrintInvoice={() => onPrintInvoice(order)}
                    onDelete={() => onDelete(order.id)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
