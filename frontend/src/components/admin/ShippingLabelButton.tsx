import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Tag, Printer, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useSiteInfo } from '@/hooks/useSettings';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Order } from '@/types/database';
import { buildShippingLabelHtml, printShippingLabel } from '@/lib/shippingLabel';

interface Props {
  order: Order;
  compact?: boolean;
}

const ShippingLabelButton = ({ order, compact }: Props) => {
  const [open, setOpen] = useState(false);
  const { data: siteInfo } = useSiteInfo();

  const { data, isLoading } = useQuery({
    queryKey: ['shipping-label', order.id],
    enabled: open,
    queryFn: async () => {
      const [{ data: items }, courier] = await Promise.all([
        supabase.from('order_items').select('product_name, quantity').eq('order_id', order.id),
        order.courier_id
          ? supabase.from('couriers').select('name').eq('id', order.courier_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      return { items: items || [], courierName: (courier.data as any)?.name as string | undefined };
    },
  });

  const html = useMemo(() => {
    if (!data) return '';
    const si: any = siteInfo || {};
    return buildShippingLabelHtml({
      orderNumber: order.order_number,
      customerName: order.customer_name,
      customerPhone: order.customer_phone,
      customerAddress: order.customer_address,
      items: data.items.map((i: any) => ({ name: i.product_name, quantity: i.quantity })),
      subtotal: Number(order.subtotal),
      total: Number(order.total),
      advancePaid: (order.advance_payment_status === 'paid' ? Number(order.advance_payment_amount || 0) : 0) + Number((order as any).reseller_customer_paid || 0),
      consignmentId: order.consignment_id,
      trackingCode: order.tracking_code,
      courierName: data.courierName ?? (order as any).external_courier ?? undefined,
      storeName: si.name_en || 'Aziz Bazar',
      storePhone: si.phone,
      logoUrl: si.header_logo_url || si.logo_url || null,
    });
  }, [data, siteInfo, order]);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className={compact ? 'h-7 px-2 text-xs gap-1' : 'gap-1'}
        onClick={() => setOpen(true)}
        aria-label={`Shipping label for ${order.order_number}`}
      >
        <Tag className={compact ? 'h-3 w-3' : 'h-4 w-4'} />
        Shipping Label
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Shipping Label · 2" × 2.2"</DialogTitle>
          </DialogHeader>
          <div className="flex justify-center rounded-md bg-muted p-4">
            {isLoading || !html ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              // 2in x 2.2in at 96dpi = 192 x 211px, shown at 1.4x for readability
              <div style={{ width: 269, height: 296 }} className="overflow-hidden shadow-md">
                <iframe
                  title="Shipping label preview"
                  srcDoc={html}
                  style={{ width: 192, height: 211, border: 0, transform: 'scale(1.4)', transformOrigin: 'top left' }}
                />
              </div>
            )}
          </div>
          <Button onClick={() => printShippingLabel(html)} disabled={!html} className="gap-2">
            <Printer className="h-4 w-4" /> Print Label
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ShippingLabelButton;
