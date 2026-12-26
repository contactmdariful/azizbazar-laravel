import { useAdminCourierRatings, courierRatingBadgeLabel } from '@/hooks/useAdminCourierRatings';
import { courierPhoneKey } from '@/lib/courierRating';
import type { TablesUpdate } from '@/integrations/supabase/types';
import MetaEventHistoryDialog from '@/components/admin/MetaEventHistoryDialog';
import CancelReasonDialog, { CancelReason } from '@/components/admin/orders/CancelReasonDialog';
import { customerOrderNote } from '@/lib/orderNotes';
import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase, FUNCTIONS_URL } from '@/integrations/supabase/client';
import { logActivity } from '@/lib/activityLogger';
import AdminLayout from '@/components/admin/AdminLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useSendOrderNotification } from '@/hooks/useSmsNotification';
import { ChevronDown, MoreHorizontal, Search, Eye, AlertTriangle, Loader2, Truck, X, RefreshCw, Plus, Download, CalendarIcon, CreditCard, Check, Send, Trash2, RotateCcw, Package, PhoneCall, Clock, Unlock, TrendingUp } from 'lucide-react';
import { format, startOfDay, endOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { Order, OrderStatus, AdvancePaymentStatus } from '@/types/database';
import OrderDetails from '@/components/admin/OrderDetails';
import OrderActionsMenu from '@/components/admin/orders/OrderActionsMenu';
import BulkShippingModal from '@/components/admin/BulkShippingModal';
import BulkStatusModal from '@/components/admin/BulkStatusModal';
import CreateOrderModal from '@/components/admin/CreateOrderModal';
import CustomerCourierRating from '@/components/admin/CustomerCourierRating';
import ShippingConfirmModal from '@/components/admin/ShippingConfirmModal';
import ShippingLabelButton from '@/components/admin/ShippingLabelButton';
import SourceBadge, { type SourceFields } from '@/components/admin/orders/SourceBadge';
import OrderQuickEdit from '@/components/admin/orders/OrderQuickEdit';
import { ConsignmentLine, CustomerCell, MoneyCell, ProductCell, PurchaseLine, SourceBadges, StatusCell } from '@/components/admin/orders/OrderRowCells';
import LifecycleSummaryCards from '@/components/admin/lifecycle/LifecycleSummaryCards';
import { allowedNextStatuses, BUCKETS, BucketKey, operationalStage } from '@/lib/orderLifecycle';
import { Link } from 'react-router-dom';
import OrdersWorkspaceNav, { WorkspaceView } from '@/components/admin/lifecycle/OrdersWorkspaceNav';
import { useOrdersRealtime } from '@/hooks/useOrdersRealtime';
import { useOrderLocks } from '@/hooks/useOrderLock';
import OrderLockBadge from '@/components/admin/orders/OrderLockBadge';
import OrderCardView from '@/components/admin/orders/OrderCardView';
import { type OrderMoney } from '@/components/admin/orders/OrderMoneyBreakdown';
import { useIsMobile } from '@/hooks/use-mobile';
import { useSyncAllCouriers } from '@/components/admin/lifecycle/SyncAllCouriersButton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import PickupBatches from '@/pages/admin/PickupBatches';
import Returns from '@/pages/admin/Returns';
import LogisticsReport from '@/pages/admin/LogisticsReport';

const PAGE_SIZE = 50;
type PagedOrder = Order & Record<string, any> & { item_summary?: string | null; item_quantity?: number; money?: OrderMoney };

export const ORDER_STATUSES: OrderStatus[] = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned', 'abandoned'];
const ADVANCE_PAYMENT_STATUSES: AdvancePaymentStatus[] = ['not_required', 'pending', 'paid', 'failed'];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
  abandoned: 'Incomplete',
};

// Matches Zabely's STATUS_BADGE_CLASSES exactly (Dec 2026 UI-parity pass), light + dark variants.
// Exported so OrderCardView (the mobile layout) renders identical status colors, not a second copy.
export const statusColors: Record<OrderStatus, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  confirmed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  shipped: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  cancelled: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  returned: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400',
  abandoned: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400',
};

export const advancePaymentStatusColors: Record<AdvancePaymentStatus, string> = {
  not_required: 'bg-gray-100 text-gray-600',
  pending: 'bg-orange-100 text-orange-800',
  paid: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
};

export const advancePaymentStatusLabels: Record<AdvancePaymentStatus, string> = {
  not_required: 'Not Required',
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
};

const Orders = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const live = useOrdersRealtime();
  const { data: orderLocks } = useOrderLocks();
  const orderLocksMap = useMemo(() => new Map((orderLocks ?? []).map((l) => [l.order_id, l])), [orderLocks]);
  const viewParam = searchParams.get('view');
  const view: WorkspaceView = viewParam === 'pickups' || viewParam === 'returns' || viewParam === 'reports' ? viewParam : 'orders';
  const setView = (v: WorkspaceView) => setSearchParams((p) => { if (v === 'orders') p.delete('view'); else p.set('view', v); return p; });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [advancePaymentFilter, setAdvancePaymentFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [autoPrintOrder, setAutoPrintOrder] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [bulkShippingOpen, setBulkShippingOpen] = useState(false);
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false);
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [confirmPaymentOrder, setConfirmPaymentOrder] = useState<Order | null>(null);
  const [deleteOrderId, setDeleteOrderId] = useState<string | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [resendingRetryLink, setResendingRetryLink] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('active');
  const [selectedDeletedOrderIds, setSelectedDeletedOrderIds] = useState<Set<string>>(new Set());
  const [bulkPermanentDeleteOpen, setBulkPermanentDeleteOpen] = useState(false);
  const [checkingCourierId, setCheckingCourierId] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const [lastReloaded, setLastReloaded] = useState<Date | null>(null);
  const [refreshingPhone, setRefreshingPhone] = useState<string | null>(null);
  const [resettingLimitPhone, setResettingLimitPhone] = useState<string | null>(null);
  const [ratingDetailPhone, setRatingDetailPhone] = useState<string | null>(null);
  const [confirmingAbandonedId, setConfirmingAbandonedId] = useState<string | null>(null);
  const [shippingConfirmOrder, setShippingConfirmOrder] = useState<Order | null>(null);
  // Every general-dropdown cancellation records why (see CancelReasonDialog). Zabely parity.
  const [cancelReasonOrderId, setCancelReasonOrderId] = useState<string | null>(null);
  const [bucket, setBucket] = useState<BucketKey>('all');
  // Customer name opens the quick edit popup (Zabely); its Details button opens the full order.
  const [quickEditOrder, setQuickEditOrder] = useState<Order | null>(null);
  const [courierFilter, setCourierFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('all');
  const [resellerFilter, setResellerFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebouncedSearch(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  useEffect(() => { setPage(0); setSelectedOrderIds(new Set()); }, [bucket, debouncedSearch, statusFilter, advancePaymentFilter, courierFilter, zoneFilter, resellerFilter, startDate, endDate]);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const sendNotification = useSendOrderNotification();

  // Reset order limit for a customer (cleanup abandoned data)
  const resetOrderLimit = async (phone: string) => {
    setResettingLimitPhone(phone);
    try {
      const { error } = await supabase.functions.invoke('abandoned-checkout', {
        body: { action: 'cleanup', phone },
      });
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: 'লিমিট রিসেট হয়েছে', description: `${phone} এখন নতুন অর্ডার করতে পারবে` });
    } catch (err: any) {
      toast({ title: 'রিসেট ব্যর্থ', description: err.message, variant: 'destructive' });
    } finally {
      setResettingLimitPhone(null);
    }
  };

  // Confirm abandoned order with order_items creation and stock reduction
  const confirmAbandonedOrder = async (order: Order) => {
    setConfirmingAbandonedId(order.id);
    try {
      // Parse cart_data from notes
      let cartItems: any[] = [];
      try {
        const notesData = JSON.parse(order.notes || '{}');
        cartItems = notesData.cart_data || [];
      } catch {}

      if (cartItems.length === 0) {
        // No cart data, just confirm status
        await supabase.from('orders').update({ status: 'confirmed' as OrderStatus }).eq('id', order.id);
      } else {
        const rows = cartItems.map((item) => {
          const quantity = Number(item.quantity) || 1;
          const price = Number(item.price) || 0;
          return {
            order_id: order.id,
            product_id: item.productId || item.product_id,
            product_name: item.productName || item.product_name || 'Unknown',
            product_price: price, quantity, size: item.size || null,
            color: item.color || item.colorName || null, total: price * quantity,
          };
        });
        // One batch insert, then stock updates + status change in parallel
        const { error: insErr } = await supabase.from('order_items').insert(rows);
        if (insErr) throw insErr;
        await Promise.all([
          ...rows.filter((r) => r.color).map(async (r) => {
            const { data: variant } = await supabase.from('product_variants')
              .select('id, stock, color:colors(name)').eq('product_id', r.product_id).limit(100);
            const matched = (variant || []).find((v: any) => v.color?.name === r.color);
            if (matched) {
              await supabase.from('product_variants')
                .update({ stock: Math.max(0, matched.stock - r.quantity) }).eq('id', matched.id);
            }
          }),
          supabase.from('orders').update({ status: 'confirmed' as OrderStatus }).eq('id', order.id),
        ]);
      }

      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: 'অর্ডার কনফার্ম হয়েছে', description: `${order.order_number} - ${cartItems.length}টি আইটেম যোগ ও স্টক কমানো হয়েছে` });

      // Send SMS notification
      sendNotification.mutate({ order_id: order.id, new_status: 'confirmed' });
    } catch (err: any) {
      toast({ title: 'কনফার্ম ব্যর্থ', description: err.message, variant: 'destructive' });
    } finally {
      setConfirmingAbandonedId(null);
    }
  };

  const refreshRating = async (phone: string) => {
    setRefreshingPhone(phone);
    try {
      const { data, error } = await supabase.functions.invoke('check-courier-history', {
        body: { phone, skipCache: true },
      });
      if (error) throw error;
      if (data?.success) queryClient.setQueriesData({ queryKey: ['admin-courier-rating', courierPhoneKey(phone)] }, data);
      queryClient.invalidateQueries({ queryKey: ['fraud-cache-ratings'] });
      toast(data?.providerStatus ? { title: `${data.providerLabel ?? 'Courier'} rating not refreshed`, description: data.providerMessage, variant: 'destructive' } : { title: 'রেটিং আপডেট হয়েছে', description: `${phone} - ${data?.rating ?? 'N/A'}%` });
    } catch (err) {
      toast({ title: 'রেটিং আপডেট ব্যর্থ', variant: 'destructive' });
    } finally {
      setRefreshingPhone(null);
    }
  };

  const resendRetryLinkMutation = useMutation({
    mutationFn: async (order: Order) => {
      const baseUrl = window.location.origin;
      const retryUrl = `${baseUrl}/checkout`;
      
      const { data, error } = await supabase.functions.invoke('uddoktapay', {
        body: {
          action: 'mark_failed',
          order_id: order.id,
          retry_url: retryUrl,
        },
      });
      
      if (error) throw error;
      return { order, data };
    },
    onSuccess: (result) => {
      toast({
        title: 'Retry Link Sent',
        description: `Payment retry SMS sent to ${result.order.customer_phone}`,
      });
    },
    onError: (error) => {
      toast({
        title: 'Failed to send',
        description: error.message,
        variant: 'destructive',
      });
    },
    onSettled: () => {
      setResendingRetryLink(null);
    },
  });

  // Auto-apply filters from URL query parameters
  useEffect(() => {
    const advancePayment = searchParams.get('advance_payment');
    const status = searchParams.get('status');
    const bucketParam = searchParams.get('bucket');
    if (bucketParam && BUCKETS.some((b) => b.key === bucketParam)) setBucket(bucketParam as BucketKey);

    if (advancePayment && ADVANCE_PAYMENT_STATUSES.includes(advancePayment as AdvancePaymentStatus)) {
      setAdvancePaymentFilter(advancePayment);
    }
    if (status && ORDER_STATUSES.includes(status as OrderStatus)) {
      setStatusFilter(status);
    }

    // Clear query params after applying
    if (advancePayment || status || bucketParam) {
      setSearchParams((p) => { p.delete('advance_payment'); p.delete('status'); p.delete('bucket'); return p; }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.get('bucket'), searchParams.get('status'), searchParams.get('advance_payment')]);

  // Deep links from the sidebar's Orders shortcuts: ?tab=abandoned|trash switches the tab,
  // ?stage=new jumps to the "awaiting confirmation" bucket, ?create=1 opens Create Order.
  useEffect(() => {
    const tab = searchParams.get('tab');
    const stage = searchParams.get('stage');
    const create = searchParams.get('create');
    if (tab === 'abandoned' || tab === 'trash') setActiveTab(tab);
    if (stage === 'new') { setActiveTab('active'); setBucket('pending_confirmation'); }
    if (stage === 'follow_up') { setActiveTab('active'); setBucket('follow_up'); }
    if (create === '1') setCreateOrderOpen(true);
    // ?q= comes from the header search box (number, name or phone).
    const q = searchParams.get('q');
    if (q) { setActiveTab('active'); setBucket(null); setSearch(q); }
    if (tab || stage || create || q) {
      setSearchParams((p) => { p.delete('tab'); p.delete('stage'); p.delete('create'); p.delete('q'); return p; }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.get('tab'), searchParams.get('stage'), searchParams.get('create'), searchParams.get('q')]);

  // Opened from the notification bell (also while already on this page): show that order's details.
  const orderParam = searchParams.get('order');
  useEffect(() => {
    if (!orderParam || !/^[0-9a-f-]{36}$/i.test(orderParam)) return;
    let cancelled = false;
    supabase.from('orders').select('*').eq('id', orderParam).maybeSingle().then(({ data }) => {
      if (cancelled) return;
      if (data) setSelectedOrder(data as unknown as Order);
      setSearchParams((p) => { p.delete('order'); return p; }, { replace: true });
    });
    return () => { cancelled = true; };
  }, [orderParam, setSearchParams]);

  // Incomplete checkouts are a small separate queue; active orders load page by page from the server.
  const { data: orders } = useQuery({
    queryKey: ['admin-orders', 'abandoned'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('is_deleted', false)
        .eq('status', 'abandoned')
        .order('created_at', { ascending: false })
        .limit(500);

      if (error) throw error;
      return data as Order[];
    },
    refetchInterval: 30000,
  });

  const pageArgs = {
    _bucket: bucket,
    _search: debouncedSearch || null,
    _status: statusFilter === 'all' ? null : statusFilter,
    _courier_id: courierFilter === 'all' ? null : courierFilter,
    _zone: zoneFilter === 'all' ? null : zoneFilter,
    _advance: advancePaymentFilter === 'all' ? null : advancePaymentFilter,
    _reseller_id: resellerFilter === 'all' || resellerFilter === 'reseller_only' ? null : resellerFilter,
    _reseller_only: resellerFilter === 'reseller_only' ? true : null,
    _from: startDate ? startOfDay(startDate).toISOString() : null,
    _to: endDate ? endOfDay(endDate).toISOString() : null,
  };
  const { data: pageData, isLoading, error: pageError } = useQuery({
    queryKey: ['admin-orders', 'page', pageArgs, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_orders_page', { ...pageArgs, _limit: PAGE_SIZE, _offset: page * PAGE_SIZE } as never);
      if (error) throw error;
      const res = (data || {}) as { total?: number; rows?: PagedOrder[] };
      return { total: Number(res.total || 0), rows: res.rows || [] };
    },
    placeholderData: (prev) => prev,
    refetchInterval: 30000,
  });
  const totalOrders = pageData?.total || 0;
  const pageCount = Math.max(1, Math.ceil(totalOrders / PAGE_SIZE));
  const { data: resellerOptions } = useQuery({
    queryKey: ['resellers-for-order-filter'],
    queryFn: async () => (await (supabase as any).from('resellers').select('id, business_name').eq('status', 'approved').order('business_name')).data || [],
  });
  const { data: courierOptions } = useQuery({
    queryKey: ['active-couriers'],
    queryFn: async () => (await supabase.from('couriers').select('id, name, code, is_active').eq('is_active', true)).data || [],
  });

  const reloadOrders = async () => {
    setReloading(true);
    try {
      await Promise.all(['admin-orders', 'admin-orders-deleted', 'admin-order-stats', 'order-tracking-status', 'webhook-logs'].map(key => queryClient.refetchQueries({ queryKey: [key], type: 'active' }, { throwOnError: true })));
      setLastReloaded(new Date());
      toast({ title: 'Orders reloaded' });
    } catch (error) {
      toast({ title: 'Reload failed', description: error instanceof Error ? error.message : 'Please try again', variant: 'destructive' });
    } finally { setReloading(false); }
  };

  const checkCourierStatus = async (order: Order) => {
    setCheckingCourierId(order.id);
    try {
      const { data, error } = await supabase.functions.invoke('courier/sync-status', { body: { order_id: order.id } });
      if (error || !data?.success) {
        let message = data?.error as string | undefined;
        const context = (error as { context?: Response } | null)?.context;
        if (!message && context && typeof context.json === 'function') {
          try { message = (await context.json())?.error; } catch { /* keep generic message */ }
        }
        throw new Error(message || error?.message || 'Courier status check failed');
      }
      await Promise.all(['admin-orders', 'admin-order-stats', 'webhook-logs'].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      toast({ title: data.updated ? 'Courier status updated' : 'Courier status checked', description: `${order.order_number}: ${data.status}${!data.mapped_status ? ' (unrecognized status; order unchanged)' : ''}` });
    } catch (error) {
      queryClient.invalidateQueries({ queryKey: ['admin-orders', 'courier-check', order.id] });
      toast({ title: 'Courier check failed', description: error instanceof Error ? error.message : 'Please try again', variant: 'destructive' });
    } finally { setCheckingCourierId(null); }
  };

  const courierSync = useSyncAllCouriers();
  const [syncingAll, setSyncingAll] = useState(false);
  const syncAllShipped = async () => {
    setSyncingAll(true);
    try {
      const { data: shipped, error } = await supabase.from('orders').select('id').eq('status', 'shipped').eq('is_deleted', false).not('courier_id', 'is', null).limit(500);
      if (error) throw error;
      let updated = 0, failed = 0;
      for (let i = 0; i < (shipped || []).length; i += 5) {
        const results = await Promise.all(shipped!.slice(i, i + 5).map(o => supabase.functions.invoke('courier/sync-status', { body: { order_id: o.id } }).catch(() => ({ data: null, error: true }))));
        results.forEach(r => { if (r.error || !r.data?.success) failed++; else if (r.data.updated) updated++; });
      }
      await Promise.all(['admin-orders', 'admin-order-stats', 'webhook-logs'].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      toast({ title: 'Courier sync finished', description: `${shipped?.length || 0} checked, ${updated} updated${failed ? `, ${failed} failed` : ''}` });
    } catch (error) {
      toast({ title: 'Courier sync failed', description: error instanceof Error ? error.message : 'Please try again', variant: 'destructive' });
    } finally { setSyncingAll(false); }
  };

  // Fetch courier ratings for all unique customer phones
  const visibleOrders: Order[] = [...(pageData?.rows || []), ...(orders || [])];
  const uniquePhones = [...new Set(visibleOrders.map(o => courierPhoneKey(o.customer_phone)))];
  const liveRatings = useAdminCourierRatings(uniquePhones, { cacheOnly: true });
  const ratingMap = new Map(uniquePhones.map((phone, index) => {
    const data = liveRatings[index].data;
    return [phone, data ? { rating: data.rating, total_deliveries: data.totalDeliveries,
      successful_deliveries: data.successfulDeliveries, failed_deliveries: data.failedDeliveries,
      is_fallback: data.isFallback } : undefined] as const;
  }));

  const orderIds = visibleOrders.slice(0, 500).map(o => o.id);
  const { data: trackingRows, refetch: refetchTracking } = useQuery({
    queryKey: ['order-tracking-status', orderIds.length, orderIds[0]],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('order_tracking')
        .select('order_id, purchase_sent_at, purchase_response, fbc, fbp')
        .in('order_id', orderIds);
      if (error) throw error;
      return data || [];
    },
    enabled: orderIds.length > 0,
    refetchInterval: 30000,
  });
  const trackingMap = new Map<string, any>((trackingRows || []).map((t: any) => [t.order_id, t]));
  const [metaHistory, setMetaHistory] = useState<{ id: string; number: string } | null>(null);
  const sendPurchase = async (orderId: string, chatConsent?: { matching: boolean }) => {
    const { data, error } = await supabase.functions.invoke('order-status-notification', { body: { order_id: orderId, new_status: 'confirmed', purchase_only: true, ...(chatConsent ? { chat_consent: chatConsent } : {}) } });
    const ok = !error && data?.success && !data?.tracking?.purchase_response?.error;
    toast({ title: ok ? 'Purchase event sent to Meta' : 'Purchase event failed', description: ok ? undefined : (data?.tracking?.purchase_response?.error?.message || data?.tracking?.purchase_response?.skipped || error?.message || 'Check Meta settings'), variant: ok ? undefined : 'destructive' });
    refetchTracking();
  };
  const openMetaHistory = (e: React.MouseEvent, id: string, number: string) => {
    e.stopPropagation();
    setMetaHistory({ id, number });
  };

  const { data: deletedOrders = [], isLoading: isLoadingDeleted } = useQuery({
    queryKey: ['admin-orders-deleted'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('is_deleted', true)
        .order('deleted_at', { ascending: false });

      if (error) throw error;
      return data as Order[];
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status, reason }: { id: string; status: OrderStatus; reason?: string }) => {
      const patch: Record<string, unknown> = { status };
      if (status === 'cancelled' && reason) patch.cancel_reason = reason;
      const { error } = await supabase
        .from('orders')
        .update(patch as TablesUpdate<'orders'>)
        .eq('id', id);
      if (error) throw error;
      return { id, status };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: 'Order status updated' });
      logActivity({ action: 'status_change', entityType: 'order', entityId: data.id, details: { status: data.status } });
      
      // Send SMS notification for status change
      if (['pending', 'confirmed', 'shipped', 'delivered'].includes(data.status)) {
        sendNotification.mutate({
          order_id: data.id,
          new_status: data.status,
        });
      }
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const confirmAdvancePaymentMutation = useMutation({
    mutationFn: async (order: Order) => {
      const transactionId = `MANUAL-${Date.now()}`;
      
      const updates: Record<string, unknown> = {
        advance_payment_status: 'paid',
        payment_transaction_id: transactionId,
      };
      
      // Auto-confirm if pending
      if (order.status === 'pending') {
        updates.status = 'confirmed';
      }
      
      const { error } = await supabase
        .from('orders')
        .update(updates as TablesUpdate<'orders'>)
        .eq('id', order.id);
      
      if (error) throw error;
      return { order, newStatus: updates.status as OrderStatus | undefined };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ 
        title: 'Payment Confirmed', 
        description: `Advance payment for ${data.order.order_number} marked as paid` 
      });
      
      // Send confirmation SMS if status was updated
      if (data.newStatus === 'confirmed') {
        sendNotification.mutate({
          order_id: data.order.id,
          new_status: 'confirmed',
        });
      }
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const deleteOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase
        .from('orders')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('id', orderId);
      if (error) throw error;
    },
    onSuccess: (_, orderId) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: 'অর্ডার ডিলিট করা হয়েছে' });
      setDeleteOrderId(null);
      logActivity({ action: 'delete', entityType: 'order', entityId: orderId });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async (orderIds: string[]) => {
      const { error } = await supabase
        .from('orders')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .in('id', orderIds);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: `${selectedOrderIds.size}টি অর্ডার ডিলিট করা হয়েছে` });
      setBulkDeleteOpen(false);
      clearSelection();
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const restoreOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase
        .from('orders')
        .update({ is_deleted: false, deleted_at: null })
        .eq('id', orderId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: 'অর্ডার রিস্টোর করা হয়েছে' });
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const [permanentDeleteOrderId, setPermanentDeleteOrderId] = useState<string | null>(null);

  const permanentDeleteOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      // Clear abandoned_checkouts FK reference
      await supabase
        .from('abandoned_checkouts')
        .update({ converted_order_id: null })
        .eq('converted_order_id', orderId);

      // Delete related sms_logs
      const { error: smsError } = await supabase
        .from('sms_logs')
        .delete()
        .eq('order_id', orderId);
      if (smsError) throw smsError;

      // Delete related webhook_logs
      const { error: webhookError } = await supabase
        .from('webhook_logs')
        .delete()
        .eq('order_id', orderId);
      if (webhookError) throw webhookError;

      // Delete related payments
      const { error: paymentsError } = await supabase
        .from('payments')
        .delete()
        .eq('order_id', orderId);
      if (paymentsError) throw paymentsError;

      // Delete order items
      const { error: itemsError } = await supabase
        .from('order_items')
        .delete()
        .eq('order_id', orderId);
      if (itemsError) throw itemsError;

      // Then delete the order
      const { error } = await supabase
        .from('orders')
        .delete()
        .eq('id', orderId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: 'অর্ডার স্থায়ীভাবে মুছে ফেলা হয়েছে' });
      setPermanentDeleteOrderId(null);
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const bulkPermanentDeleteOrderMutation = useMutation({
    mutationFn: async (orderIds: string[]) => {
      for (const orderId of orderIds) {
        // Clear abandoned_checkouts FK reference
        await supabase
          .from('abandoned_checkouts')
          .update({ converted_order_id: null })
          .eq('converted_order_id', orderId);

        // Delete related sms_logs
        const { error: smsError } = await supabase
          .from('sms_logs')
          .delete()
          .eq('order_id', orderId);
        if (smsError) throw smsError;

        // Delete related webhook_logs
        const { error: webhookError } = await supabase
          .from('webhook_logs')
          .delete()
          .eq('order_id', orderId);
        if (webhookError) throw webhookError;

        // Delete related payments
        const { error: paymentsError } = await supabase
          .from('payments')
          .delete()
          .eq('order_id', orderId);
        if (paymentsError) throw paymentsError;

        // Delete order items
        const { error: itemsError } = await supabase
          .from('order_items')
          .delete()
          .eq('order_id', orderId);
        if (itemsError) throw itemsError;

        // Then delete the order
        const { error } = await supabase
          .from('orders')
          .delete()
          .eq('id', orderId);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders-deleted'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: `${selectedDeletedOrderIds.size}টি অর্ডার স্থায়ীভাবে মুছে ফেলা হয়েছে` });
      setBulkPermanentDeleteOpen(false);
      setSelectedDeletedOrderIds(new Set());
    },
    onError: (error) => {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    },
  });

  const toggleDeletedOrderSelection = (orderId: string) => {
    const newSelected = new Set(selectedDeletedOrderIds);
    if (newSelected.has(orderId)) {
      newSelected.delete(orderId);
    } else {
      newSelected.add(orderId);
    }
    setSelectedDeletedOrderIds(newSelected);
  };

  const toggleSelectAllDeletedOrders = () => {
    if (selectedDeletedOrderIds.size === deletedOrders.length) {
      setSelectedDeletedOrderIds(new Set());
    } else {
      setSelectedDeletedOrderIds(new Set(deletedOrders.map(o => o.id)));
    }
  };

  const filteredOrders: PagedOrder[] | undefined = pageData?.rows;

  const abandonedOrders = orders?.filter((order) => order.status === 'abandoned') || [];

  const clearDateFilter = () => {
    setStartDate(undefined);
    setEndDate(undefined);
  };

  const hasDateFilter = startDate || endDate;

  const toggleOrderSelection = (orderId: string) => {
    const newSelected = new Set(selectedOrderIds);
    if (newSelected.has(orderId)) {
      newSelected.delete(orderId);
    } else {
      newSelected.add(orderId);
    }
    setSelectedOrderIds(newSelected);
  };

  const toggleSelectAll = () => {
    if (!filteredOrders) return;
    
    if (selectedOrderIds.size === filteredOrders.length) {
      setSelectedOrderIds(new Set());
    } else {
      setSelectedOrderIds(new Set(filteredOrders.map((o) => o.id)));
    }
  };

  const clearSelection = () => {
    setSelectedOrderIds(new Set());
  };

  const selectedOrders = filteredOrders?.filter((o) => selectedOrderIds.has(o.id)) || [];
  const isAllSelected = filteredOrders && filteredOrders.length > 0 && selectedOrderIds.size === filteredOrders.length;
  const isSomeSelected = selectedOrderIds.size > 0;

  const exportToCSV = (ordersToExport: Order[]) => {
    if (!ordersToExport.length) {
      toast({ title: 'No orders to export', variant: 'destructive' });
      return;
    }

    const headers = [
      'Order Number',
      'Date',
      'Customer Name',
      'Customer Phone',
      'Customer Address',
      'Shipping Zone',
      'Status',
      'Payment Status',
      'Subtotal',
      'Shipping Cost',
      'Total',
      'Consignment ID',
      'Tracking Code',
      'Notes',
      'Admin Notes',
      'Risk Score',
      'Flagged',
    ];

    const rows = ordersToExport.map((order) => [
      order.order_number,
      format(new Date(order.created_at), 'yyyy-MM-dd HH:mm:ss'),
      order.customer_name,
      order.customer_phone,
      `"${order.customer_address.replace(/"/g, '""')}"`,
      order.shipping_zone.replace('_', ' '),
      order.status,
      order.payment_status,
      order.subtotal,
      order.shipping_cost,
      order.total,
      order.consignment_id || '',
      order.tracking_code || '',
      customerOrderNote(order.notes) ? `"${customerOrderNote(order.notes)?.replace(/"/g, '""')}"` : '',
      order.admin_notes ? `"${order.admin_notes.replace(/"/g, '""')}"` : '',
      order.risk_score,
      order.is_flagged ? 'Yes' : 'No',
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `orders_export_${format(new Date(), 'yyyy-MM-dd_HH-mm')}.csv`
    );
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: 'Export successful',
      description: `Exported ${ordersToExport.length} orders to CSV`,
    });
  };

  const [exporting, setExporting] = useState(false);
  const exportAllMatching = async () => {
    setExporting(true);
    try {
      const all: Order[] = [];
      for (let offset = 0; offset < Math.min(totalOrders, 10000); offset += 200) {
        const { data, error } = await supabase.rpc('admin_orders_page', { ...pageArgs, _limit: 200, _offset: offset } as never);
        if (error) throw error;
        all.push(...(((data as { rows?: Order[] })?.rows) || []));
      }
      exportToCSV(all);
    } catch (e) {
      toast({ title: 'Export failed', description: e instanceof Error ? e.message : 'Please try again', variant: 'destructive' });
    } finally { setExporting(false); }
  };

  return (
    <AdminLayout>
      <div className="space-y-3">
        <OrdersWorkspaceNav view={view} onChange={setView} connected={live.connected} lastUpdate={live.lastUpdate ?? lastReloaded} connectionReason={live.connectionReason}
          leading={<h2 className="text-2xl font-bold tracking-tight">Orders <span className="text-base font-medium text-muted-foreground">{totalOrders}</span></h2>}
          actions={
            <div className="flex items-center gap-2">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9">
                    <RefreshCw className={cn('mr-2 h-4 w-4', (reloading || syncingAll || courierSync.busy) && 'animate-spin')} />Sync<ChevronDown className="ml-1 h-3.5 w-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={courierSync.run} disabled={courierSync.busy}><RefreshCw className="mr-2 h-4 w-4" />Sync all now</DropdownMenuItem>
                  <DropdownMenuItem onSelect={syncAllShipped} disabled={syncingAll}><Truck className="mr-2 h-4 w-4" />Sync courier status</DropdownMenuItem>
                  <DropdownMenuItem onSelect={reloadOrders} disabled={reloading}><RotateCcw className="mr-2 h-4 w-4" />Reload</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="h-9 w-9 p-0" aria-label="More order actions"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={exportAllMatching} disabled={!totalOrders || exporting}><Download className="mr-2 h-4 w-4" />Export CSV</DropdownMenuItem>
                  <DropdownMenuItem asChild><a href="/admin/settings?tab=webhook-logs"><Truck className="mr-2 h-4 w-4" />Webhook logs</a></DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button size="sm" className="h-9" onClick={() => setCreateOrderOpen(true)}><Plus className="mr-2 h-4 w-4" />Create Order</Button>
            </div>
          }
        />
        {view === 'pickups' && <PickupBatches embedded />}
        {view === 'returns' && <Returns embedded />}
        {view === 'reports' && <LogisticsReport embedded />}
        {view === 'orders' && (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <LifecycleSummaryCards
            active={activeTab === 'active' ? bucket : null}
            onSelect={(b) => { if (b === 'inspection_pending') { setView('returns'); return; } setActiveTab('active'); setBucket(b); }}
            extra={[
              { key: 'abandoned', label: 'Incomplete', count: abandonedOrders.length, active: activeTab === 'abandoned', onSelect: () => setActiveTab('abandoned') },
              { key: 'trash', label: 'Trash', count: deletedOrders.length, active: activeTab === 'trash', onSelect: () => setActiveTab('trash') },
            ]}
          />

          <TabsContent value="active" className="mt-3 space-y-3">

        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search number, name, phone or tracking..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-[130px]">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {ORDER_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={courierFilter} onValueChange={setCourierFilter}>
            <SelectTrigger className="h-9 w-[130px]" aria-label="Courier filter"><SelectValue placeholder="Courier" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Couriers</SelectItem>
              {courierOptions?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={zoneFilter} onValueChange={setZoneFilter}>
            <SelectTrigger className="h-9 w-[130px]" aria-label="Zone filter"><SelectValue placeholder="Zone" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Zones</SelectItem>
              <SelectItem value="inside_dhaka">Inside Dhaka</SelectItem>
              <SelectItem value="outside_dhaka">Outside Dhaka</SelectItem>
            </SelectContent>
          </Select>
          <Select value={resellerFilter} onValueChange={setResellerFilter}>
            <SelectTrigger className="h-9 w-[160px]" aria-label="Reseller filter"><SelectValue placeholder="Reseller" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Orders</SelectItem>
              <SelectItem value="reseller_only">Reseller Orders (any)</SelectItem>
              {resellerOptions?.map((r: any) => <SelectItem key={r.id} value={r.id}>{r.business_name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={advancePaymentFilter} onValueChange={setAdvancePaymentFilter}>
            <SelectTrigger className="h-9 w-[130px]">
              <SelectValue placeholder="Advance Payment" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any payment</SelectItem>
              {ADVANCE_PAYMENT_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {advancePaymentStatusLabels[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className={cn('h-9 justify-start font-normal', !hasDateFilter && 'text-muted-foreground')}>
                <CalendarIcon className="mr-2 h-4 w-4" />
                {hasDateFilter ? `${startDate ? format(startDate, 'dd MMM') : '…'} – ${endDate ? format(endDate, 'dd MMM') : '…'}` : 'Any date'}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-60 space-y-2" align="start">
              <label className="block text-xs text-muted-foreground">From
                <Input type="date" value={startDate ? format(startDate, 'yyyy-MM-dd') : ''} onChange={(e) => setStartDate(e.target.value ? new Date(`${e.target.value}T00:00:00`) : undefined)} />
              </label>
              <label className="block text-xs text-muted-foreground">To
                <Input type="date" value={endDate ? format(endDate, 'yyyy-MM-dd') : ''} onChange={(e) => setEndDate(e.target.value ? new Date(`${e.target.value}T00:00:00`) : undefined)} />
              </label>
              {hasDateFilter && <Button variant="ghost" size="sm" onClick={clearDateFilter}><X className="mr-1 h-4 w-4" />Clear dates</Button>}
            </PopoverContent>
          </Popover>
        </div>

        {isSomeSelected && (
          <div className="flex items-center justify-between bg-primary/5 border border-primary/20 rounded-lg px-4 py-3 animate-fade-in">
            <div className="flex items-center gap-3">
              <Badge variant="secondary" className="text-sm">
                {selectedOrderIds.size} selected
              </Badge>
              <Button variant="ghost" size="sm" onClick={clearSelection}>
                <X className="h-4 w-4 mr-1" />
                Clear
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBulkStatusOpen(true)}
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                Change Status
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/admin/orders?view=pickups&orders=${[...selectedOrderIds].join(',')}`}><Package className="h-4 w-4 mr-2" />Pickup batch</Link>
              </Button>
              <Button
                size="sm"
                onClick={() => setBulkShippingOpen(true)}
              >
                <Truck className="h-4 w-4 mr-2" />
                Bulk Ship
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setBulkDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </Button>
            </div>
          </div>
        )}

        {isMobile ? (
          isLoading ? (
            <div aria-label="Loading orders" className="space-y-3">
              {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-32 w-full rounded-md border bg-muted/40 animate-pulse" />)}
            </div>
          ) : filteredOrders?.length === 0 ? (
            <div className="rounded-md border py-8 text-center text-muted-foreground">
              {pageError ? `Could not load orders: ${(pageError as Error).message}` : 'No orders match these filters'}
            </div>
          ) : (
            <OrderCardView
              orders={filteredOrders ?? []}
              selectedOrderIds={selectedOrderIds}
              onToggleSelection={toggleOrderSelection}
              onView={(order) => setSelectedOrder(order)}
              onPrintInvoice={(order) => { setAutoPrintOrder(true); setSelectedOrder(order); }}
              onDelete={(id) => setDeleteOrderId(id)}
              onStatusChange={(id, status) => {
                if (status === 'cancelled') { setCancelReasonOrderId(id); return; }
                updateStatusMutation.mutate({ id, status });
              }}
              onShippingNeedsConfirm={(order) => setShippingConfirmOrder(order)}
              orderLocksMap={orderLocksMap}
              ratingMap={ratingMap}
              onRatingDetails={(phone) => setRatingDetailPhone(phone)}
              resendingRetryLink={resendingRetryLink}
              onResendRetryLink={(order) => { setResendingRetryLink(order.id); resendRetryLinkMutation.mutate(order); }}
              onConfirmPayment={(order) => setConfirmPaymentOrder(order)}
              confirmPaymentPending={confirmAdvancePaymentMutation.isPending}
              checkingCourierId={checkingCourierId}
              onCheckCourierStatus={(order) => checkCourierStatus(order)}
            />
          )
        ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">
                  <Checkbox
                    checked={isAllSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label="Select all orders"
                  />
                </TableHead>
                <TableHead>Order</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Money &amp; profit</TableHead>
                <TableHead>Status &amp; next step</TableHead>
                <TableHead className="text-right sticky right-0 z-10 bg-background shadow-[-6px_0_8px_-6px_hsl(var(--foreground)/0.15)]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                  </TableCell>
                </TableRow>
              ) : filteredOrders?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    {pageError ? `Could not load orders: ${(pageError as Error).message}` : 'No orders match these filters'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredOrders?.map((order) => {
                  const isPendingAdvancePayment = order.advance_payment_status === 'pending';
                  const isFailedAdvancePayment = order.advance_payment_status === 'failed';
                  const needsPaymentAction = isPendingAdvancePayment || isFailedAdvancePayment;
                  return (
                  <TableRow 
                    key={order.id}
                    className={cn(
                      selectedOrderIds.has(order.id) && 'bg-primary/5',
                      isPendingAdvancePayment && 'bg-orange-50 dark:bg-orange-950/20 border-l-4 border-l-orange-500',
                      isFailedAdvancePayment && 'bg-red-50 dark:bg-red-950/20 border-l-4 border-l-red-500'
                    )}
                  >
                    <TableCell className="align-top pt-5">
                      <Checkbox
                        checked={selectedOrderIds.has(order.id)}
                        onCheckedChange={() => toggleOrderSelection(order.id)}
                        aria-label={`Select order ${order.order_number}`}
                      />
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{order.order_number}</span>
                        <SourceBadges fromLanding={!!order.landing_page_id} fromFacebook={!(order as { src_channel?: string }).src_channel?.startsWith('facebook') && !!trackingMap.get(order.id)?.fbc} />
                        <SourceBadge order={order as SourceFields} />
                        {orderLocksMap.has(order.id) && <OrderLockBadge lock={orderLocksMap.get(order.id)!} />}
                        {isPendingAdvancePayment && (
                          <Badge variant="destructive" className="text-xs animate-pulse flex items-center gap-1">
                            <CreditCard className="h-3 w-3" />
                            Payment Due
                          </Badge>
                        )}
                        {order.is_flagged && <AlertTriangle className="h-4 w-4 text-yellow-500" />}
                        {order.consignment_id && <Truck className="h-4 w-4 text-purple-500" />}
                      </div>
                      <div className="mt-1 whitespace-nowrap text-xs text-muted-foreground">{format(new Date(order.created_at), 'dd MMM yy')}</div>
                      <div className="whitespace-nowrap text-xs text-muted-foreground">{format(new Date(order.created_at), 'hh:mm a')}</div>
                    </TableCell>
                    <TableCell className="align-top"><ProductCell items={order.items} /></TableCell>
                    <TableCell className="align-top">
                      {(() => {
                        const key = courierPhoneKey(order.customer_phone);
                        const live = liveRatings[uniquePhones.indexOf(key)];
                        return (
                          <CustomerCell order={order as never} rating={ratingMap.get(key)} ratingLabel={courierRatingBadgeLabel(live?.data, !!live?.isPending)}
                            onRating={() => setRatingDetailPhone(order.customer_phone)} onOpen={() => setQuickEditOrder(order)} />
                        );
                      })()}
                    </TableCell>
                    <TableCell className="align-top"><MoneyCell order={order} money={order.money} /></TableCell>
                    <TableCell className="align-top">
                      <div className="max-w-[230px] break-words">
                        <StatusCell order={order as never} labels={STATUS_LABELS} colors={statusColors} onChange={(status) => {
                          if (status === 'shipped' && !order.consignment_id) { setShippingConfirmOrder(order); return; }
                          if (status === 'cancelled') { setCancelReasonOrderId(order.id); return; }
                          updateStatusMutation.mutate({ id: order.id, status });
                        }} />
                        <PurchaseLine status={order.status} tracking={trackingMap.get(order.id)} onOpen={(e) => openMetaHistory(e, order.id, order.order_number)} />
                        {['confirmed', 'shipped'].includes(order.status) && <div className="mt-1"><ShippingLabelButton order={order} compact /></div>}
                        {order.consignment_id && <ConsignmentLine id={order.consignment_id} tracking={order.tracking_code} />}
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-right sticky right-0 z-10 bg-background shadow-[-6px_0_8px_-6px_hsl(var(--foreground)/0.15)]">
                      <div className="flex items-center justify-end gap-1">
                        {isFailedAdvancePayment && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-orange-600 hover:text-orange-700 hover:bg-orange-50"
                            onClick={() => {
                              setResendingRetryLink(order.id);
                              resendRetryLinkMutation.mutate(order);
                            }}
                            disabled={resendingRetryLink === order.id}
                            title="Resend Payment Retry Link"
                          >
                            {resendingRetryLink === order.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Send className="h-4 w-4" />
                            )}
                          </Button>
                        )}
                        {needsPaymentAction && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-green-600 hover:text-green-700 hover:bg-green-50"
                            onClick={() => setConfirmPaymentOrder(order)}
                            disabled={confirmAdvancePaymentMutation.isPending}
                            title="Confirm Advance Payment"
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                        )}
                        {order.courier_id && (order.consignment_id || order.tracking_code) && (
                          <TooltipProvider><Tooltip><TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={`Check courier status for ${order.order_number}`} disabled={checkingCourierId !== null} onClick={() => checkCourierStatus(order)}>
                              {checkingCourierId === order.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />}
                            </Button>
                          </TooltipTrigger><TooltipContent>Check courier status</TooltipContent></Tooltip></TooltipProvider>
                        )}
                        <OrderActionsMenu
                          orderNumber={order.order_number}
                          customerPhone={order.customer_phone}
                          onView={() => setSelectedOrder(order)}
                          onPrintInvoice={() => { setAutoPrintOrder(true); setSelectedOrder(order); }}
                          onDelete={() => setDeleteOrderId(order.id)}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>{totalOrders ? `Showing ${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, totalOrders)} of ${totalOrders}` : 'No orders'}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>Previous</Button>
            <span>Page {page + 1} of {pageCount}</span>
            <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} disabled={page + 1 >= pageCount}>Next</Button>
          </div>
        </div>
          </TabsContent>

          <TabsContent value="abandoned" className="mt-4 space-y-4">
            {abandonedOrders.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <PhoneCall className="h-12 w-12 mx-auto mb-4 opacity-30" />
                <p className="text-lg font-medium">No incomplete checkouts</p>
                <p className="text-sm">Incomplete orders from customers with 80%+ courier rating will appear here</p>
              </div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Rating</TableHead>
                      <TableHead>Cart Items</TableHead>
                      <TableHead>Total</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {abandonedOrders.map((order) => {
                      let cartItems: any[] = [];
                      try {
                        const notesData = JSON.parse(order.notes || '{}');
                        cartItems = notesData.cart_data || [];
                      } catch {}
                      const fraud = ratingMap.get(courierPhoneKey(order.customer_phone));
                      const r = fraud?.rating ?? (order.risk_score ? Math.max(0, 100 - order.risk_score) : null);
                      const ratingColor = r !== null ? (r >= 80 ? 'bg-green-100 text-green-800' : r >= 50 ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800') : 'bg-gray-100 text-gray-600';
                      const timeAgo = (() => {
                        const diff = Date.now() - new Date(order.created_at).getTime();
                        const hours = Math.floor(diff / (1000 * 60 * 60));
                        if (hours < 1) return `${Math.floor(diff / (1000 * 60))} min ago`;
                        if (hours < 24) return `${hours}h ago`;
                        return `${Math.floor(hours / 24)}d ago`;
                      })();

                      return (
                        <TableRow key={order.id} className="bg-cyan-50/30 dark:bg-cyan-950/10">
                          <TableCell>
                            <span className="font-medium">{order.order_number}</span>
                          </TableCell>
                          <TableCell>
                            <div>
                              <div className="font-medium">{order.customer_name}</div>
                              <div className="text-sm text-muted-foreground">{order.customer_phone}</div>
                              <div className="text-xs text-muted-foreground truncate max-w-[200px]">{order.customer_address}</div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={cn("text-xs", ratingColor)}>
                              {r !== null ? `${r}%` : 'N/A'}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-0.5">
                              {cartItems.slice(0, 3).map((item: any, idx: number) => (
                                <div key={idx} className="text-xs">
                                  {item.productName || item.product_name} ({item.size}){item.color || item.colorName ? ` - ${item.color || item.colorName}` : ''} x{item.quantity}
                                  <span className="text-muted-foreground ml-1">৳{(Number(item.price) || 0) * (Number(item.quantity) || 1)}</span>
                                </div>
                              ))}
                              {cartItems.length > 3 && (
                                <div className="text-xs text-muted-foreground">+{cartItems.length - 3} more</div>
                              )}
                              {cartItems.length === 0 && <span className="text-xs text-muted-foreground">No items</span>}
                            </div>
                          </TableCell>
                          <TableCell>৳{order.total}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1 text-sm text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {timeAgo}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2 flex-wrap">
                              <Button
                                size="sm"
                                variant="default"
                                className="gap-1"
                                onClick={() => confirmAbandonedOrder(order)}
                                disabled={confirmingAbandonedId === order.id}
                              >
                                {confirmingAbandonedId === order.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                                Confirm
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1 text-destructive hover:text-destructive"
                                onClick={() => updateStatusMutation.mutate({ id: order.id, status: 'cancelled' as OrderStatus })}
                                disabled={updateStatusMutation.isPending}
                              >
                                <X className="h-3 w-3" />
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1"
                                onClick={() => resetOrderLimit(order.customer_phone)}
                                disabled={resettingLimitPhone === order.customer_phone}
                                title="কাস্টমারের ২৪ ঘণ্টার লিমিট রিসেট করুন"
                              >
                                {resettingLimitPhone === order.customer_phone ? <Loader2 className="h-3 w-3 animate-spin" /> : <Unlock className="h-3 w-3" />}
                                Reset Limit
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setSelectedOrder(order)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                onClick={() => setPermanentDeleteOrderId(order.id)}
                                title="স্থায়ীভাবে ডিলিট"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>

          <TabsContent value="trash" className="mt-4 space-y-4">
            {selectedDeletedOrderIds.size > 0 && (
              <div className="flex items-center gap-4 p-4 bg-muted rounded-lg">
                <span className="text-sm font-medium">{selectedDeletedOrderIds.size}টি সিলেক্টেড</span>
                <Button
                  variant="destructive"
                  size="sm"
                  className="gap-2"
                  onClick={() => setBulkPermanentDeleteOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  সবগুলো স্থায়ীভাবে মুছুন
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedDeletedOrderIds(new Set())}
                >
                  বাতিল
                </Button>
              </div>
            )}
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">
                      <Checkbox
                        checked={deletedOrders.length > 0 && selectedDeletedOrderIds.size === deletedOrders.length}
                        onCheckedChange={toggleSelectAllDeletedOrders}
                        aria-label="Select all"
                      />
                    </TableHead>
                    <TableHead>Order #</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Deleted At</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingDeleted ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : deletedOrders.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        Trash is empty
                      </TableCell>
                    </TableRow>
                  ) : (
                    deletedOrders.map((order) => (
                      <TableRow key={order.id} className="opacity-70">
                        <TableCell>
                          <Checkbox
                            checked={selectedDeletedOrderIds.has(order.id)}
                            onCheckedChange={() => toggleDeletedOrderSelection(order.id)}
                            aria-label="Select order"
                          />
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">{order.order_number}</span>
                        </TableCell>
                        <TableCell>
                          <div>
                            <div className="font-medium">{order.customer_name}</div>
                            <div className="text-sm text-muted-foreground">
                              {order.customer_phone}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>৳{order.total}</TableCell>
                        <TableCell>
                          <Badge className={cn("text-xs", statusColors[order.status])}>
                            {STATUS_LABELS[order.status as OrderStatus] || order.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {order.deleted_at ? format(new Date(order.deleted_at), 'MMM dd, yyyy') : '-'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={() => restoreOrderMutation.mutate(order.id)}
                              disabled={restoreOrderMutation.isPending}
                            >
                              <RotateCcw className="h-4 w-4" />
                              Restore
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              className="gap-2"
                              onClick={() => setPermanentDeleteOrderId(order.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                              স্থায়ী ডিলিট
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        </Tabs>
        )}
      </div>

      <Dialog open={!!selectedOrder} onOpenChange={() => { setSelectedOrder(null); setAutoPrintOrder(false); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Order Details - {selectedOrder?.order_number}</DialogTitle>
          </DialogHeader>
          {selectedOrder && <OrderDetails order={selectedOrder} onClose={() => { setSelectedOrder(null); setAutoPrintOrder(false); }} autoOpenPrint={autoPrintOrder} />}
        </DialogContent>
      </Dialog>

      <BulkShippingModal
        open={bulkShippingOpen}
        onOpenChange={setBulkShippingOpen}
        selectedOrders={selectedOrders}
        onComplete={clearSelection}
      />

      <BulkStatusModal
        open={bulkStatusOpen}
        onOpenChange={setBulkStatusOpen}
        selectedOrders={selectedOrders}
        onComplete={clearSelection}
      />

      <CreateOrderModal
        open={createOrderOpen}
        onOpenChange={setCreateOrderOpen}
      />

      <AlertDialog open={!!confirmPaymentOrder} onOpenChange={() => setConfirmPaymentOrder(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Advance Payment</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to confirm the advance payment for order{' '}
              <span className="font-semibold">{confirmPaymentOrder?.order_number}</span>?
              {confirmPaymentOrder?.advance_payment_amount && (
                <span className="block mt-2">
                  Amount: <span className="font-semibold">৳{confirmPaymentOrder.advance_payment_amount}</span>
                </span>
              )}
              {confirmPaymentOrder?.status === 'pending' && (
                <span className="block mt-2 text-primary">
                  This will also confirm the order and send SMS notification to the customer.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmPaymentOrder) {
                  confirmAdvancePaymentMutation.mutate(confirmPaymentOrder);
                  setConfirmPaymentOrder(null);
                }
              }}
              disabled={confirmAdvancePaymentMutation.isPending}
            >
              {confirmAdvancePaymentMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              Confirm Payment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Single Order Delete Dialog */}
      <AlertDialog open={!!deleteOrderId} onOpenChange={() => setDeleteOrderId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>অর্ডার ডিলিট করুন</AlertDialogTitle>
            <AlertDialogDescription>
              আপনি কি নিশ্চিত যে এই অর্ডারটি ডিলিট করতে চান? এটি সফট ডিলিট হবে এবং পরে রিস্টোর করা যাবে।
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteOrderId) {
                  deleteOrderMutation.mutate(deleteOrderId);
                }
              }}
              disabled={deleteOrderMutation.isPending}
            >
              {deleteOrderMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              ডিলিট করুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Delete Dialog */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>একাধিক অর্ডার ডিলিট করুন</AlertDialogTitle>
            <AlertDialogDescription>
              আপনি কি নিশ্চিত যে {selectedOrderIds.size}টি অর্ডার ডিলিট করতে চান? এগুলো সফট ডিলিট হবে।
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => bulkDeleteMutation.mutate(Array.from(selectedOrderIds))}
              disabled={bulkDeleteMutation.isPending}
            >
              {bulkDeleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              {selectedOrderIds.size}টি ডিলিট করুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent Delete Dialog */}
      <AlertDialog open={!!permanentDeleteOrderId} onOpenChange={() => setPermanentDeleteOrderId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">স্থায়ীভাবে মুছে ফেলুন</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>সতর্কতা:</strong> এই কাজটি অপরিবর্তনীয়! অর্ডার এবং তার সব আইটেম স্থায়ীভাবে মুছে যাবে এবং আর ফেরত আনা যাবে না।
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (permanentDeleteOrderId) {
                  permanentDeleteOrderMutation.mutate(permanentDeleteOrderId);
                }
              }}
              disabled={permanentDeleteOrderMutation.isPending}
            >
              {permanentDeleteOrderMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              স্থায়ীভাবে মুছুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Permanent Delete Dialog */}
      <AlertDialog open={bulkPermanentDeleteOpen} onOpenChange={setBulkPermanentDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">বাল্ক স্থায়ীভাবে মুছে ফেলুন</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>সতর্কতা:</strong> এই কাজটি অপরিবর্তনীয়! {selectedDeletedOrderIds.size}টি অর্ডার এবং তাদের সব আইটেম স্থায়ীভাবে মুছে যাবে এবং আর ফেরত আনা যাবে না।
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>বাতিল</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => bulkPermanentDeleteOrderMutation.mutate(Array.from(selectedDeletedOrderIds))}
              disabled={bulkPermanentDeleteOrderMutation.isPending}
            >
              {bulkPermanentDeleteOrderMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              {selectedDeletedOrderIds.size}টি স্থায়ীভাবে মুছুন
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Rating Detail Dialog */}
      <Dialog open={!!ratingDetailPhone} onOpenChange={(open) => !open && setRatingDetailPhone(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-xl max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-lg p-4 sm:p-6 [&>div]:min-w-0">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Courier rating details
            </DialogTitle>
          </DialogHeader>
          {ratingDetailPhone && (
            <div className="min-w-0 space-y-4">
              <p className="text-sm text-muted-foreground break-all">Phone: {ratingDetailPhone}</p>
              <CustomerCourierRating phone={ratingDetailPhone} embedded />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Shipping Confirm Modal */}
      <ShippingConfirmModal
        open={!!shippingConfirmOrder}
        onOpenChange={(open) => !open && setShippingConfirmOrder(null)}
        order={shippingConfirmOrder}
        isLoading={updateStatusMutation.isPending}
        onConfirm={async (orderId, courierId, courierCode, trackingCode) => {
          try {
            // If courier is selected with a code, call the courier edge function to create consignment
            if (courierId && courierCode) {
              const order = shippingConfirmOrder;
              if (!order) return;

              const { data: { session } } = await supabase.auth.getSession();
              if (!session?.access_token) {
                toast({ title: 'Error', description: 'Authentication required', variant: 'destructive' });
                return;
              }

              const response = await fetch(
                `${FUNCTIONS_URL}/courier/create-consignment`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${session.access_token}`,
                  },
                  body: JSON.stringify({
                    order_id: orderId,
                    courier_code: courierCode,
                    recipient_name: order.customer_name,
                    recipient_phone: order.customer_phone,
                    recipient_address: order.customer_address,
                    amount_to_collect: order.total,
                  }),
                }
              );

              if (!response.ok) {
                const errData = await response.json().catch(() => ({ error: 'Courier API error' }));
                toast({ title: 'কুরিয়ার এরর', description: errData.error || 'Consignment তৈরি ব্যর্থ', variant: 'destructive' });
                return;
              }

              const result = await response.json();
              toast({ title: 'কুরিয়ারে পাঠানো হয়েছে', description: `Tracking: ${result.tracking_code || 'N/A'}` });
            } else {
              // No courier API — just update DB directly
              const updates: Record<string, unknown> = { status: 'shipped' as OrderStatus };
              if (courierId) updates.courier_id = courierId;
              if (trackingCode) updates.tracking_code = trackingCode;

              const { error } = await supabase
                .from('orders')
                .update(updates as TablesUpdate<'orders'>)
                .eq('id', orderId);

              if (error) {
                toast({ title: 'Error', description: error.message, variant: 'destructive' });
                return;
              }
            }

            queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
            queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
            toast({ title: 'Order shipped successfully' });
            logActivity({ action: 'status_change', entityType: 'order', entityId: orderId, details: { status: 'shipped', courierId, trackingCode } });
            sendNotification.mutate({ order_id: orderId, new_status: 'shipped' });
            setShippingConfirmOrder(null);
          } catch (err: any) {
            toast({ title: 'Error', description: err.message, variant: 'destructive' });
          }
        }}
        onSkip={(orderId) => {
          updateStatusMutation.mutate({ id: orderId, status: 'shipped' as OrderStatus });
          setShippingConfirmOrder(null);
        }}
      />
      <CancelReasonDialog
        open={!!cancelReasonOrderId}
        busy={updateStatusMutation.isPending}
        onCancel={(reason: CancelReason) => {
          if (cancelReasonOrderId) {
            updateStatusMutation.mutate({ id: cancelReasonOrderId, status: 'cancelled' as OrderStatus, reason });
          }
          setCancelReasonOrderId(null);
        }}
        onClose={() => setCancelReasonOrderId(null)}
      />
      <MetaEventHistoryDialog
        orderId={metaHistory?.id ?? null}
        orderNumber={metaHistory?.number}
        tracking={metaHistory ? trackingMap.get(metaHistory.id) : undefined}
        onClose={() => setMetaHistory(null)}
        onRetry={sendPurchase}
      />
      <OrderQuickEdit order={quickEditOrder as never} open={!!quickEditOrder} onOpenChange={(o) => { if (!o) setQuickEditOrder(null); }}
        onOpenDetails={() => { const o = quickEditOrder; setQuickEditOrder(null); if (o) setSelectedOrder(o); }} />
    </AdminLayout>
  );
};

export default Orders;
