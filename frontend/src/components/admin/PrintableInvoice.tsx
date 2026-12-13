import { forwardRef, useEffect, useRef } from 'react';
import { format } from 'date-fns';
import { Order } from '@/types/database';
import JsBarcode from 'jsbarcode';
import { customerOrderNote } from '@/lib/orderNotes';

interface OrderItemWithImage {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  product_price: number;
  size: string;
  color: string | null;
  quantity: number;
  total: number;
  created_at: string;
  product_image?: string | null;
}

interface PrintableInvoiceProps {
  order: Order;
  orderItems: OrderItemWithImage[];
  siteInfo?: {
    name_en: string;
    phone: string;
    email: string;
    address: string;
    logo_url?: string;
  };
  courierName?: string;
}

const PrintableInvoice = forwardRef<HTMLDivElement, PrintableInvoiceProps>(
  ({ order, orderItems, siteInfo, courierName }, ref) => {
    const customerNote = customerOrderNote(order.notes);
    const barcodeRef = useRef<SVGSVGElement>(null);

    useEffect(() => {
      if (barcodeRef.current) {
        try {
          JsBarcode(barcodeRef.current, order.order_number, {
            format: 'CODE128',
            width: 1.5,
            height: 40,
            displayValue: true,
            textMargin: 2,
            fontSize: 10,
            margin: 0,
          });
        } catch {
          // fallback: just show text
        }
      }
    }, [order.order_number]);

    const storeName = siteInfo?.name_en || 'Aziz Bazar';
    const advanceAmount = order.advance_payment_amount || 0;
    const discountAmount = order.discount_amount || 0;

    const money = (v: number | string | null | undefined) =>
      `৳${Number(v || 0).toLocaleString('en-US')}`;
    const cell: React.CSSProperties = { padding: '8px 10px', borderBottom: '1px solid #e5e7eb', verticalAlign: 'middle', wordBreak: 'break-word' };
    const th: React.CSSProperties = { padding: '8px 10px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, color: '#374151', background: '#f3f4f6', borderBottom: '1px solid #d1d5db' };
    const row = (label: string, value: string, strong = false) => (
      <tr>
        <td style={{ padding: '5px 10px', color: strong ? '#fff' : '#4b5563', fontWeight: strong ? 700 : 500 }}>{label}</td>
        <td style={{ padding: '5px 10px', textAlign: 'right', fontWeight: 700, color: strong ? '#fff' : '#111827', whiteSpace: 'nowrap' }}>{value}</td>
      </tr>
    );

    return (
      <div ref={ref} className="print-invoice" style={{ background: '#fff', color: '#111827', padding: 28, maxWidth: 800, margin: '0 auto', fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif', fontSize: 13, lineHeight: 1.45 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, paddingBottom: 16, borderBottom: '2px solid #111827' }}>
          <div style={{ minWidth: 0, maxWidth: '60%' }}>
            {siteInfo?.logo_url ? (
              <img src={siteInfo.logo_url} alt={storeName} style={{ height: 48, width: 'auto', maxWidth: 240, objectFit: 'contain', display: 'block' }} />
            ) : (
              <div style={{ fontSize: 22, fontWeight: 800 }}>{storeName}</div>
            )}
            <div style={{ marginTop: 8, fontSize: 12, color: '#4b5563' }}>
              {siteInfo?.address && <div style={{ whiteSpace: 'pre-line' }}>{siteInfo.address.replace(/\s*\n\s*/g, ', ')}</div>}
              {siteInfo?.phone && <div style={{ marginTop: 2 }}>Phone: {siteInfo.phone}</div>}
            </div>
          </div>
          <div style={{ flexShrink: 0, textAlign: 'right' }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 2, color: '#6b7280', marginBottom: 4 }}>INVOICE</div>
            <svg ref={barcodeRef} style={{ display: 'block', marginLeft: 'auto', maxWidth: 200 }} />
            <div style={{ fontSize: 11, color: '#4b5563', marginTop: 4 }}>
              Date: <b style={{ color: '#111827' }}>{format(new Date(order.created_at), 'dd MMM yyyy')}</b>
            </div>
          </div>
        </div>

        {/* Customer */}
        <div style={{ marginTop: 16, padding: '12px 14px', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 6 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: '#6b7280', marginBottom: 6 }}>BILL TO</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{order.customer_name}</div>
          <div style={{ color: '#374151' }}>{order.customer_phone}</div>
          <div style={{ color: '#374151', wordBreak: 'break-word' }}>{order.customer_address}</div>
        </div>

        {/* Items */}
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', marginTop: 16, border: '1px solid #d1d5db' }}>
          <colgroup>
            <col style={{ width: '10%' }} /><col style={{ width: '46%' }} /><col style={{ width: '15%' }} /><col style={{ width: '11%' }} /><col style={{ width: '18%' }} />
          </colgroup>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left' }}>Image</th>
              <th style={{ ...th, textAlign: 'left' }}>Product</th>
              <th style={{ ...th, textAlign: 'right' }}>Price</th>
              <th style={{ ...th, textAlign: 'center' }}>Qty</th>
              <th style={{ ...th, textAlign: 'right' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {orderItems.map((item) => (
              <tr key={item.id}>
                <td style={cell}>
                  {item.product_image ? (
                    <img src={item.product_image} alt={item.product_name} style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 4, display: 'block' }} />
                  ) : (
                    <div style={{ width: 44, height: 44, background: '#f3f4f6', borderRadius: 4 }} />
                  )}
                </td>
                <td style={cell}>
                  <div style={{ fontWeight: 600 }}>{item.product_name}</div>
                  {(item.size || item.color) && (
                    <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>{[item.size, item.color].filter(Boolean).join(' · ')}</div>
                  )}
                </td>
                <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap' }}>{money(item.product_price)}</td>
                <td style={{ ...cell, textAlign: 'center' }}>{item.quantity}</td>
                <td style={{ ...cell, textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>{money(item.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Summary */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <table style={{ width: 280, borderCollapse: 'collapse', border: '1px solid #e5e7eb' }}>
            <tbody>
              {row('Subtotal', money(order.subtotal))}
              {row('Delivery', money(order.shipping_cost))}
              {discountAmount > 0 && row('Discount', `- ${money(discountAmount)}`)}
              {advanceAmount > 0 && row('Advance Paid', `- ${money(advanceAmount)}`)}
            </tbody>
            <tbody>
              <tr style={{ background: '#f3f4f6', borderTop: '2px solid #111827' }}>
                <td style={{ padding: '8px 10px', color: '#111827', fontWeight: 800, fontSize: 14 }}>Condition (COD)</td>
                <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, fontSize: 16, color: '#111827', whiteSpace: 'nowrap' }}>
                  {money(order.total)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {customerNote && (
          <div style={{ marginTop: 16, borderLeft: '3px solid #d1d5db', padding: '4px 10px' }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280' }}>CUSTOMER NOTE</div>
            <div style={{ color: '#374151' }}>{customerNote}</div>
          </div>
        )}

        {(order.consignment_id || order.tracking_code) && (
          <div style={{ marginTop: 16, border: '2px dashed #111827', borderRadius: 6, padding: '10px 14px', display: 'flex', flexWrap: 'wrap', gap: '6px 24px', alignItems: 'baseline' }}>
            {order.consignment_id && <div><span style={{ fontSize: 11, color: '#6b7280' }}>PARCEL ID </span><b style={{ fontSize: 16 }}>{order.consignment_id}</b></div>}
            {order.tracking_code && <div style={{ wordBreak: 'break-all' }}><span style={{ fontSize: 11, color: '#6b7280' }}>TRACKING </span><b>{order.tracking_code}</b></div>}
            {courierName && <div><span style={{ fontSize: 11, color: '#6b7280' }}>COURIER </span><b>{courierName}</b></div>}
          </div>
        )}

        <div style={{ marginTop: 24, paddingTop: 10, borderTop: '1px solid #e5e7eb', textAlign: 'center', fontSize: 12, color: '#6b7280' }}>
          Thank you for shopping with {storeName}!
        </div>
      </div>
    );
  }
);

PrintableInvoice.displayName = 'PrintableInvoice';

export default PrintableInvoice;
