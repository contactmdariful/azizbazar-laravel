import { useAdminCourierRatings, courierRatingBadgeLabel } from '@/hooks/useAdminCourierRatings';
import { courierPhoneKey } from '@/lib/courierRating';
import OrderFinancePanel from '@/components/admin/finance/OrderFinancePanel';
import OrderConfirmContact from '@/components/admin/OrderConfirmContact';
import OrderHoldControl from '@/components/admin/OrderHoldControl';
import OrderAiReview from '@/components/admin/OrderAiReview';
import { orderSms } from '@/lib/sms';
import { customerOrderNote } from '@/lib/orderNotes';
import { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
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
import { format } from 'date-fns';
import { Order, OrderItem, ShippingZone } from '@/types/database';
import { cn } from '@/lib/utils';
import { AlertTriangle, MapPin, Phone, User, Package, Truck, Loader2, ExternalLink, Printer, CreditCard, Clock, CheckCircle2, XCircle, Plus, Pencil, Trash2, Minus, Smartphone, Ban, Unlock, Save, X, MessageCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useCreateConsignment } from '@/hooks/useCourier';
import { useToast } from '@/hooks/use-toast';
import { useSendOrderNotification } from '@/hooks/useSmsNotification';
import { useSiteInfo } from '@/hooks/useSettings';
import TrackingModal from './TrackingModal';
import PrintableInvoice from './PrintableInvoice';
import ShippingLabelButton from './ShippingLabelButton';
import WhatsAppInvoiceModal from './WhatsAppInvoiceModal';
import AddOrderItemModal from './AddOrderItemModal';
import EditDiscountModal from './EditDiscountModal';
import CustomerCourierRating from './CustomerCourierRating';
import CustomerHistoryCard from './orders/CustomerHistoryCard';
import OrderGeoPanel from './orders/OrderGeoPanel';
import { cancelReasonLabel } from './orders/CancelReasonDialog';
import OrderLifecyclePanel from './lifecycle/OrderLifecyclePanel';
import { useOrderLock } from '@/hooks/useOrderLock';
import OrderLockBanner from './orders/OrderLockBanner';

interface Courier {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
}

interface OrderDetailsProps {
  order: Order;
  onClose?: () => void;
  /** Open straight into the print-invoice view (e.g. from the orders list's "Print invoice" action). */
  autoOpenPrint?: boolean;
}

const OrderDetails = ({ order, onClose, autoOpenPrint }: OrderDetailsProps) => {
  const customerNote = customerOrderNote(order.notes);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedCourier, setSelectedCourier] = useState<string>('');
  const [trackingModalOpen, setTrackingModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(!!autoOpenPrint);
  const [whatsappModalOpen, setWhatsappModalOpen] = useState(false);
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [removingItemId, setRemovingItemId] = useState<string | null>(null);
  const [updatingQuantityId, setUpdatingQuantityId] = useState<string | null>(null);
  const [refreshingRating, setRefreshingRating] = useState(false);
  const [resettingLimit, setResettingLimit] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editShippingZone, setEditShippingZone] = useState<string>('');
  const [savingCustomer, setSavingCustomer] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const createConsignment = useCreateConsignment();
  const { data: siteInfo } = useSiteInfo();
  const sendNotification = useSendOrderNotification();
  const { holder: lockHolder, takeOver: takeOverLock } = useOrderLock(order.id);
  const lockedByOther = !!lockHolder;

  // Fetch courier rating for this customer
  const [liveRating] = useAdminCourierRatings([order.customer_phone]);
  const fraudData = liveRating.data ? { rating: liveRating.data.rating,
    total_deliveries: liveRating.data.totalDeliveries, successful_deliveries: liveRating.data.successfulDeliveries,
    failed_deliveries: liveRating.data.failedDeliveries, is_fallback: liveRating.data.isFallback } : undefined;

  const refreshRating = async () => {
    setRefreshingRating(true);
    try {
      const { data, error } = await supabase.functions.invoke('check-courier-history', {
        body: { phone: order.customer_phone, skipCache: true },
      });
      if (error) throw error;
      if (data?.success) queryClient.setQueriesData({ queryKey: ['admin-courier-rating', courierPhoneKey(order.customer_phone)] }, data);
      queryClient.invalidateQueries({ queryKey: ['fraud-cache-ratings'] });
      toast(data?.providerStatus ? { title: `${data.providerLabel ?? 'Courier'} rating not refreshed`, description: data.providerMessage, variant: 'destructive' } : { title: 'রেটিং আপডেট হয়েছে', description: `${data?.rating ?? 'N/A'}%` });
    } catch {
      toast({ title: 'রেটিং আপডেট ব্যর্থ', variant: 'destructive' });
    } finally {
      setRefreshingRating(false);
    }
  };

  const handleConfirmAdvancePayment = async () => {
    setIsConfirmingPayment(true);
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          advance_payment_status: 'paid',
          status: order.status === 'pending' ? 'confirmed' : order.status,
          payment_transaction_id: `MANUAL-${Date.now()}`,
        })
        .eq('id', order.id);

      if (error) throw error;

      // Send the verified Purchase to Meta (server-side, deduplicated by order).
      supabase.functions
        .invoke('order-status-notification', { body: { order_id: order.id, new_status: 'confirmed', purchase_only: true } })
        .catch((e) => console.error('Purchase event failed:', e));

      // Send SMS notification to customer
      try {
        const storeName = siteInfo?.name_en || 'Aziz Bazar';
        const message = orderSms('advance_payment_received', { order_number: order.order_number, amount: order.advance_payment_amount || 0, store_name: storeName });

        await supabase.functions.invoke('send-sms', {
          body: {
            phone: order.customer_phone,
            message: message,
            order_id: order.id,
            order_number: order.order_number,
          },
        });
      } catch (smsError) {
        console.error('SMS notification failed:', smsError);
        // Don't fail the whole operation if SMS fails
      }

      toast({
        title: 'Payment Confirmed',
        description: 'Advance payment has been marked as paid and SMS sent to customer.',
      });

      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-advance-payment-stats'] });
    } catch (error) {
      console.error('Error confirming payment:', error);
      toast({
        title: 'Error',
        description: 'Failed to confirm payment. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsConfirmingPayment(false);
    }
  };

  // Extended order item type with product image
  interface OrderItemWithImage extends OrderItem {
    product_image?: string | null;
  }

  const { data: orderItems, isLoading, refetch: refetchOrderItems } = useQuery({
    queryKey: ['order-items', order.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('order_items')
        .select(`
          *,
          products:product_id (
            product_images (image_url)
          )
        `)
        .eq('order_id', order.id);

      if (error) throw error;
      
      // Map to include first product image
      const items = (data || []).map((item: any) => ({
        ...item,
        product_image: item.products?.product_images?.[0]?.image_url || null,
      })) as OrderItemWithImage[];

      // Fallback: for abandoned orders, parse cart_data from notes
      if (items.length === 0 && order.status === 'abandoned' && order.notes) {
        try {
          const parsed = JSON.parse(order.notes);
          const cartData = parsed?.cart_data as any[];
          if (Array.isArray(cartData) && cartData.length > 0) {
            // Fetch product images for all product IDs
            const productIds = [...new Set(cartData.map((c: any) => c.productId).filter(Boolean))];
            let imageMap: Record<string, string> = {};
            if (productIds.length > 0) {
              const { data: imgData } = await supabase
                .from('product_images')
                .select('product_id, image_url')
                .in('product_id', productIds)
                .order('sort_order', { ascending: true });
              if (imgData) {
                for (const img of imgData) {
                  if (!imageMap[img.product_id]) {
                    imageMap[img.product_id] = img.image_url;
                  }
                }
              }
            }

            return cartData.map((c: any, idx: number) => ({
              id: `abandoned-${idx}`,
              order_id: order.id,
              product_id: c.productId,
              product_name: c.productName,
              product_price: c.price,
              size: c.size || '',
              quantity: c.quantity || 1,
              total: (c.price || 0) * (c.quantity || 1),
              created_at: order.created_at,
              color: c.color || null,
              product_image: imageMap[c.productId] || null,
              _fromCart: true,
            })) as (OrderItemWithImage & { _fromCart?: boolean })[];
          }
        } catch {}
      }

      return items;
    },
  });

  const handleRefreshOrder = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    queryClient.invalidateQueries({ queryKey: ['order-items', order.id] });
    refetchOrderItems();
  };

  // Helper: find matching variant by product_id + size name + optional color
  const findVariant = async (productId: string | null, sizeName: string, colorName?: string | null) => {
    if (!productId) return null; // custom (off-catalog) item — no stock tracking
    let query = supabase
      .from('product_variants')
      .select('id, stock, size:sizes(name), color:colors(name)')
      .eq('product_id', productId);

    const { data: variants } = await query;
    if (!variants || variants.length === 0) return null;

    // Match by size name and optionally color name
    return (variants as any[]).find((v: any) => {
      const sizeMatch = v.size?.name === sizeName;
      if (colorName) return sizeMatch && v.color?.name === colorName;
      return sizeMatch;
    }) || null;
  };

  // Remove order item with stock restoration
  const handleRemoveItem = async (item: OrderItemWithImage) => {
    if (!orderItems || orderItems.length <= 1) {
      toast({
        title: 'Cannot remove',
        description: 'Order must have at least one item.',
        variant: 'destructive',
      });
      return;
    }

    setRemovingItemId(item.id);

    try {
      // 1. Restore stock in product_variants
      const variant = await findVariant(item.product_id, item.size, (item as any).color);
      if (variant) {
        await supabase
          .from('product_variants')
          .update({ stock: variant.stock + item.quantity })
          .eq('id', variant.id);
      }

      // 2. Delete the order item
      const { error: deleteError } = await supabase
        .from('order_items')
        .delete()
        .eq('id', item.id);

      if (deleteError) throw deleteError;

      // 3. Recalculate order totals
      const remainingItems = orderItems.filter(i => i.id !== item.id);
      const newSubtotal = remainingItems.reduce((sum, i) => sum + Number(i.total), 0);
      const newTotal = newSubtotal + Number(order.shipping_cost) - Number(order.discount_amount || 0);

      const { error: updateError } = await supabase
        .from('orders')
        .update({
          subtotal: newSubtotal,
          total: Math.max(0, newTotal),
        })
        .eq('id', order.id);

      if (updateError) throw updateError;

      toast({
        title: 'Item removed',
        description: 'Order item removed and stock restored.',
      });

      handleRefreshOrder();
    } catch (error) {
      console.error('Error removing item:', error);
      toast({
        title: 'Error',
        description: 'Failed to remove item. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setRemovingItemId(null);
    }
  };

  // Update item quantity with stock management
  const handleUpdateQuantity = async (item: OrderItemWithImage, newQuantity: number) => {
    if (newQuantity < 1) return;
    if (newQuantity === item.quantity) return;

    setUpdatingQuantityId(item.id);

    try {
      const quantityDiff = newQuantity - item.quantity;
      const variant = await findVariant(item.product_id, item.size, (item as any).color);

      // Check stock availability if increasing quantity
      if (quantityDiff > 0 && item.product_id) {
        if (!variant || variant.stock < quantityDiff) {
          toast({
            title: 'Insufficient stock',
            description: `Only ${variant?.stock || 0} items available in stock.`,
            variant: 'destructive',
          });
          return;
        }
      }

      // 1. Update stock in product_variants
      if (variant) {
        await supabase
          .from('product_variants')
          .update({ stock: Math.max(0, variant.stock - quantityDiff) })
          .eq('id', variant.id);
      }

      // 2. Update order item
      const newTotal = Number(item.product_price) * newQuantity;
      const { error: itemError } = await supabase
        .from('order_items')
        .update({
          quantity: newQuantity,
          total: newTotal,
        })
        .eq('id', item.id);

      if (itemError) throw itemError;

      // 3. Recalculate order totals
      const updatedItems = orderItems?.map(i => 
        i.id === item.id 
          ? { ...i, quantity: newQuantity, total: newTotal }
          : i
      ) || [];
      const newSubtotal = updatedItems.reduce((sum, i) => sum + Number(i.total), 0);
      const newOrderTotal = newSubtotal + Number(order.shipping_cost) - Number(order.discount_amount || 0);

      const { error: orderError } = await supabase
        .from('orders')
        .update({
          subtotal: newSubtotal,
          total: Math.max(0, newOrderTotal),
        })
        .eq('id', order.id);

      if (orderError) throw orderError;

      toast({
        title: 'Quantity updated',
        description: `Changed from ${item.quantity} to ${newQuantity}.`,
      });

      handleRefreshOrder();
    } catch (error) {
      console.error('Error updating quantity:', error);
      toast({
        title: 'Error',
        description: 'Failed to update quantity. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setUpdatingQuantityId(null);
    }
  };

  const { data: couriers } = useQuery({
    queryKey: ['active-couriers'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('couriers')
        .select('id, name, code, is_active')
        .eq('is_active', true)
        .order('name');

      if (error) throw error;
      return data as Courier[];
    },
  });

  const { data: assignedCourier } = useQuery({
    queryKey: ['order-courier', order.courier_id],
    queryFn: async () => {
      if (!order.courier_id) return null;
      const { data, error } = await supabase
        .from('couriers')
        .select('id, name, code')
        .eq('id', order.courier_id)
        .maybeSingle();

      if (error) throw error;
      return data as Courier | null;
    },
    enabled: !!order.courier_id,
  });

  const handleCreateConsignment = async () => {
    if (!selectedCourier) {
      toast({
        title: 'Please select a courier',
        variant: 'destructive',
      });
      return;
    }

    const courier = couriers?.find((c) => c.id === selectedCourier);
    if (!courier) return;

    const itemDescriptions = orderItems?.map((item) => 
      `${item.product_name} (Size: ${item.size}, Qty: ${item.quantity})`
    ).join(', ');

    createConsignment.mutate(
      {
        order_id: order.id,
        courier_code: courier.code,
        recipient_name: order.customer_name,
        recipient_phone: order.customer_phone,
        recipient_address: order.customer_address,
        amount_to_collect: Number(order.total),
        item_description: itemDescriptions || 'Aziz Bazar Items',
        special_instruction: customerNote,
      },
      {
        onSuccess: async (data) => {
          // Auto-update order status to shipped
          await supabase
            .from('orders')
            .update({ status: 'shipped' as any })
            .eq('id', order.id);

          queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
          queryClient.invalidateQueries({ queryKey: ['order-courier', order.courier_id] });
          setSelectedCourier('');
          
          // Send SMS notification
          sendNotification.mutate({
            order_id: order.id,
            new_status: 'shipped',
            tracking_code: data.tracking_code,
          });
          
          // Close the dialog
          onClose?.();
        },
      }
    );
  };

  const handleTrackDelivery = () => {
    if (!assignedCourier || !order.consignment_id) return;
    setTrackingModalOpen(true);
  };

  const handlePrint = () => {
    setPrintModalOpen(true);
    setTimeout(() => {
      if (printRef.current) {
        const printContent = printRef.current.innerHTML;
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          printWindow.document.write(`
            <!DOCTYPE html>
            <html>
              <head>
                <title>Invoice - ${order.order_number}</title>
                <style>
                  * { margin: 0; padding: 0; box-sizing: border-box; }
                  body { font-family: system-ui, -apple-system, sans-serif; color: #1a1a1a; background: white; }
                  .print-invoice { padding: 2rem; max-width: 800px; margin: 0 auto; }
                  .flex { display: flex; }
                  .justify-between { justify-content: space-between; }
                  .justify-end { justify-content: flex-end; }
                  .items-start { align-items: flex-start; }
                  .text-right { text-align: right; }
                  .text-center { text-align: center; }
                  .text-left { text-align: left; }
                  .font-bold { font-weight: 700; }
                  .font-semibold { font-weight: 600; }
                  .font-medium { font-weight: 500; }
                  .text-2xl { font-size: 1.5rem; }
                  .text-xl { font-size: 1.25rem; }
                  .text-lg { font-size: 1.125rem; }
                  .text-sm { font-size: 0.875rem; }
                  .text-muted-foreground { color: #666; }
                  .uppercase { text-transform: uppercase; }
                  .capitalize { text-transform: capitalize; }
                  .border-b { border-bottom: 1px solid #e5e5e5; }
                  .border-b-2 { border-bottom: 2px solid #1a1a1a; }
                  .border-t { border-top: 1px solid #e5e5e5; }
                  .border-t-2 { border-top: 2px solid #1a1a1a; }
                  .border-foreground { border-color: #1a1a1a; }
                  .border-border { border-color: #e5e5e5; }
                  .pb-4 { padding-bottom: 1rem; }
                  .pt-4 { padding-top: 1rem; }
                  .py-2 { padding-top: 0.5rem; padding-bottom: 0.5rem; }
                  .py-3 { padding-top: 0.75rem; padding-bottom: 0.75rem; }
                  .mb-6 { margin-bottom: 1.5rem; }
                  .mt-1 { margin-top: 0.25rem; }
                  .mt-2 { margin-top: 0.5rem; }
                  .mt-4 { margin-top: 1rem; }
                  .mt-6 { margin-top: 1.5rem; }
                  .mt-8 { margin-top: 2rem; }
                  .mb-1 { margin-bottom: 0.25rem; }
                  .mb-2 { margin-bottom: 0.5rem; }
                  .p-3 { padding: 0.75rem; }
                  .gap-8 { gap: 2rem; }
                  .grid { display: grid; }
                  .grid-cols-2 { grid-template-columns: repeat(2, 1fr); }
                  .w-full { width: 100%; }
                  .w-64 { width: 16rem; }
                  .w-16 { width: 4rem; }
                  .w-12 { width: 3rem; }
                  .h-12 { height: 3rem; }
                  .whitespace-pre-wrap { white-space: pre-wrap; }
                  .bg-muted { background-color: #f5f5f5; }
                  .bg-gray-100 { background-color: #f3f4f6; }
                  .bg-gray-50 { background-color: #f9fafb; }
                  .bg-gray-900 { background-color: #111827; }
                  .text-white { color: #fff; }
                  .rounded { border-radius: 0.25rem; }
                  .object-cover { object-fit: cover; }
                  .flex-shrink-0 { flex-shrink: 0; }
                  .space-y-1 > * + * { margin-top: 0.25rem; }
                  .border { border: 1px solid #d1d5db; }
                  .border-gray-300 { border-color: #d1d5db; }
                  .border-gray-200 { border-color: #e5e7eb; }
                  .border-gray-900 { border-color: #111827; }
                  .border-l-4 { border-left: 4px solid; }
                  table { width: 100%; border-collapse: collapse; }
                  hr { border: none; border-top: 1px solid #d1d5db; }
                  @page { size: A4; margin: 10mm; }
                  img { max-width: 100%; }
                  .parcel-highlight { background-color: #111827 !important; color: #fff !important; padding: 1rem; border-radius: 0.25rem; border: 2px solid #111827; margin-top: 1rem; }
                  .parcel-highlight p { color: #fff !important; }
                  .parcel-highlight .text-gray-400 { color: #9ca3af !important; }
                  @media print {
                    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
                  }
                </style>
              </head>
              <body>
                ${printContent}
              </body>
            </html>
          `);
          printWindow.document.close();
          printWindow.focus();
          setTimeout(() => {
            printWindow.print();
            printWindow.close();
          }, 250);
        }
      }
      setPrintModalOpen(false);
    }, 100);
  };

  const statusColors: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    confirmed: 'bg-blue-100 text-blue-800',
    shipped: 'bg-purple-100 text-purple-800',
    delivered: 'bg-green-100 text-green-800',
    cancelled: 'bg-red-100 text-red-800',
    returned: 'bg-gray-100 text-gray-800',
  };

  const paymentColors: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    paid: 'bg-green-100 text-green-800',
    refunded: 'bg-gray-100 text-gray-800',
  };

  const canAssignCourier = ['pending', 'confirmed'].includes(order.status) && !order.consignment_id;

  const startEditingCustomer = () => {
    setEditName(order.customer_name);
    setEditPhone(order.customer_phone);
    setEditAddress(order.customer_address);
    setEditNote(customerNote || '');
    setEditShippingZone(order.shipping_zone);
    setEditingCustomer(true);
  };

  const handleSaveCustomer = async () => {
    if (!editName.trim() || !editPhone.trim() || !editAddress.trim()) {
      toast({ title: 'সব ফিল্ড পূরণ করুন', variant: 'destructive' });
      return;
    }
    const phoneRegex = /^01[3-9]\d{8}$/;
    if (!phoneRegex.test(editPhone.trim())) {
      toast({ title: 'সঠিক ফোন নম্বর দিন (01XXXXXXXXX)', variant: 'destructive' });
      return;
    }

    setSavingCustomer(true);
    try {
      // Fetch shipping rates if zone changed
      let newShippingCost = Number(order.shipping_cost);
      if (editShippingZone !== order.shipping_zone) {
        const { data: ratesData } = await supabase
          .from('site_settings')
          .select('value')
          .eq('key', 'shipping_rates')
          .maybeSingle();
        if (ratesData?.value) {
          const rates = ratesData.value as any;
          newShippingCost = editShippingZone === 'inside_dhaka'
            ? Number(rates.inside_dhaka || 80)
            : Number(rates.outside_dhaka || 150);
        }
      }

      const newTotal = Number(order.subtotal) + newShippingCost - Number(order.discount_amount || 0);

      // Legacy abandoned-checkout payloads keep their other keys; only the customer's note changes.
      let notesValue: string | null = editNote.trim() || null;
      if (typeof order.notes === 'string' && order.notes.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(order.notes);
          if (parsed && typeof parsed === 'object') {
            notesValue = JSON.stringify({ ...parsed, customer_note: editNote.trim() });
          }
        } catch { /* ordinary text that happens to start with { — keep as plain note */ }
      }

      const { error } = await supabase
        .from('orders')
        .update({
          customer_name: editName.trim(),
          customer_phone: editPhone.trim(),
          customer_address: editAddress.trim(),
          notes: notesValue,
          shipping_zone: editShippingZone as ShippingZone,
          shipping_cost: newShippingCost,
          total: Math.max(0, newTotal),
        })
        .eq('id', order.id);

      if (error) throw error;

      // Update customers table too
      if (order.customer_id) {
        await supabase
          .from('customers')
          .update({
            name: editName.trim(),
            phone: editPhone.trim(),
            address: editAddress.trim(),
          })
          .eq('id', order.customer_id);
      }

      toast({ title: 'কাস্টমার তথ্য আপডেট হয়েছে' });
      setEditingCustomer(false);
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    } catch (err: any) {
      toast({ title: 'আপডেট ব্যর্থ', description: err.message, variant: 'destructive' });
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleResetOrderLimit = async () => {
    setResettingLimit(true);
    try {
      const { error } = await supabase.functions.invoke('abandoned-checkout', {
        body: { action: 'cleanup', phone: order.customer_phone },
      });
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-order-stats'] });
      toast({ title: 'লিমিট রিসেট হয়েছে', description: `${order.customer_phone} এখন নতুন অর্ডার করতে পারবে` });
    } catch (err: any) {
      toast({ title: 'রিসেট ব্যর্থ', description: err.message, variant: 'destructive' });
    } finally {
      setResettingLimit(false);
    }
  };

  return (
    <div className="space-y-6">
      {lockHolder && <OrderLockBanner holder={lockHolder} onTakeOver={() => { void takeOverLock(); }} />}
      {/* Order Status */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4 flex-wrap">
          <Badge className={statusColors[order.status] || 'bg-cyan-100 text-cyan-800'}>
            Status: {order.status === 'abandoned' ? 'Incomplete' : order.status.charAt(0).toUpperCase() + order.status.slice(1)}
          </Badge>
          <Badge className={paymentColors[order.payment_status]}>
            Payment: {order.payment_status.charAt(0).toUpperCase() + order.payment_status.slice(1)}
          </Badge>
          {order.is_flagged && (
            <Badge variant="destructive" className="flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" />
              Flagged (Risk: {order.risk_score})
            </Badge>
          )}
          {order.status === 'cancelled' && order.cancel_reason && (
            <Badge variant="outline" className="text-xs">
              বাতিলের কারণ: {cancelReasonLabel(order.cancel_reason) ?? order.cancel_reason}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          {order.status === 'abandoned' && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetOrderLimit}
              disabled={resettingLimit}
            >
              {resettingLimit ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Unlock className="mr-2 h-4 w-4" />}
              Reset Order Limit
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setWhatsappModalOpen(true)}
            className="border-green-600 text-green-700 hover:bg-green-50 hover:text-green-800 dark:hover:bg-green-950"
          >
            <MessageCircle className="mr-2 h-4 w-4" />
            WhatsApp
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            disabled={isLoading || !orderItems?.length}
          >
            <Printer className="mr-2 h-4 w-4" />
            Print Invoice
          </Button>
          <ShippingLabelButton order={order} />
        </div>
      </div>
      {order.status === 'pending' && <OrderHoldControl order={order} />}
      {order.status === 'pending' && <OrderConfirmContact order={order} />}
      {order.status === 'pending' && <OrderAiReview orderId={order.id} />}

      {/* Advance Payment Info */}
      {order.requires_advance_payment && (
        <Card className={
          order.advance_payment_status === 'pending' 
            ? 'border-l-4 border-l-orange-500' 
            : order.advance_payment_status === 'paid'
            ? 'border-l-4 border-l-green-500'
            : order.advance_payment_status === 'failed'
            ? 'border-l-4 border-l-red-500'
            : ''
        }>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              Advance Payment
              {order.advance_payment_status === 'pending' && (
                <Badge className="bg-orange-100 text-orange-800 ml-2">
                  <Clock className="h-3 w-3 mr-1" />
                  Pending
                </Badge>
              )}
              {order.advance_payment_status === 'paid' && (
                <Badge className="bg-green-100 text-green-800 ml-2">
                  <CheckCircle2 className="h-3 w-3 mr-1" />
                  Paid
                </Badge>
              )}
              {order.advance_payment_status === 'failed' && (
                <Badge className="bg-red-100 text-red-800 ml-2">
                  <XCircle className="h-3 w-3 mr-1" />
                  Failed
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Amount Required</span>
              <span className="font-semibold text-lg">৳{order.advance_payment_amount || 0}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Status</span>
              <span className="capitalize font-medium">
                {order.advance_payment_status === 'not_required' ? 'Not Required' : order.advance_payment_status}
              </span>
            </div>
            {order.payment_transaction_id && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Transaction ID</span>
                <span className="font-mono text-sm bg-muted px-2 py-1 rounded">{order.payment_transaction_id}</span>
              </div>
            )}
            {order.advance_payment_status === 'pending' && (
              <div className="mt-3 p-3 bg-orange-50 dark:bg-orange-950/20 rounded-lg">
                <p className="text-sm text-orange-700 dark:text-orange-400 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  Payment pending - Order will be confirmed after payment
                </p>
              </div>
            )}
            {(order.advance_payment_status === 'pending' || order.advance_payment_status === 'failed') && (
              <Button
                onClick={handleConfirmAdvancePayment}
                disabled={isConfirmingPayment || lockedByOther}
                className="w-full mt-3"
                variant="default"
              >
                {isConfirmingPayment ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                )}
                Mark as Paid (Manual Confirmation)
              </Button>
            )}
            {order.advance_payment_status === 'failed' && (
              <div className="mt-3 p-3 bg-red-50 dark:bg-red-950/20 rounded-lg">
                <p className="text-sm text-red-700 dark:text-red-400 flex items-center gap-2">
                  <XCircle className="h-4 w-4" />
                  Payment failed - Customer needs to retry payment
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Courier Assignment */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Truck className="h-4 w-4" />
            Courier & Delivery
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {order.consignment_id ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Courier</span>
                <Badge variant="outline">{assignedCourier?.name || 'Loading...'}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Consignment ID</span>
                <span className="font-mono text-sm">{order.consignment_id}</span>
              </div>
              {order.tracking_code && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tracking Code</span>
                  <span className="font-mono text-sm">{order.tracking_code}</span>
                </div>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={handleTrackDelivery}
                className="w-full"
              >
                <ExternalLink className="mr-2 h-4 w-4" />
                Check Delivery Status
              </Button>
            </div>
          ) : canAssignCourier ? (
            <div className="space-y-3">
              {(order as any).courier_source === 'reseller' && (
                <p className="rounded-md border border-amber-500/40 bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/20 dark:text-amber-400">
                  This is a white-label order — pick the same courier service the reseller connected in their Store Settings. The parcel will ship under the reseller's own account, not Aziz Bazar's.
                </p>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium">Select Courier</label>
                <Select value={selectedCourier} onValueChange={setSelectedCourier}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a courier service" />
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
              <Button
                onClick={handleCreateConsignment}
                disabled={!selectedCourier || createConsignment.isPending}
                className="w-full"
              >
                {createConsignment.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Truck className="mr-2 h-4 w-4" />
                )}
                Create Consignment & Ship
              </Button>
              {couriers?.length === 0 && (
                <p className="text-sm text-muted-foreground text-center">
                  No active couriers configured. Please add couriers in Settings.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {order.status === 'cancelled' || order.status === 'returned'
                ? 'Order cannot be shipped'
                : order.status === 'delivered'
                ? 'Order has been delivered'
                : 'Order is already shipped'}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Customer Info */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg flex items-center gap-2">
              <User className="h-4 w-4" />
              Customer Information
            </CardTitle>
            {!editingCustomer && (
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={startEditingCustomer} disabled={lockedByOther} title={lockedByOther ? 'অন্য একজন এই অর্ডারে কাজ করছেন' : undefined}>
                <Pencil className="h-4 w-4" />
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {editingCustomer ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">নাম</Label>
                <Input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Customer name" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">ফোন</Label>
                <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="01XXXXXXXXX" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">ঠিকানা</Label>
                <Textarea value={editAddress} onChange={(e) => setEditAddress(e.target.value)} placeholder="Full address" rows={2} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">নোট (কুরিয়ারকে পাঠানো হবে)</Label>
                <Textarea value={editNote} onChange={(e) => setEditNote(e.target.value)} placeholder="যেমন: ২৫ তারিখে ডেলিভারি দিন, আসার আগে কল করুন" rows={2} maxLength={500} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Shipping Zone</Label>
                <RadioGroup value={editShippingZone} onValueChange={setEditShippingZone} className="flex gap-4">
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="inside_dhaka" id="inside_dhaka" />
                    <Label htmlFor="inside_dhaka" className="text-sm font-normal">Inside Dhaka</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="outside_dhaka" id="outside_dhaka" />
                    <Label htmlFor="outside_dhaka" className="text-sm font-normal">Outside Dhaka</Label>
                  </div>
                </RadioGroup>
              </div>
              <div className="flex gap-2 pt-1">
                <Button size="sm" onClick={handleSaveCustomer} disabled={savingCustomer || lockedByOther}>
                  {savingCustomer ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Save className="mr-1 h-3 w-3" />}
                  Save
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditingCustomer(false)} disabled={savingCustomer}>
                  <X className="mr-1 h-3 w-3" />
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-muted-foreground" />
                <span>{order.customer_name}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <span>{order.customer_phone}</span>
                {(() => {
                  const isNew = !fraudData || fraudData.total_deliveries === 0;
                  if (isNew) {
                    return (
                      <TooltipProvider delayDuration={200}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Badge
                              variant="outline"
                              className="text-[10px] px-1 py-0 bg-muted text-muted-foreground cursor-pointer hover:bg-muted/80 transition-colors"
                              onClick={() => refreshRating()}
                            >
                              {refreshingRating ? <Loader2 className="h-3 w-3 animate-spin" /> : courierRatingBadgeLabel(liveRating.data, liveRating.isPending)}
                            </Badge>
                          </TooltipTrigger>
                          <TooltipContent><p>ক্লিক করে লাইভ রেটিং চেক করুন</p></TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    );
                  }
                  const r = fraudData.rating;
                  const colorClass = r >= 80 ? 'bg-green-100 text-green-800' : r >= 50 ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800';
                  return (
                    <TooltipProvider delayDuration={200}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge
                            variant="outline"
                            className={cn("text-[10px] px-1 py-0 cursor-pointer hover:opacity-80 transition-opacity", colorClass)}
                            onClick={() => refreshRating()}
                          >
                            {refreshingRating ? <Loader2 className="h-3 w-3 animate-spin" /> : `${r}%`}
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent>
                          <div className="text-xs space-y-1">
                            <p>মোট: {fraudData.total_deliveries}টি</p>
                            <p>সফল: {fraudData.successful_deliveries}টি</p>
                            <p>ব্যর্থ: {fraudData.failed_deliveries}টি</p>
                            <p className="text-muted-foreground pt-1">ক্লিক করে রিফ্রেশ করুন</p>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  );
                })()}
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                <span>{order.customer_address}</span>
              </div>
              <Badge variant="outline" className="capitalize">
                {order.shipping_zone.replace('_', ' ')}
              </Badge>
            </>
          )}
          {/* Device ID display & block */}
          {(order as any).device_id && (
            <div className="flex items-center gap-2 mt-2">
              <Smartphone className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs font-mono text-muted-foreground truncate max-w-[200px]">{(order as any).device_id}</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs text-destructive hover:text-destructive"
                onClick={async () => {
                  try {
                    const { error } = await supabase
                      .from('blocked_entries')
                      .insert([{ type: 'device', value: (order as any).device_id, reason: `Blocked from order ${order.order_number}` }]);
                    if (error) throw error;
                    toast({ title: 'Device blocked', description: 'This device has been blocked from placing orders.' });
                  } catch (err: any) {
                    toast({ title: 'Error', description: err.message, variant: 'destructive' });
                  }
                }}
              >
                <Ban className="h-3 w-3 mr-1" />
                Block Device
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <OrderGeoPanel order={order} />

      {/* Customer Courier Rating */}
      <CustomerCourierRating phone={order.customer_phone} />
      <CustomerHistoryCard phone={order.customer_phone} orderId={order.id} />

      {/* Order Items */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg flex items-center gap-2">
              <Package className="h-4 w-4" />
              Order Items
              {order.status === 'abandoned' && orderItems?.some((i: any) => i._fromCart) && (
                <Badge variant="outline" className="text-xs font-normal">from cart data</Badge>
              )}
            </CardTitle>
            {['pending', 'confirmed'].includes(order.status) && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAddItemModalOpen(true)}
                disabled={lockedByOther}
                title={lockedByOther ? 'অন্য একজন এই অর্ডারে কাজ করছেন' : undefined}
              >
                <Plus className="mr-1 h-3 w-3" />
                Add Item
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <div className="space-y-3">
              {orderItems?.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 py-2 border-b last:border-0"
                >
                  {/* Product Image */}
                  {item.product_image ? (
                    <img
                      src={item.product_image}
                      alt={item.product_name}
                      className="h-12 w-12 object-cover rounded"
                    />
                  ) : (
                    <div className="h-12 w-12 bg-muted rounded flex items-center justify-center">
                      <Package className="h-5 w-5 text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{item.product_name}</div>
                    <div className="text-sm text-muted-foreground">
                      Size: {item.size} years
                    </div>
                  </div>
                  {/* Quantity Controls */}
                  {['pending', 'confirmed'].includes(order.status) ? (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 w-7 p-0"
                        onClick={() => handleUpdateQuantity(item, item.quantity - 1)}
                        disabled={item.quantity <= 1 || updatingQuantityId === item.id}
                      >
                        {updatingQuantityId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Minus className="h-3 w-3" />
                        )}
                      </Button>
                      <span className="w-8 text-center font-medium">{item.quantity}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 w-7 p-0"
                        onClick={() => handleUpdateQuantity(item, item.quantity + 1)}
                        disabled={updatingQuantityId === item.id}
                      >
                        {updatingQuantityId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                      </Button>
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground">
                      Qty: {item.quantity}
                    </div>
                  )}
                  <div className="text-right min-w-[70px]">
                    <div className="font-medium">৳{item.total}</div>
                    <div className="text-sm text-muted-foreground">
                      ৳{item.product_price} each
                    </div>
                  </div>
                  {/* Remove Item Button */}
                  {['pending', 'confirmed'].includes(order.status) && orderItems.length > 1 && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                          disabled={removingItemId === item.id}
                        >
                          {removingItemId === item.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remove Item?</AlertDialogTitle>
                          <AlertDialogDescription>
                            "{item.product_name}" (Size: {item.size}, Qty: {item.quantity}) 
                            will be removed from this order. Stock will be restored automatically.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleRemoveItem(item)}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          >
                            Remove Item
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Order Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Order Summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span>৳{order.subtotal}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Shipping</span>
            <span>৳{order.shipping_cost}</span>
          </div>
          {/* Discount */}
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">Discount</span>
            <div className="flex items-center gap-2">
              <span className={Number(order.discount_amount) > 0 ? 'text-red-600' : ''}>
                {Number(order.discount_amount) > 0 ? `-৳${order.discount_amount}` : '৳0'}
              </span>
              {['pending', 'confirmed'].includes(order.status) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2"
                  onClick={() => setDiscountModalOpen(true)}
                  disabled={lockedByOther}
                  title={lockedByOther ? 'অন্য একজন এই অর্ডারে কাজ করছেন' : undefined}
                >
                  <Pencil className="h-3 w-3" />
                </Button>
              )}
            </div>
          </div>
          {order.discount_note && (
            <div className="text-xs text-muted-foreground italic pl-2">
              {order.discount_note}
            </div>
          )}
          <Separator />
          <div className="flex justify-between font-semibold text-lg">
            <span>Total</span>
            <span>৳{order.total}</span>
          </div>
        </CardContent>
      </Card>

      {(order as any).reseller_id && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">
              Reseller order{(order as any).reseller_business_name ? ` — ${(order as any).reseller_business_name}` : ''}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-sm">
            <span className="text-muted-foreground">Selling price</span><span className="text-right">৳{Number((order as any).reseller_sale_amount).toFixed(0)}</span>
            <span className="text-muted-foreground">Reseller price (we receive)</span><span className="text-right">৳{Number((order as any).reseller_base_amount).toFixed(0)}</span>
            <span className="text-muted-foreground">Packaging</span><span className="text-right">৳{Number((order as any).reseller_packaging_cost).toFixed(0)}</span>
            <span className="font-medium">Reseller profit</span><span className="text-right font-medium">৳{Number((order as any).reseller_profit).toFixed(0)} ({(order as any).reseller_profit_state})</span>
            {(order as any).courier_source === 'reseller' ? (
              <>
                <span className="text-muted-foreground">Shipping</span>
                <span className="text-right"><Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400">White-label — reseller's own courier</Badge></span>
                <span className="text-muted-foreground">Product cost prepaid</span><span className="text-right">৳{Number((order as any).reseller_product_prepaid).toFixed(0)}</span>
              </>
            ) : (
              <>
                <span className="text-muted-foreground">Shipping</span><span className="text-right">Aziz Bazar courier</span>
                <span className="text-muted-foreground">Delivery charge prepaid</span><span className="text-right">৳{Number((order as any).reseller_delivery_prepaid).toFixed(0)}</span>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Notes */}
      {(customerNote || order.admin_notes) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Notes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {customerNote && (
              <div>
                <div className="text-sm font-medium text-muted-foreground mb-1">
                  Customer Note
                </div>
                <p className="text-sm whitespace-pre-wrap break-words">{customerNote}</p>
              </div>
            )}
            {order.admin_notes && (
              <div>
                <div className="text-sm font-medium text-muted-foreground mb-1">
                  Admin Note
                </div>
                <p className="text-sm">{order.admin_notes}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {order.status !== 'abandoned' && <OrderLifecyclePanel orderId={order.id} readOnly={lockedByOther} />}
      {order.status !== 'abandoned' && <OrderFinancePanel orderId={order.id} status={order.status} />}

      {/* Meta Info */}
      <div className="text-sm text-muted-foreground">
        <div>Order placed: {format(new Date(order.created_at), 'PPpp')}</div>
        <div>Last updated: {format(new Date(order.updated_at), 'PPpp')}</div>
      </div>

      {/* Tracking Modal */}
      {assignedCourier && order.consignment_id && (
        <TrackingModal
          open={trackingModalOpen}
          onOpenChange={setTrackingModalOpen}
          order={{
            order_number: order.order_number,
            customer_name: order.customer_name,
            customer_phone: order.customer_phone,
            consignment_id: order.consignment_id,
            tracking_code: order.tracking_code,
          }}
          courierCode={assignedCourier.code}
          courierName={assignedCourier.name}
        />
      )}

      {/* Print Invoice Dialog */}
      <Dialog open={printModalOpen} onOpenChange={setPrintModalOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>Invoice Preview</span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1"
                  onClick={() => {
                    const parcelId = order.consignment_id || order.tracking_code || '';
                    const storeName = siteInfo?.name_en || 'Aziz Bazar';
                    const message = [
                      `📦 *Invoice - ${storeName}*`,
                      `Order: #${order.order_number}`,
                      `Customer: ${order.customer_name}`,
                      `Total: ৳${order.total}`,
                      parcelId ? `Parcel ID: ${parcelId}` : '',
                      order.tracking_code && order.tracking_code !== parcelId ? `Tracking: ${order.tracking_code}` : '',
                      assignedCourier ? `Courier: ${assignedCourier.name}` : '',
                    ].filter(Boolean).join('\n');
                    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
                  }}
                >
                  <MessageCircle className="h-4 w-4" />
                  Share via WhatsApp
                </Button>
                <Button size="sm" onClick={handlePrint} className="gap-1">
                  <Printer className="h-4 w-4" />
                  Print
                </Button>
              </div>
            </DialogTitle>
          </DialogHeader>
          {orderItems && (
            <PrintableInvoice
              ref={printRef}
              order={order}
              orderItems={orderItems}
              siteInfo={siteInfo}
              courierName={assignedCourier?.name}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* WhatsApp: send the invoice / a notice from the shop's linked WhatsApp, or open wa.me */}
      <WhatsAppInvoiceModal order={order} open={whatsappModalOpen} onOpenChange={setWhatsappModalOpen} />

      {/* Add Item Modal */}
      <AddOrderItemModal
        open={addItemModalOpen}
        onOpenChange={setAddItemModalOpen}
        orderId={order.id}
        resellerId={(order as any).reseller_id ?? null}
        resellerBaseAmount={Number((order as any).reseller_base_amount ?? 0)}
        resellerSaleAmount={Number((order as any).reseller_sale_amount ?? 0)}
        resellerPackagingCost={Number((order as any).reseller_packaging_cost ?? 0)}
        onItemAdded={handleRefreshOrder}
      />

      {/* Edit Discount Modal */}
      <EditDiscountModal
        open={discountModalOpen}
        onOpenChange={setDiscountModalOpen}
        orderId={order.id}
        currentDiscount={Number(order.discount_amount) || 0}
        currentNote={order.discount_note}
        subtotal={Number(order.subtotal)}
        shippingCost={Number(order.shipping_cost)}
        onDiscountUpdated={handleRefreshOrder}
      />
    </div>
  );
};

export default OrderDetails;
