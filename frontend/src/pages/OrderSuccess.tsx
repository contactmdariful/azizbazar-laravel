import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import Layout from '@/components/layout/Layout';
import OrderSuccessView from '@/components/checkout/OrderSuccessView';

interface OrderData {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: Array<{ productName: string; size: string; quantity: number; price: number }>;
  subtotal: number;
  shippingCost: number;
  total: number;
  discount?: number;
  shippingZone: 'inside_dhaka' | 'outside_dhaka';
}

const OrderSuccess = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const orderNumber = searchParams.get('order');
  const [orderData, setOrderData] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!orderNumber) {
      navigate('/', { replace: true });
      return;
    }

    // Try to load from sessionStorage first (set during checkout)
    const cached = sessionStorage.getItem(`order_success_${orderNumber}`);
    if (cached) {
      try {
        setOrderData(JSON.parse(cached));
        setLoading(false);
        sessionStorage.removeItem(`order_success_${orderNumber}`);
        return;
      } catch {}
    }

    // Fallback: fetch from database (for direct URL access / refresh)
    const fetchOrder = async () => {
      try {
        const { data: order } = await supabase
          .from('orders')
          .select('*, order_items(*)')
          .eq('order_number', orderNumber)
          .single();

        if (order) {
          setOrderData({
            orderNumber: order.order_number,
            customerName: order.customer_name,
            customerPhone: order.customer_phone,
            customerAddress: order.customer_address,
            items: (order.order_items || []).map((item: any) => ({
              productName: item.product_name,
              size: item.size || '',
              quantity: item.quantity,
              price: item.product_price,
            })),
            subtotal: order.subtotal,
            shippingCost: order.shipping_cost,
            total: order.total,
            discount: Number(order.discount_amount) || 0,
            shippingZone: order.shipping_zone as 'inside_dhaka' | 'outside_dhaka',
          });
        }
      } catch {}
      setLoading(false);
    };

    fetchOrder();
  }, [orderNumber, navigate]);

  if (loading) {
    return (
      <Layout>
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        </div>
      </Layout>
    );
  }

  if (!orderData) {
    return (
      <Layout>
        <div className="flex min-h-[60vh] items-center justify-center text-muted-foreground">
          অর্ডার খুঁজে পাওয়া যায়নি।
        </div>
      </Layout>
    );
  }

  return (
    <Layout hideMobileNav>
      <OrderSuccessView
        orderNumber={orderData.orderNumber}
        customerName={orderData.customerName}
        customerPhone={orderData.customerPhone}
        customerAddress={orderData.customerAddress}
        items={orderData.items}
        subtotal={orderData.subtotal}
        shippingCost={orderData.shippingCost}
        total={orderData.total}
        discount={orderData.discount}
        shippingZone={orderData.shippingZone}
      />
    </Layout>
  );
};

export default OrderSuccess;
