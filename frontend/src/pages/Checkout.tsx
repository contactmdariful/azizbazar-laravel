import { fetchBogoOrderRows } from '@/lib/bogoOrder';
import { orderSourceColumns } from '@/lib/orderSource';
import { trackAd, cartAdItems } from '@/lib/trackingHub';
import { riskOrderSms } from '@/lib/sms';
import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckoutIntroduction, CheckoutSubmitBar, DeliveryAreaPicker } from '@/components/checkout/CheckoutFormPresentation';
import { Badge } from '@/components/ui/badge';
import { useLanguage } from '@/contexts/LanguageContext';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import { useShippingRates, useAdvancePaymentConfig, usePaymentGatewayConfig } from '@/hooks/useSettings';
import { useCustomerRating } from '@/hooks/useCustomerRating';
import { supabase } from '@/integrations/supabase/client';
import { ShippingZone } from '@/types/database';
import { toast } from 'sonner';
import { trackOrderPlaced, trackMetaEvent } from '@/lib/metaPixel';
import { getDeviceId } from '@/lib/deviceId';
import { CheckCircle, Package, AlertTriangle, Loader2, Bug, X, Info, ShieldAlert, Phone } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import AdvancePaymentModal from '@/components/checkout/AdvancePaymentModal';
import OrderSuccessView from '@/components/checkout/OrderSuccessView';
import { useProductDelivery } from '@/hooks/useProductDelivery';
import { deliveryCost } from '@/lib/product-delivery';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';

// Bangladesh phone number validation
const phoneRegex = /^(?:\+?880|0)?1[3-9]\d{8}$/;

const checkoutSchema = z.object({
  name: z.string().min(2, 'নাম লিখুন'),
  phone: z.string().regex(phoneRegex, 'সঠিক মোবাইল নম্বর দিন'),
  address: z.string().min(10, 'সম্পূর্ণ ঠিকানা লিখুন'),
  notes: z.string().optional(),
});

type CheckoutFormData = z.infer<typeof checkoutSchema>;

interface SuccessOrderData {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: Array<{
    productName: string;
    size: string;
    quantity: number;
    price: number;
  }>;
  subtotal: number;
  shippingCost: number;
  total: number;
  shippingZone: 'inside_dhaka' | 'outside_dhaka';
}

// Checkout draft persistence
const CHECKOUT_DRAFT_KEY = 'mf_checkout_draft_v1';
const CHECKOUT_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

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
    
    // Validate structure
    if (parsed.v !== 1 || typeof parsed.updatedAt !== 'number' || !parsed.data) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    
    // Check TTL
    if (Date.now() - parsed.updatedAt > CHECKOUT_DRAFT_TTL_MS) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return null;
    }
    
    return parsed.data;
  } catch {
    // Silent fallback for corrupted data
    try { localStorage.removeItem(CHECKOUT_DRAFT_KEY); } catch {}
    return null;
  }
};

const saveCheckoutDraft = (data: CheckoutDraft['data']): void => {
  try {
    // Only save if at least one field has value
    const hasContent = data.name || data.phone || data.address || data.notes;
    if (!hasContent) {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      return;
    }
    
    const draft: CheckoutDraft = {
      v: 1,
      updatedAt: Date.now(),
      data,
    };
    localStorage.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Silent fallback
  }
};

export const clearCheckoutDraft = (): void => {
  try {
    localStorage.removeItem(CHECKOUT_DRAFT_KEY);
  } catch {
    // Silent fallback
  }
};

const Checkout = () => {
  const [initiateCheckoutFired, setInitiateCheckoutFired] = useState(false);
  const [shippingZone, setShippingZone] = useState<ShippingZone | null>(null);
  const [shippingZoneError, setShippingZoneError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<SuccessOrderData | null>(null);
  const [showAdvancePaymentModal, setShowAdvancePaymentModal] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isCheckingRating, setIsCheckingRating] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [orderBlockError, setOrderBlockError] = useState<{ code: string; message: string } | null>(null);
  
  // Debug panel state (only for admins)
  const [debugResponse, setDebugResponse] = useState<any>(null);
  const [debugError, setDebugError] = useState<any>(null);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  
  // Ref to track if initial restore happened
  const hasRestoredRef = useRef(false);
  
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { items, clearCart, getCartTotal } = useCart();
  const { freeDelivery, freeProductIds, isPending: deliveryPending, isError: deliveryError } = useProductDelivery(items);
  const { isAdmin, user, isCustomer } = useAuth();
  const { data: shippingRates } = useShippingRates();
  const { data: advancePaymentConfig } = useAdvancePaymentConfig();
  const { data: paymentGatewayConfig } = usePaymentGatewayConfig();
  const { rating, checkCustomerRating, reset: resetRating } = useCustomerRating();

  const form = useForm<CheckoutFormData>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      name: '',
      phone: '',
      address: '',
      notes: '',
    },
  });

  // Restore draft on mount OR auto-fill from customer profile (only once)
  useEffect(() => {
    if (hasRestoredRef.current) return;
    hasRestoredRef.current = true;
    
    const draft = loadCheckoutDraft();
    if (draft) {
      form.reset({
        name: draft.name || '',
        phone: draft.phone || '',
        address: draft.address || '',
        notes: '',
      });
      if (draft.shippingZone) {
        setShippingZone(draft.shippingZone);
      }
      setDraftRestored(true);
    } else if (user && isCustomer) {
      // Auto-fill from customer profile
      supabase.functions.invoke('customer-auth', {
        body: { action: 'get-profile' },
      }).then(({ data }) => {
        if (data?.profile) {
          const p = data.profile;
          form.reset({
            name: p.name || '',
            phone: p.phone || '',
            address: [p.address, p.area, p.city].filter(Boolean).join(', ') || '',
            notes: '',
          });
          setDraftRestored(true);
        }
      }).catch(() => {});
    }
  }, [form, user, isCustomer]);

  const phoneValue = form.watch('phone');

  // Check customer rating when phone number is valid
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

  // Calculate costs early for advance payment check
  const shippingCost = deliveryCost(shippingZone, shippingRates, freeDelivery);
  const subtotal = getCartTotal();
  const total = subtotal + shippingCost;

  // New customers remain exempt from rating-based advance payment.
  const isNewCustomer = rating && rating.totalDeliveries === 0;

  // Calculate if advance payment is required (only for non-new customers with low rating)
  const requiresAdvancePayment = 
    !isNewCustomer &&
    advancePaymentConfig?.is_enabled && 
    (advancePaymentConfig.payment_type === 'full' || shippingCost > 0) &&
    paymentGatewayConfig?.is_enabled &&
    rating && 
    rating.rating < (advancePaymentConfig?.threshold_percentage || 60);

  const advancePaymentAmount = advancePaymentConfig?.payment_type === 'full' 
    ? total 
    : shippingCost;

  // Track step based on form state - MUST be before early returns
  const watchedName = form.watch('name');
  const watchedAddress = form.watch('address');
  const watchedNotes = form.watch('notes');

  // Ref to track if abandoned checkout data was already sent for this phone
  const abandonedSentPhoneRef = useRef<string | null>(null);

  // Auto-save draft (debounced)
  useEffect(() => {
    // Skip saving during initial restore to avoid overwriting with empty values
    if (!hasRestoredRef.current) return;
    
    const debounce = setTimeout(() => {
      saveCheckoutDraft({
        name: watchedName || '',
        phone: phoneValue || '',
        address: watchedAddress || '',
        notes: '',
        shippingZone,
      });

      // === Abandoned Checkout Data Capture ===
      const isNameValid = (watchedName || '').length >= 2;
      const isPhoneValid = phoneValue && phoneRegex.test(phoneValue);
      const isAddressValid = (watchedAddress || '').length >= 10;
      
      if (isNameValid && isPhoneValid && isAddressValid && items.length > 0) {
        // Only send once per unique phone number
        if (abandonedSentPhoneRef.current !== phoneValue) {
          abandonedSentPhoneRef.current = phoneValue;
          
          const cartData = items.map(item => ({
            productId: item.productId,
            productName: item.productName,
            price: item.price,
            size: item.size,
            color: item.color || null,
            quantity: item.quantity,
          }));

          supabase.functions.invoke('abandoned-checkout', {
            body: {
              action: 'save',
              phone: phoneValue,
              name: watchedName,
              address: watchedAddress,
              device_id: getDeviceId(),
              cart_data: cartData,
              shipping_zone: shippingZone,
            },
          }).catch((err) => console.log('Abandoned checkout save (non-blocking):', err));
        }
      }
    }, 400);
    
    return () => clearTimeout(debounce);
  }, [watchedName, phoneValue, watchedAddress, watchedNotes, shippingZone, items]);

  // Fire InitiateCheckout event once
  useEffect(() => {
    if (items.length > 0 && !initiateCheckoutFired) {
      setInitiateCheckoutFired(true);
      const formValues = form.getValues();
      const userData: Record<string, string | undefined> = {
        country: 'bd',
      };
      if (formValues.phone) userData.ph = formValues.phone;
      if (formValues.name) userData.fn = formValues.name;
      if (user?.id) userData.external_id = user.id;
      if (user?.email) userData.em = user.email;
      const addrParts = formValues.address?.split(',').map(s => s.trim()).filter(Boolean);
      if (addrParts && addrParts.length >= 2) userData.ct = addrParts[addrParts.length - 1];
      
      trackMetaEvent('InitiateCheckout', {
        content_ids: items.map(i => i.productId),
        content_type: 'product',
        value: getCartTotal(),
        currency: 'BDT',
        num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      }, { userData });
      trackAd('begin_checkout', { value: getCartTotal(), items: cartAdItems(items) });
    }
  }, [items, initiateCheckoutFired, getCartTotal]);

  // Scroll to top when order success view appears (no route change, so ScrollToTop won't fire)
  useEffect(() => {
    if (orderSuccess) {
      window.scrollTo(0, 0);
      const main = document.querySelector('main');
      if (main) main.scrollTo(0, 0);
    }
  }, [orderSuccess]);

  if (orderSuccess) {
    return (
      <Layout>
        <OrderSuccessView
          orderNumber={orderSuccess.orderNumber}
          customerName={orderSuccess.customerName}
          customerPhone={orderSuccess.customerPhone}
          customerAddress={orderSuccess.customerAddress}
          items={orderSuccess.items}
          subtotal={orderSuccess.subtotal}
          shippingCost={orderSuccess.shippingCost}
          total={orderSuccess.total}
          shippingZone={orderSuccess.shippingZone}
        />
      </Layout>
    );
  }

  if (items.length === 0) {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-8 md:py-16">
          <div className="max-w-lg mx-auto">
            {/* Empty Cart Card */}
            <div className="bg-card rounded-2xl border shadow-lg overflow-hidden">
              {/* Header */}
              <div className="bg-muted/50 p-6 text-center border-b">
                <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center">
                  <Package className="h-10 w-10 text-muted-foreground" />
                </div>
                <h1 className="text-2xl font-bold">আপনার কার্ট খালি!</h1>
                <p className="text-muted-foreground mt-2">
                  এখনো কোনো পণ্য যোগ করেননি
                </p>
              </div>

              {/* Content */}
              <div className="p-6 space-y-6">
                {/* Why Shop With Us */}
                <div className="space-y-4">
                  <h3 className="font-semibold text-center">কেন আমাদের থেকে কিনবেন?</h3>
                  <div className="grid gap-3">
                    <div className="flex items-start gap-3 p-3 rounded-lg bg-accent/10">
                      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                        <CheckCircle className="h-4 w-4 text-accent" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">প্রিমিয়াম মানের পণ্য</p>
                        <p className="text-xs text-muted-foreground">১০০% অথেন্টিক ও মান নিশ্চিত</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 rounded-lg bg-accent/10">
                      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                        <CheckCircle className="h-4 w-4 text-accent" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">দ্রুত ডেলিভারি</p>
                        <p className="text-xs text-muted-foreground">ঢাকায় ১-২ দিন, ঢাকার বাইরে ২-৩ দিন</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 p-3 rounded-lg bg-accent/10">
                      <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                        <CheckCircle className="h-4 w-4 text-accent" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">ক্যাশ অন ডেলিভারি</p>
                        <p className="text-xs text-muted-foreground">পণ্য হাতে পেয়ে টাকা দিন</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="space-y-3 pt-2">
                  <Button 
                    onClick={() => navigate('/shop')} 
                    className="w-full h-12 text-base font-semibold"
                    size="lg"
                  >
                    <Package className="h-5 w-5 mr-2" />
                    শপিং শুরু করুন
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={() => navigate('/')} 
                    className="w-full"
                  >
                    হোমপেজে যান
                  </Button>
                </div>
              </div>
            </div>

            {/* Help Text */}
            <p className="text-center text-sm text-muted-foreground mt-6">
              সাহায্য দরকার? WhatsApp-এ যোগাযোগ করুন
            </p>
          </div>
        </div>
      </Layout>
    );
  }

  const createOrder = async (data: CheckoutFormData, requiresPayment: boolean) => {
    // Format phone number
    let formattedPhone = data.phone.replace(/\D/g, '');
    if (formattedPhone.startsWith('880')) {
      formattedPhone = formattedPhone;
    } else if (formattedPhone.startsWith('0')) {
      formattedPhone = '880' + formattedPhone.substring(1);
    } else {
      formattedPhone = '880' + formattedPhone;
    }

    // Create/get customer using edge function (service role) so we don't need anon SELECT policies.
    const deviceId = getDeviceId();
    const { data: customerResponse, error: customerError } = await supabase.functions.invoke('check-courier-history', {
      body: {
        phone: formattedPhone,
        action: 'upsert',
        name: data.name,
        address: data.address,
        device_id: deviceId,
      },
    });

    // Handle anti-fake-order error codes from non-2xx responses
    if (customerError) {
      // supabase.functions.invoke puts non-2xx response in error.context
      try {
        const errBody = customerError.context ? await customerError.context.json() : null;
        const errorCode = errBody?.error_code;
        if (errorCode === 'ORDER_COOLDOWN' || errorCode === 'CUSTOMER_BLOCKED') {
          throw { errorCode, message: errBody?.message, time_window_hours: errBody?.time_window_hours, max_orders: errBody?.max_orders };
        }
      } catch (parseErr: any) {
        // If it's already our custom throw, re-throw it
        if (parseErr?.errorCode) throw parseErr;
      }
      throw new Error(customerError.message || 'গ্রাহকের তথ্য সংরক্ষণ করা যায়নি');
    }

    // Also check success response for error codes (belt & suspenders)
    const errorCode = customerResponse?.error_code;
    if (errorCode === 'ORDER_COOLDOWN' || errorCode === 'CUSTOMER_BLOCKED') {
      throw { errorCode, message: customerResponse?.message, time_window_hours: customerResponse?.time_window_hours, max_orders: customerResponse?.max_orders };
    }

    const customerId: string | undefined = customerResponse?.customerId;
    if (!customerId) {
      throw new Error(customerResponse?.message || 'গ্রাহকের তথ্য সংরক্ষণ করা যায়নি');
    }

    const tempOrderNumber = 'ORD-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    
    // IMPORTANT: anon users don't have SELECT policies on orders/customers.
    // So we avoid `.select()` here by generating IDs client-side.
    const orderId = crypto.randomUUID();

    // Create order with advance payment info if required
    const { error: orderError } = await supabase
      .from('orders')
      .insert([{
        id: orderId,
        order_number: tempOrderNumber,
        customer_id: customerId,
        shipping_zone: shippingZone,
        shipping_cost: shippingCost,
        subtotal: subtotal,
        total: total,
        customer_name: data.name,
        customer_phone: formattedPhone,
        customer_address: data.address,
        notes: null,
        requires_advance_payment: requiresPayment,
        advance_payment_amount: requiresPayment ? advancePaymentAmount : 0,
        advance_payment_status: requiresPayment ? 'pending' : 'not_required',
        risk_score: rating ? Math.max(0, 100 - rating.rating) : 0,
        is_flagged: requiresPayment || (rating ? rating.rating < 50 : false),
        device_id: deviceId, ...orderSourceColumns(),
      } as any]);

    if (orderError) throw orderError;

    // Create order items for each cart item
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

    // Stock decrement runs in the background so the customer isn't kept waiting
    void Promise.all(items.filter((i) => i.color).map(async (item) => {
      const { data: variant } = await supabase.from('product_variants')
        .select('id, stock, color:colors(name)').eq('product_id', item.productId).limit(100);
      const matched = (variant || []).find((v: any) => v.color?.name === item.color);
      if (matched) {
        await supabase.from('product_variants')
          .update({ stock: Math.max(0, matched.stock - item.quantity) }).eq('id', matched.id);
      }
    })).catch(() => {});

    return { orderId, orderNumber: tempOrderNumber, formattedPhone, customerId };
  };

  const handleSuccessfulOrder = (orderNumber: string, data: CheckoutFormData, customerId?: string, orderId?: string) => {
    // Clear checkout draft on successful order
    clearCheckoutDraft();

    // Cleanup abandoned checkout entry
    supabase.functions.invoke('abandoned-checkout', {
      body: {
        action: 'cleanup',
        phone: data.phone,
        device_id: getDeviceId(),
      },
    }).catch((err) => console.log('Abandoned cleanup (non-blocking):', err));

    // Fire Purchase Meta event with full user data
    const purchaseUserData: Record<string, string | undefined> = {
      ph: data.phone,
      fn: data.name,
      country: 'bd',
    };
    if (customerId) purchaseUserData.external_id = customerId;
    if (user?.email) purchaseUserData.em = user.email;
    if (user?.id) purchaseUserData.external_id = purchaseUserData.external_id || user.id;
    // Extract city from address if possible (last comma-separated segment often is city)
    const addressParts = data.address.split(',').map(s => s.trim()).filter(Boolean);
    if (addressParts.length >= 2) {
      purchaseUserData.ct = addressParts[addressParts.length - 1];
    }

    trackOrderPlaced(orderId, {
      content_ids: items.map(i => i.productId),
      content_type: 'product',
      value: total,
      currency: 'BDT',
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
      order_id: orderNumber,
    }, { userData: purchaseUserData });
    
    setOrderSuccess({
      orderNumber,
      customerName: data.name,
      customerPhone: data.phone,
      customerAddress: data.address,
      items: items.map((item) => ({
        productName: item.productName,
        size: item.size,
        quantity: item.quantity,
        price: item.price,
      })),
      subtotal,
      shippingCost,
      total,
      shippingZone: shippingZone!,
    });
    clearCart();

    // Auto-register customer account silently (don't block checkout)
    const phoneFormatted = data.phone.replace(/\D/g, '');
    supabase.functions.invoke('customer-auth', {
      body: { action: 'auto-register', phone: data.phone, customer_id: customerId },
    }).catch((err) => console.log('Auto-register (non-blocking):', err));
  };

  const handlePaymentConfirm = async () => {
    if (!pendingOrderId) return;
    
    setIsProcessingPayment(true);
    setDebugError(null);
    setDebugResponse(null);
    
    try {
      // Call payment gateway
      const currentUrl = window.location.origin;
      const formData = form.getValues();

      const { data: rawData, error: paymentError } = await supabase.functions.invoke('uddoktapay', {
        body: {
          action: 'create',
          order_id: pendingOrderId,
          amount: advancePaymentAmount,
          customer_name: formData.name,
          customer_email: 'customer@example.com',
          customer_phone: formData.phone,
          redirect_url: `${currentUrl}/payment-success`,
          cancel_url: `${currentUrl}/payment-cancel`,
        },
      });

      // Parse response - supabase.functions.invoke may return data as string
      let paymentData = rawData;
      if (typeof rawData === 'string') {
        try {
          paymentData = JSON.parse(rawData);
        } catch (e) {
          console.error('Failed to parse payment response:', e);
          paymentData = rawData;
        }
      }

      if (isAdmin) {
        setDebugResponse(paymentData);
        setDebugError(paymentError);
      }

      if (paymentError) {
        const errorMsg = paymentError?.message || 
          (typeof paymentError === 'object' ? JSON.stringify(paymentError) : String(paymentError));
        throw new Error(errorMsg);
      }
      
      if (!paymentData?.success) {
        throw new Error(paymentData?.message || 'পেমেন্ট শুরু করা যায়নি');
      }
      
      if (!paymentData?.payment_url) {
        throw new Error('পেমেন্ট লিংক পাওয়া যায়নি');
      }

      // Redirect to payment gateway
      window.location.href = paymentData.payment_url;
    } catch (error: any) {
      console.error('Payment error details:', {
        message: error?.message,
        error,
      });
      if (isAdmin) {
        setDebugError(error);
      }
      toast.error(error?.message || 'পেমেন্ট শুরু করা যায়নি। আবার চেষ্টা করুন।');
      setIsProcessingPayment(false);
    }
  };

  const handlePaymentCancel = async () => {
    if (pendingOrderId) {
      // Delete the pending order
      await supabase.from('order_items').delete().eq('order_id', pendingOrderId);
      await supabase.from('orders').delete().eq('id', pendingOrderId);
    }
    
    setShowAdvancePaymentModal(false);
    setPendingOrderId(null);
  };

  const proceedWithOrder = async (data: CheckoutFormData) => {
    setIsSubmitting(true);
    setDebugError(null);
    setDebugResponse(null);

    try {
      if (requiresAdvancePayment) {
        const { orderId, orderNumber } = await createOrder(data, true);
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

        if (rating && rating.rating < 50) {
          (async () => {
            try {
              const { data: smsConf } = await supabase.from('site_settings').select('value').eq('key', 'sms_config').maybeSingle();
              const adminPhone = (smsConf?.value as any)?.sender_id;
              if (adminPhone) {
                await supabase.functions.invoke('send-sms', {
                  body: {
                    phone: adminPhone,
                    message: riskOrderSms(orderNumber, data.phone, rating.rating),
                    order_id: orderId,
                    order_number: orderNumber,
                  }
                });
              }
            } catch (e) { console.error('Admin alert SMS failed:', e); }
          })();
        }

        handleSuccessfulOrder(orderNumber, data, customerId, orderId);
      }
    } catch (error: any) {
      console.error('Checkout error:', error);
      if (error?.errorCode === 'ORDER_COOLDOWN') {
        const hours = error?.time_window_hours || 24;
        const maxOrders = error?.max_orders || 1;
        setOrderBlockError({
          code: 'ORDER_COOLDOWN',
          message: `আপনি গত ${hours} ঘণ্টায় ${maxOrders} টি অর্ডার করেছেন। অনুগ্রহ করে ${hours} ঘণ্টা পর আবার চেষ্টা করুন।`,
        });
      } else if (error?.errorCode === 'CUSTOMER_BLOCKED') {
        setOrderBlockError({
          code: 'CUSTOMER_BLOCKED',
          message: 'আপনার অ্যাকাউন্ট ব্লক করা হয়েছে।',
        });
      } else {
        if (isAdmin) {
          setDebugError(error);
        }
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
      toast.error('অনুগ্রহ করে ডেলিভারি এলাকা সিলেক্ট করুন');
      return;
    }
    setShippingZoneError(false);

    await proceedWithOrder(data);
  };

  return (
    <Layout>
      <div className="container mx-auto px-4 py-6 md:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          {/* Form Section */}
          <div className="lg:col-span-3 space-y-6">
            <CheckoutIntroduction />
            {/* Order Block Error */}
            {orderBlockError && (
              <div className="rounded-xl border-2 border-destructive bg-destructive/5 p-4 md:p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center shrink-0 mt-0.5">
                    {orderBlockError.code === 'CUSTOMER_BLOCKED' ? (
                      <ShieldAlert className="h-5 w-5 text-destructive" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-destructive" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="font-bold text-destructive text-base">
                      {orderBlockError.code === 'CUSTOMER_BLOCKED' ? 'অ্যাকাউন্ট ব্লক করা হয়েছে' : 'অর্ডার সীমা অতিক্রম'}
                    </p>
                    <p className="text-sm text-foreground/80">
                      {orderBlockError.message}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-background rounded-lg p-3 border border-border">
                  <Phone className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-sm text-muted-foreground">জরুরি প্রয়োজনে কল করুন:</span>
                  <a href="tel:01344519200" className="text-sm font-semibold text-primary hover:underline">
                    ০১৩৪৪৫১৯২০০
                  </a>
                </div>
              </div>
            )}

            {/* Draft Restored Notice */}
            {draftRestored && !orderBlockError && (
              <Alert className="bg-accent/10 border-accent/30">
                <Info className="h-4 w-4" />
                <AlertDescription>
                  আপনার আগের তথ্য পুনরুদ্ধার করা হয়েছে।
                </AlertDescription>
              </Alert>
            )}

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                {/* Personal Info */}
                <div className="space-y-4">

                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>পুরো নাম *</FormLabel>
                        <FormControl>
                          <Input className="h-12 rounded-md" placeholder="আপনার নাম লিখুন" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>মোবাইল নম্বর *</FormLabel>
                        <FormControl>
                          <Input className="h-12 rounded-md" inputMode="tel" placeholder="01XXXXXXXXX" {...field} />
                        </FormControl>
                        <FormMessage />
                        {isCheckingRating && (
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            ডেলিভারি হিস্টোরি চেক করা হচ্ছে...
                          </p>
                        )}
                        {rating && rating.totalDeliveries > 0 && (
                          <div className="flex items-center gap-2 mt-1 p-2 rounded-md bg-muted/50">
                            {rating.rating >= 80 ? (
                              <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
                            ) : rating.rating >= 60 ? (
                              <Info className="h-4 w-4 text-yellow-600 flex-shrink-0" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-red-600 flex-shrink-0" />
                            )}
                            <div className="text-xs">
                              <span className="font-medium">
                                আপনার ডেলিভারি স্কোর: {rating.rating}%
                              </span>
                              <span className="text-muted-foreground ml-1">
                                ({rating.successfulDeliveries}/{rating.totalDeliveries} টি সফল)
                              </span>
                              {rating.rating >= 80 && (
                                <p className="text-green-700 mt-0.5">চমৎকার! আপনি একজন বিশ্বস্ত গ্রাহক ✨</p>
                              )}
                            </div>
                          </div>
                        )}
                        {rating && rating.totalDeliveries === 0 && (
                          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                            <Info className="h-3 w-3" />
                            নতুন গ্রাহক — স্বাগতম! 🎉
                          </p>
                        )}
                        {requiresAdvancePayment && rating && (
                          <div className="mt-2 p-2 bg-destructive/10 border border-destructive/30 rounded-md">
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="h-4 w-4 text-destructive flex-shrink-0 mt-0.5" />
                              <div className="text-xs">
                                <p className="font-medium text-destructive">অগ্রিম পেমেন্ট প্রয়োজন</p>
                                 <p className="text-muted-foreground">
                                   {shippingZone ? (
                                     <>অর্ডার নিশ্চিত করতে {t('common.taka')}{advancePaymentAmount} অগ্রিম পেমেন্ট করতে হবে।</>
                                   ) : (
                                     <>ডেলিভারি এলাকা সিলেক্ট করুন</>
                                   )}
                                </p>
                              </div>
                            </div>
                          </div>
                        )}
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="address"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>সম্পূর্ণ ঠিকানা *</FormLabel>
                        <FormControl>
                          <Input className="h-12 rounded-md" placeholder="বাসা, রোড, এলাকা, শহর" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                </div>

                {/* Shipping Zone */}
                <div>
                  {deliveryError && <p className="mb-3 text-sm text-destructive">ডেলিভারি তথ্য যাচাই করা যাচ্ছে না। পেজটি আবার খুলুন।</p>}
                  <DeliveryAreaPicker value={shippingZone} rates={shippingRates} freeDelivery={freeDelivery} error={shippingZoneError} onChange={(value) => {
                      setShippingZone(value);
                      setShippingZoneError(false);
                      // Fire AddPaymentInfo event when shipping zone (payment method) is selected
                      const formValues = form.getValues();
                      const addPayUserData: Record<string, string | undefined> = {
                        ph: formValues.phone || undefined,
                        fn: formValues.name || undefined,
                        country: 'bd',
                      };
                      if (user?.id) addPayUserData.external_id = user.id;
                      if (user?.email) addPayUserData.em = user.email;
                      const apAddrParts = formValues.address?.split(',').map(s => s.trim()).filter(Boolean);
                      if (apAddrParts && apAddrParts.length >= 2) addPayUserData.ct = apAddrParts[apAddrParts.length - 1];
                      trackMetaEvent('AddPaymentInfo', {
                        content_ids: items.map(i => i.productId),
                        content_type: 'product',
                        value: getCartTotal(),
                        currency: 'BDT',
                      }, { userData: addPayUserData });
                    }} />
                </div>

                {/* Payment Method */}
                <div className="border-t pt-5 space-y-4">
                  <h2 className="font-semibold">পেমেন্ট পদ্ধতি</h2>

                  <div className="p-4 rounded-lg bg-muted/50 border">
                    <div className="flex items-center gap-3">
                      <Package className="h-5 w-5" />
                      <div>
                        <div className="font-medium">ক্যাশ অন ডেলিভারি</div>
                        <div className="text-sm text-muted-foreground">পণ্য হাতে পেয়ে টাকা দিন</div>
                      </div>
                    </div>
                  </div>
                </div>

                <CheckoutSubmitBar className="bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:static md:mx-0 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
                  <Button 
                    type="submit" 
                    size="lg" 
                    className="checkout-confirm-pulse w-full h-14 rounded-md text-lg font-bold"
                    disabled={isSubmitting || deliveryPending || deliveryError}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        প্রসেস হচ্ছে...
                      </>
                    ) : <>অর্ডার কনফার্ম করুন</>}
                  </Button>
                </CheckoutSubmitBar>
              </form>
            </Form>

            {/* Admin Debug Panel */}
            {isAdmin && (debugResponse || debugError) && (
              <Collapsible open={isDebugOpen} onOpenChange={setIsDebugOpen}>
                <div className="bg-muted/30 rounded-lg border p-4">
                  <CollapsibleTrigger className="flex items-center gap-2 w-full">
                    <Bug className="h-4 w-4" />
                    <span className="font-medium text-sm">সমস্যার বিস্তারিত</span>
                    <span className="text-xs text-muted-foreground ml-auto">
                      {isDebugOpen ? 'বন্ধ করতে ক্লিক করুন' : 'বিস্তারিত দেখতে ক্লিক করুন'}
                    </span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-4 space-y-4">
                    {debugResponse && (
                      <div>
                        <p className="text-xs font-medium mb-1 text-primary">ফলাফল:</p>
                        <pre className="text-xs bg-background p-2 rounded overflow-auto max-h-48">
                          {JSON.stringify(debugResponse, null, 2)}
                        </pre>
                      </div>
                    )}
                    {debugError && (
                      <div>
                        <p className="text-xs font-medium mb-1 text-destructive">সমস্যা:</p>
                        <pre className="text-xs bg-background p-2 rounded overflow-auto max-h-48 text-destructive">
                          {JSON.stringify(debugError, null, 2)}
                        </pre>
                      </div>
                    )}
                  </CollapsibleContent>
                </div>
              </Collapsible>
            )}
          </div>

          {/* Order Summary */}
          <div className="lg:col-span-2">
            <div className="bg-card rounded-xl border p-4 md:p-6 sticky top-24">
              <h2 className="font-semibold mb-4">অর্ডার সারাংশ</h2>

              <div className="divide-y">
                {items.map((item) => (
                  <div key={`${item.productId}-${item.size}`} className="py-3 flex gap-3">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.productName}
                        className="w-16 h-16 object-cover rounded"
                      />
                    ) : (
                      <div className="w-16 h-16 bg-muted rounded flex items-center justify-center">
                        <span className="text-2xl">👕</span>
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-sm line-clamp-1">
                        {item.productName}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        সাইজ: {item.size} বছর
                      </p>
                      <p className="text-xs text-muted-foreground">
                        পরিমাণ: {item.quantity}
                      </p>
                      {freeProductIds.has(item.productId) && <p lang="bn" className="mt-1 text-xs font-medium text-whatsapp">ফ্রি ডেলিভারি</p>}
                    </div>
                    <div className="font-medium text-sm">
                      {t('common.taka')}{item.price * item.quantity}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3 py-4">
                <div className="flex justify-between text-sm">
                  <span>{t('checkout.subtotal')}</span>
                  <span>{t('common.taka')}{subtotal}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span>{t('checkout.shippingCost')}</span>
                  <span className={freeDelivery ? 'font-semibold text-whatsapp' : ''}>{deliveryPending ? 'যাচাই হচ্ছে...' : freeDelivery ? 'ফ্রি ডেলিভারি · ৳০' : `${t('common.taka')}${shippingCost}`}</span>
                </div>
              </div>

              <div className="flex justify-between font-semibold text-lg pt-4 border-t">
                <span>{t('checkout.total')}</span>
                <span className="text-primary">{t('common.taka')}{total}</span>
              </div>

            </div>
          </div>
        </div>
      </div>

      {/* Advance Payment Modal */}
      <AdvancePaymentModal
        open={showAdvancePaymentModal}
        onOpenChange={setShowAdvancePaymentModal}
        amount={advancePaymentAmount}
        riskScore={rating ? Math.max(0, 100 - rating.rating) : 0}
        onProceed={handlePaymentConfirm}
        isProcessing={isProcessingPayment}
      />

    </Layout>
  );
};

export default Checkout;
