import { fetchBogoOrderRows } from '@/lib/bogoOrder';
import { orderSourceColumns } from '@/lib/orderSource';
import { trackAd, cartAdItems } from '@/lib/trackingHub';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckoutIntroduction, CheckoutSubmitBar, DeliveryAreaPicker } from '@/components/checkout/CheckoutFormPresentation';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import { useShippingRates, useAdvancePaymentConfig, usePaymentGatewayConfig } from '@/hooks/useSettings';
import { useCustomerRating } from '@/hooks/useCustomerRating';
import { supabase } from '@/integrations/supabase/client';
import { ShippingZone } from '@/types/database';
import { toast } from 'sonner';
import { trackOrderPlaced, trackMetaEvent } from '@/lib/metaPixel';
import { getDeviceId } from '@/lib/deviceId';
import { CheckCircle, AlertTriangle, Loader2, Info, ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import AdvancePaymentModal from '@/components/checkout/AdvancePaymentModal';
import { useProductDelivery } from '@/hooks/useProductDelivery';
import { deliveryCost } from '@/lib/product-delivery';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { ScrollArea } from '@/components/ui/scroll-area';
import CouponBox from '@/components/checkout/CouponBox';
import { useCoupon, couponColumns } from '@/hooks/useCoupon';

const phoneRegex = /^(?:\+?880|0)?1[3-9]\d{8}$/;

const checkoutSchema = z.object({
  name: z.string().min(2, 'আপনার নাম লিখুন'),
  phone: z.string().regex(phoneRegex, 'সঠিক মোবাইল নম্বর দিন'),
  address: z.string().min(10, 'আপনার সম্পূর্ণ ঠিকানা লিখুন'),
  notes: z.string().optional(),
});

type CheckoutFormData = z.infer<typeof checkoutSchema>;


const CHECKOUT_DRAFT_KEY = 'mf_checkout_draft_v1';
const CHECKOUT_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CheckoutDraft {
  v: 1;
  updatedAt: number;
  data: {
    name: string;
    phone: string;
    address: string;
    notes?: string;
    shippingZone: ShippingZone | null;
  };
}

const loadCheckoutDraft = (): CheckoutDraft['data'] | null => {
  try {
    const stored = localStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!stored) return null;
    const parsed: CheckoutDraft = JSON.parse(stored);
    if (parsed.v !== 1 || typeof parsed.updatedAt !== 'number' || !parsed.data) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    if (Date.now() - parsed.updatedAt > CHECKOUT_DRAFT_TTL_MS) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    return parsed.data;
  } catch {
    try { localStorage.removeItem(CHECKOUT_DRAFT_KEY); } catch {}
    return null;
  }
};

const saveCheckoutDraft = (data: CheckoutDraft['data']): void => {
  try {
    const hasContent = data.name || data.phone || data.address || data.notes;
    if (!hasContent) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return;
    }
    const draft: CheckoutDraft = { v: 1, updatedAt: Date.now(), data };
    localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
  } catch {}
};

const clearCheckoutDraft = (): void => {
  try { localStorage.removeItem(CHECKOUT_DRAFT_KEY); } catch {}
};

const CheckoutModal = () => {
  const { isCheckoutOpen, setCheckoutOpen, items, clearCart, getCartTotal } = useCart();
  const { freeDelivery, freeProductIds, isPending: deliveryPending, isError: deliveryError } = useProductDelivery(items, isCheckoutOpen);
  const { isAdmin, user, isCustomer } = useAuth();
  const { data: shippingRates } = useShippingRates();
  const { data: advancePaymentConfig } = useAdvancePaymentConfig();
  const { data: paymentGatewayConfig } = usePaymentGatewayConfig();
  const { rating, checkCustomerRating, reset: resetRating } = useCustomerRating();
  const navigate = useNavigate();

  const [shippingZone, setShippingZone] = useState<ShippingZone | null>(null);
  const [shippingZoneError, setShippingZoneError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAdvancePaymentModal, setShowAdvancePaymentModal] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isCheckingRating, setIsCheckingRating] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [orderBlockError, setOrderBlockError] = useState<{ code: string; message: string } | null>(null);
  const [initiateCheckoutFired, setInitiateCheckoutFired] = useState(false);

  const hasRestoredRef = useRef(false);
  const abandonedSentPhoneRef = useRef<string | null>(null);

  const form = useForm<CheckoutFormData>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: { name: '', phone: '', address: '', notes: '' },
  });

  // Restore draft on mount
  useEffect(() => {
    if (hasRestoredRef.current || !isCheckoutOpen) return;
    hasRestoredRef.current = true;
    
    const draft = loadCheckoutDraft();
    if (draft) {
      form.reset({ name: draft.name || '', phone: draft.phone || '', address: draft.address || '', notes: '' });
      if (draft.shippingZone) setShippingZone(draft.shippingZone);
      setDraftRestored(true);
    } else if (user && isCustomer) {
      supabase.functions.invoke('customer-auth', {
        body: { action: 'get-profile' },
      }).then(({ data }) => {
        if (data?.profile) {
          const p = data.profile;
          form.reset({
            name: p.name || '', phone: p.phone || '',
            address: [p.address, p.area, p.city].filter(Boolean).join(', ') || '', notes: '',
          });
          setDraftRestored(true);
        }
      }).catch(() => {});
    }
  }, [isCheckoutOpen, form, user, isCustomer]);

  const phoneValue = form.watch('phone');
  const watchedName = form.watch('name');
  const watchedAddress = form.watch('address');
  const watchedNotes = form.watch('notes');

  // Check customer rating
  useEffect(() => {
    const checkRating = async () => {
      if (phoneValue && phoneRegex.test(phoneValue)) {
        setIsCheckingRating(true);
        await checkCustomerRating(phoneValue);
        setIsCheckingRating(false);
      } else {
        resetRating();
      }
    };
    const debounce = setTimeout(checkRating, 500);
    return () => clearTimeout(debounce);
  }, [phoneValue]);

  const shippingCost = deliveryCost(shippingZone, shippingRates, freeDelivery);
  const subtotal = getCartTotal();
  const coupon = useCoupon(subtotal);
  const total = subtotal + shippingCost - coupon.discount;

  // New customers remain exempt from rating-based advance payment.
  const isNewCustomer = rating && rating.totalDeliveries === 0;

  const requiresAdvancePayment = 
    !isNewCustomer &&
    advancePaymentConfig?.is_enabled && 
    (advancePaymentConfig.payment_type === 'full' || shippingCost > 0) &&
    paymentGatewayConfig?.is_enabled &&
    rating && 
    rating.rating < (advancePaymentConfig?.threshold_percentage || 60);

  const advancePaymentAmount = advancePaymentConfig?.payment_type === 'full' ? total : shippingCost;

  // Auto-save draft
  useEffect(() => {
    if (!hasRestoredRef.current || !isCheckoutOpen) return;
    const debounce = setTimeout(() => {
      saveCheckoutDraft({
        name: watchedName || '', phone: phoneValue || '',
        address: watchedAddress || '', notes: '',
        shippingZone,
      });

      const isNameValid = (watchedName || '').length >= 2;
      const isPhoneValid = phoneValue && phoneRegex.test(phoneValue);
      const isAddressValid = (watchedAddress || '').length >= 10;
      
      if (isNameValid && isPhoneValid && isAddressValid && items.length > 0) {
        if (abandonedSentPhoneRef.current !== phoneValue) {
          abandonedSentPhoneRef.current = phoneValue;
          const cartData = items.map(item => ({
            productId: item.productId, productName: item.productName,
            price: item.price, size: item.size, color: item.color || null, quantity: item.quantity,
          }));
          supabase.functions.invoke('abandoned-checkout', {
            body: {
              action: 'save', phone: phoneValue, name: watchedName,
              address: watchedAddress, device_id: getDeviceId(),
              cart_data: cartData, shipping_zone: shippingZone,
            },
          }).catch(() => {});
        }
      }
    }, 400);
    return () => clearTimeout(debounce);
  }, [watchedName, phoneValue, watchedAddress, watchedNotes, shippingZone, items, isCheckoutOpen]);

  // Fire InitiateCheckout event once
  useEffect(() => {
    if (items.length > 0 && isCheckoutOpen && !initiateCheckoutFired) {
      setInitiateCheckoutFired(true);
      trackMetaEvent('InitiateCheckout', {
        content_ids: items.map(i => i.productId),
        content_type: 'product',
        value: getCartTotal(),
        currency: 'BDT',
        num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      });
      trackAd('begin_checkout', { value: getCartTotal(), items: cartAdItems(items) });
    }
  }, [items, isCheckoutOpen, initiateCheckoutFired, getCartTotal]);

  const createOrder = async (data: CheckoutFormData, requiresPayment: boolean) => {
    let formattedPhone = data.phone.replace(/\D/g, '');
    if (formattedPhone.startsWith('880')) { /* ok */ }
    else if (formattedPhone.startsWith('0')) formattedPhone = '880' + formattedPhone.substring(1);
    else formattedPhone = '880' + formattedPhone;

    const deviceId = getDeviceId();
    const { data: customerResponse, error: customerError } = await supabase.functions.invoke('check-courier-history', {
      body: { phone: formattedPhone, action: 'upsert', name: data.name, address: data.address, device_id: deviceId },
    });

    if (customerError) {
      try {
        const errBody = customerError.context ? await customerError.context.json() : null;
        const errorCode = errBody?.error_code;
        if (errorCode === 'ORDER_COOLDOWN' || errorCode === 'CUSTOMER_BLOCKED') {
          throw { errorCode, message: errBody?.message, time_window_hours: errBody?.time_window_hours, max_orders: errBody?.max_orders };
        }
      } catch (parseErr: any) {
        if (parseErr?.errorCode) throw parseErr;
      }
      throw new Error(customerError.message || 'গ্রাহকের তথ্য সংরক্ষণ করা যায়নি');
    }

    const errorCode = customerResponse?.error_code;
    if (errorCode === 'ORDER_COOLDOWN' || errorCode === 'CUSTOMER_BLOCKED') {
      throw { errorCode, message: customerResponse?.message, time_window_hours: customerResponse?.time_window_hours, max_orders: customerResponse?.max_orders };
    }

    const customerId: string | undefined = customerResponse?.customerId;
    if (!customerId) throw new Error(customerResponse?.message || 'গ্রাহকের তথ্য সংরক্ষণ করা যায়নি');

    const tempOrderNumber = 'ORD-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    const orderId = crypto.randomUUID();

    const { error: orderError } = await supabase.from('orders').insert([{
      id: orderId, order_number: tempOrderNumber, customer_id: customerId,
      shipping_zone: shippingZone, shipping_cost: shippingCost, subtotal, total, ...couponColumns(coupon.applied),
      customer_name: data.name, customer_phone: formattedPhone, customer_address: data.address,
      notes: null, requires_advance_payment: requiresPayment,
      advance_payment_amount: requiresPayment ? advancePaymentAmount : 0,
      advance_payment_status: requiresPayment ? 'pending' : 'not_required',
      risk_score: rating ? Math.max(0, 100 - rating.rating) : 0,
      is_flagged: requiresPayment, device_id: deviceId, ...orderSourceColumns(),
    } as any]);
    if (orderError) throw orderError;

    // One batch insert for all items (was one request per item)
    const { data: costRows } = await supabase.from('products').select('id, cost_price').in('id', items.map((i) => i.productId));
    const costById = new Map((costRows ?? []).map((r: any) => [r.id, Number(r.cost_price) || 0]));
    const { error: itemsError } = await supabase.from('order_items').insert(items.map((item) => ({
      order_id: orderId, product_id: item.productId, product_name: item.productName,
      product_price: item.price, quantity: item.quantity, size: item.size || null,
      color: item.color || null, total: item.price * item.quantity,
      cost_price: costById.get(item.productId) ?? 0,
    })));
    if (itemsError) throw itemsError;
    const bogoRows = await fetchBogoOrderRows(orderId, items);
    if (bogoRows.length) await supabase.from('order_items').insert(bogoRows as any);

    // Stock is taken by the server when the order lines are saved (App\Services\OrderStock).

    return { orderId, orderNumber: tempOrderNumber, formattedPhone, customerId };
  };

  const handleSuccessfulOrder = (orderNumber: string, data: CheckoutFormData, customerId?: string, orderId?: string) => {
    clearCheckoutDraft();
    supabase.functions.invoke('abandoned-checkout', {
      body: { action: 'cleanup', phone: data.phone, device_id: getDeviceId() },
    }).catch(() => {});

    trackOrderPlaced(orderId, {
      content_ids: items.map(i => i.productId), content_type: 'product',
      value: total, currency: 'BDT',
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      order_id: orderNumber,
    }, { userData: { ph: data.phone, fn: data.name, country: 'bd', external_id: customerId } });
    
    // Store order data in sessionStorage for the success page
    const successData = {
      orderNumber, customerName: data.name, customerPhone: data.phone, customerAddress: data.address,
      items: items.map((item) => ({ productName: item.productName, size: item.size, quantity: item.quantity, price: item.price })),
      subtotal, shippingCost, total, discount: coupon.discount, shippingZone: shippingZone!,
    };
    sessionStorage.setItem(`order_success_${orderNumber}`, JSON.stringify(successData));
    clearCart();
    setCheckoutOpen(false);
    navigate(`/order-success?order=${encodeURIComponent(orderNumber)}`);

    supabase.functions.invoke('customer-auth', {
      body: { action: 'auto-register', phone: data.phone, customer_id: customerId },
    }).catch(() => {});
  };

  const handlePaymentConfirm = async () => {
    if (!pendingOrderId) return;
    setIsProcessingPayment(true);
    try {
      const currentUrl = window.location.origin;
      const formData = form.getValues();
      const { data: rawData, error: paymentError } = await supabase.functions.invoke('uddoktapay', {
        body: {
          action: 'create', order_id: pendingOrderId, amount: advancePaymentAmount,
          customer_name: formData.name, customer_email: 'customer@example.com',
          customer_phone: formData.phone, redirect_url: `${currentUrl}/payment-success`,
          cancel_url: `${currentUrl}/payment-cancel`,
        },
      });
      let paymentData = rawData;
      if (typeof rawData === 'string') { try { paymentData = JSON.parse(rawData); } catch {} }
      if (paymentError) throw new Error(paymentError?.message || 'পেমেন্টে সমস্যা হয়েছে');
      if (!paymentData?.success) throw new Error(paymentData?.message || 'পেমেন্ট শুরু করা যায়নি');
      if (!paymentData?.payment_url) throw new Error('পেমেন্ট লিংক পাওয়া যায়নি');
      window.location.href = paymentData.payment_url;
    } catch (error: any) {
      toast.error(error?.message || 'পেমেন্ট শুরু করা যায়নি। আবার চেষ্টা করুন।');
      setIsProcessingPayment(false);
    }
  };

  const handlePaymentCancel = async () => {
    if (pendingOrderId) {
      await supabase.from('order_items').delete().eq('order_id', pendingOrderId);
      await supabase.from('orders').delete().eq('id', pendingOrderId);
    }
    setShowAdvancePaymentModal(false);
    setPendingOrderId(null);
  };

  const proceedWithOrder = async (data: CheckoutFormData) => {
    setIsSubmitting(true);
    try {
      if (requiresAdvancePayment) {
        const { orderId } = await createOrder(data, true);
        supabase.functions.invoke('order-status-notification', { body: { order_id: orderId, new_status: 'pending' } }).catch(console.error);
        trackOrderPlaced(orderId, { value: total, currency: 'BDT', content_type: 'product', content_ids: items.map(i => i.productId), num_items: items.reduce((n, i) => n + i.quantity, 0) }, { userData: { ph: data.phone, fn: data.name, country: 'bd' } });
        setPendingOrderId(orderId);
        setShowAdvancePaymentModal(true);
        setIsSubmitting(false);
      } else {
        const { orderId, orderNumber, customerId } = await createOrder(data, false);
        supabase.functions.invoke('order-status-notification', {
          body: { order_id: orderId, new_status: 'pending' }
        }).catch(console.error);
        handleSuccessfulOrder(orderNumber, data, customerId, orderId);
      }
    } catch (error: any) {
      if (error?.errorCode === 'ORDER_COOLDOWN') {
        setOrderBlockError({ code: 'ORDER_COOLDOWN', message: 'আপনার অর্ডারের সীমা পূর্ণ হয়েছে। পরে আবার চেষ্টা করুন।' });
      } else if (error?.errorCode === 'CUSTOMER_BLOCKED') {
        setOrderBlockError({ code: 'CUSTOMER_BLOCKED', message: 'আপনার অ্যাকাউন্ট ব্লক করা হয়েছে।' });
      } else {
        toast.error(error.message || 'অর্ডার করা যায়নি। আবার চেষ্টা করুন।');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const onSubmit = async (data: CheckoutFormData) => {
    if (deliveryPending || deliveryError) {
      toast.error('ডেলিভারি তথ্য যাচাই করা যাচ্ছে না। আবার চেষ্টা করুন।');
      return;
    }
    if (!shippingZone) {
      setShippingZoneError(true);
      toast.error('অনুগ্রহ করে ডেলিভারি এলাকা নির্বাচন করুন');
      return;
    }
    setShippingZoneError(false);
    if (coupon.checking) {
      toast.error('কুপন যাচাই হচ্ছে, এক মুহূর্ত পরে আবার চাপুন');
      return;
    }

    await proceedWithOrder(data);
  };

  if (items.length === 0) return null;

  return (
    <>
      <Dialog open={isCheckoutOpen} onOpenChange={setCheckoutOpen}>
        <DialogContent className="max-w-2xl max-h-[96dvh] sm:max-h-[90vh] p-0 flex flex-col overflow-hidden">
          <DialogHeader className="shrink-0 pr-10">
            <DialogTitle className="sr-only">অর্ডার নিশ্চিত করুন</DialogTitle>
            <CheckoutIntroduction />
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="px-4 pt-3 pb-4 space-y-3">
                  {/* Order Block Error */}
                  {orderBlockError && (
                    <div className="rounded-xl border-2 border-destructive bg-destructive/5 p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center shrink-0">
                          {orderBlockError.code === 'CUSTOMER_BLOCKED' ? (
                            <ShieldAlert className="h-5 w-5 text-destructive" />
                          ) : (
                            <AlertTriangle className="h-5 w-5 text-destructive" />
                          )}
                        </div>
                        <div className="space-y-1">
                          <p className="font-bold text-destructive text-sm">{orderBlockError.code === 'CUSTOMER_BLOCKED' ? 'অ্যাকাউন্ট ব্লক করা হয়েছে' : 'অর্ডারের সীমা পূর্ণ হয়েছে'}</p>
                          <p className="text-sm text-foreground/80">{orderBlockError.message}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {draftRestored && !orderBlockError && (
                    <Alert className="bg-accent/10 border-accent/30">
                      <Info className="h-4 w-4" />
                      <AlertDescription>আপনার আগের তথ্য পুনরুদ্ধার করা হয়েছে।</AlertDescription>
                    </Alert>
                  )}

                  {/* Checkout Form */}
                  <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
                      {/* Personal Info: name + phone share a row so the whole form fits one screen */}
                      <div className="grid grid-cols-2 gap-x-2.5 gap-y-2.5 sm:gap-3">
                        <FormField control={form.control} name="name" render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel>পুরো নাম *</FormLabel>
                            <FormControl><Input className="h-11 rounded-lg text-base" placeholder="আপনার নাম লিখুন" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />

                        <FormField control={form.control} name="phone" render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel>মোবাইল নম্বর *</FormLabel>
                            <FormControl><Input className="h-11 rounded-lg text-base" inputMode="tel" placeholder="01XXXXXXXXX" {...field} /></FormControl>
                            <FormMessage />
                            {isCheckingRating && (
                              <p className="text-xs text-muted-foreground flex items-center gap-1">
                                <Loader2 className="h-3 w-3 animate-spin" /> ডেলিভারি হিস্টোরি যাচাই করা হচ্ছে...
                              </p>
                            )}
                            {!isCheckingRating && rating && (
                              <div className="mt-1">
                                {rating.source === 'new_customer' || (rating.totalDeliveries === 0 && rating.isFallback) ? (
                                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                                    <Info className="h-3 w-3" /> নতুন কাস্টমার - ডেলিভারি হিস্টোরি পাওয়া যায়নি
                                  </p>
                                ) : rating.isFallback ? (
                                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                                    <AlertTriangle className="h-3 w-3" /> ডেলিভারি হিস্টোরি যাচাই করা যায়নি
                                  </p>
                                ) : rating.rating >= (advancePaymentConfig?.threshold_percentage || 60) ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium">
                                      <CheckCircle className="h-3 w-3" />
                                      ডেলিভারি রেটিং: {Math.round(rating.rating)}%
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      ({rating.successfulDeliveries}/{rating.totalDeliveries} সফল)
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 text-destructive px-2 py-0.5 text-xs font-medium">
                                      <AlertTriangle className="h-3 w-3" />
                                      ডেলিভারি রেটিং: {Math.round(rating.rating)}%
                                    </span>
                                    <span className="text-xs text-destructive font-medium">
                                      অগ্রিম পেমেন্ট প্রয়োজন
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}
                          </FormItem>
                        )} />

                        <FormField control={form.control} name="address" render={({ field }) => (
                          <FormItem className="space-y-1 col-span-2">
                            <FormLabel>সম্পূর্ণ ঠিকানা *</FormLabel>
                            <FormControl><Input className="h-11 rounded-lg text-base" placeholder="বাসা, রোড, এলাকা, শহর" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />

                      </div>

                      {/* Shipping Zone */}
                      {deliveryError && <p className="text-sm text-destructive">ডেলিভারি তথ্য যাচাই করা যাচ্ছে না। পেজটি আবার খুলুন।</p>}
                      <DeliveryAreaPicker value={shippingZone} onChange={zone => { setShippingZone(zone); setShippingZoneError(false); }} rates={shippingRates} error={shippingZoneError} freeDelivery={freeDelivery} />

                      <CouponBox coupon={coupon} />

                      {/* Order Summary + Total */}
                      <div className="rounded-xl border border-border bg-muted/30 px-3 py-2.5 space-y-1.5">
                        <h3 className="font-semibold text-sm">অর্ডার সারাংশ</h3>
                        {items.map((item) => (
                          <div key={`${item.productId}-${item.size}-${item.color}`} className="flex justify-between text-xs">
                            <span className="min-w-0 mr-2"><span className="text-muted-foreground block truncate">{item.productName} × {item.quantity}</span>{freeProductIds.has(item.productId) && <span className="text-whatsapp">ফ্রি ডেলিভারি</span>}</span>
                            <span className="shrink-0">৳{item.price * item.quantity}</span>
                          </div>
                        ))}
                        <div className="border-t pt-1.5 space-y-0.5">
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">সাবটোটাল</span>
                            <span>৳{subtotal}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">ডেলিভারি চার্জ</span>
                            <span className={freeDelivery ? 'font-semibold text-whatsapp' : ''}>{deliveryPending ? 'যাচাই হচ্ছে...' : freeDelivery ? 'ফ্রি ডেলিভারি · ৳০' : `৳${shippingCost}`}</span>
                          </div>
                          {coupon.discount > 0 && (
                            <div className="flex justify-between text-sm font-medium text-primary">
                              <span>কুপন ছাড়</span>
                              <span>−৳{coupon.discount}</span>
                            </div>
                          )}
                          <div className="flex justify-between font-bold text-base pt-1 border-t">
                            <span>মোট</span>
                            <span className="text-primary">৳{total}</span>
                          </div>
                        </div>
                      </div>

                      {requiresAdvancePayment && (
                        <Alert className="bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-800">
                          <AlertTriangle className="h-4 w-4 text-amber-600" />
                          <AlertDescription className="text-xs">
                            এই অর্ডারের জন্য ৳{advancePaymentAmount} অগ্রিম পেমেন্ট করতে হবে।
                          </AlertDescription>
                        </Alert>
                      )}

                      <CheckoutSubmitBar className="-mb-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
                        <Button type="submit" className="checkout-confirm-pulse w-full h-12 sm:h-[52px] rounded-lg text-lg font-bold" disabled={isSubmitting || !!orderBlockError || deliveryPending || deliveryError}>
                          {isSubmitting ? (
                            <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> অর্ডার করা হচ্ছে...</>
                          ) : 'অর্ডার কনফার্ম করুন'}
                        </Button>
                      </CheckoutSubmitBar>
                    </form>
                  </Form>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AdvancePaymentModal
        open={showAdvancePaymentModal}
        onOpenChange={setShowAdvancePaymentModal}
        amount={advancePaymentAmount}
        riskScore={rating ? Math.max(0, 100 - rating.rating) : 0}
        onProceed={handlePaymentConfirm}
        isProcessing={isProcessingPayment}
      />

    </>
  );
};

export default CheckoutModal;
