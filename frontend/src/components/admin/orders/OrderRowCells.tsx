import { useState } from 'react';
import { AlertCircle, Check, CheckCircle2, ChevronDown, Copy, Facebook, LayoutTemplate, MessageCircle, Package, Phone, Repeat, Send, Store, Truck, UserCheck, StickyNote } from 'lucide-react';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { allowedNextStatuses, hasPickupEvidence, operationalStage } from '@/lib/orderLifecycle';
import LifecycleBadges from '@/components/admin/lifecycle/LifecycleBadges';
import { formatMoneyTk, type OrderMoney } from '@/components/admin/orders/OrderMoneyBreakdown';
import type { OrderStatus } from '@/types/database';

export type RowItem = { id: string; product_name: string; size?: string | null; color?: string | null; quantity: number; image_url?: string | null };
export type CustomerCounts = { orders: number; delivered: number; failed: number };
export type RatingRow = { total_deliveries: number; successful_deliveries: number; failed_deliveries: number; rating: number };

/** A number that dials on tap, with Zabely's green call button. */
export function PhoneLink({ phone }: { phone: string | null | undefined }) {
  if (!phone) return null;
  return (
    <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} onClick={(e) => e.stopPropagation()} aria-label={`Call ${phone}`}
      className="inline-flex items-center gap-1.5 font-semibold text-foreground underline-offset-2 hover:underline">
      <span>{phone}</span>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"><Phone className="h-3.5 w-3.5" /></span>
    </a>
  );
}

/** Where the order came from, from what was saved with it: a Facebook click and/or a landing page. */
export function SourceBadges({ fromFacebook, fromLanding }: { fromFacebook?: boolean; fromLanding?: boolean }) {
  return (
    <>
      {fromLanding && (
        <span title="Placed on a landing page" aria-label="Placed on a landing page" className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
          <LayoutTemplate className="h-3 w-3" />
        </span>
      )}
      {fromFacebook && (
        <span title="Came through a Facebook link" aria-label="Came through a Facebook link" className="inline-flex h-5 items-center rounded-md bg-blue-600 px-1.5 text-white">
          <Facebook className="h-3 w-3" />
        </span>
      )}
    </>
  );
}

function ProductLine({ item }: { item: RowItem }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      {item.image_url
        ? <img src={item.image_url} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded object-cover" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
        : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-muted"><Package className="h-4 w-4 text-muted-foreground" /></div>}
      <div className="min-w-0 text-sm">
        <p className="line-clamp-2 break-words font-medium">{item.product_name}</p>
        <p className="text-xs text-muted-foreground">{[item.size, item.color].filter(Boolean).join(' · ')}{(item.size || item.color) && ' · '}Qty {item.quantity}</p>
      </div>
    </div>
  );
}

export function ProductCell({ items }: { items?: RowItem[] }) {
  if (!items?.length) return <span className="text-xs text-muted-foreground">No saved product details</span>;
  return (
    <div className="min-w-[150px] max-w-[230px] space-y-1">
      <ProductLine item={items[0]} />
      {items.length > 1 && (
        <Popover>
          <PopoverTrigger asChild><Button variant="link" size="sm" className="h-7 px-0 text-xs" aria-label={`View all ${items.length} products`}>+{items.length - 1} more</Button></PopoverTrigger>
          <PopoverContent className="max-h-80 w-80 space-y-3 overflow-y-auto" align="start">
            <p className="text-sm font-semibold">Order products ({items.length})</p>
            {items.map((i) => <ProductLine key={i.id} item={i} />)}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

export interface CustomerCellProps {
  order: {
    status: string; customer_name: string; customer_phone: string; customer_address?: string | null; shipping_zone: string;
    reseller_id?: string | null; reseller_business_name?: string | null; reseller_phone?: string | null; reseller_profit?: number | string | null;
    order_source?: string | null; source_site?: string | null; external_number?: string | null; reseller_customer_paid?: number | string | null; total?: number | string | null;
    courier_source?: string | null; courier_self_booked?: boolean | number | null; external_courier?: string | null; consignment_id?: string | null; customer_history?: CustomerCounts | null;
    latest_courier_note?: string | null; latest_courier_note_source?: string | null; courier_message?: string | null;
  };
  rating?: RatingRow;
  ratingLabel: string;
  onRating: () => void;
  onOpen: () => void;
}

/** Customer details. The reseller of an order is shown in the Order column (ResellerInfo). */
export function CustomerCell({ order, rating, ratingLabel, onRating, onOpen }: CustomerCellProps) {
  const history = order.customer_history;
  const earlier = history ? history.orders - 1 : 0;
  const delivered = history ? history.delivered - (order.status === 'delivered' ? 1 : 0) : 0;
  const failed = history ? history.failed - (order.status === 'cancelled' || order.status === 'returned' ? 1 : 0) : 0;
  const hasRating = !!rating && rating.total_deliveries > 0;
  return (
    <div className="min-w-[180px] max-w-[230px] space-y-1">
      <button type="button" onClick={onOpen} className="break-words text-left font-medium hover:text-primary hover:underline">{order.customer_name}</button>
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <PhoneLink phone={order.customer_phone} />
        <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-normal capitalize">{order.shipping_zone.replace('_', ' ')}</Badge>
      </div>
      <Button variant="outline" size="sm" onClick={onRating}
        className={cn('h-auto min-h-7 px-2 py-0.5 text-xs', hasRating && (rating.rating >= 80 ? 'border-green-200 bg-green-50 text-green-800' : rating.rating >= 50 ? 'border-yellow-200 bg-yellow-50 text-yellow-800' : 'border-red-200 bg-red-50 text-red-800'))}>
        {hasRating ? `${rating.rating}% success` : ratingLabel}
      </Button>
      {hasRating && <p className="text-xs text-muted-foreground">{rating.total_deliveries} total · {rating.successful_deliveries} delivered · {rating.failed_deliveries} failed</p>}
      {earlier > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800 dark:bg-violet-900/40 dark:text-violet-200"
          title={`Other orders by this customer: ${earlier}; delivered ${delivered}, cancelled/returned ${failed}`}>
          <Repeat className="h-3 w-3" />Returning customer · {earlier} {earlier === 1 ? 'order' : 'orders'}{delivered > 0 ? ` · ✓${delivered}` : ''}{failed > 0 ? ` · ✗${failed}` : ''}
        </span>
      )}
      {order.customer_address && <p className="truncate text-xs text-muted-foreground" title={order.customer_address}>{order.customer_address}</p>}
      {/* The rider's own message is already shown with the status, so it is not repeated here. */}
      {order.latest_courier_note && order.latest_courier_note !== order.courier_message && (
        <div data-testid="order-note" className="rounded-md border border-amber-300 border-l-4 border-l-amber-500 bg-amber-50 px-2 py-1.5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            <StickyNote className="h-3 w-3 shrink-0" />{order.latest_courier_note_source?.startsWith('reseller') ? 'Reseller note' : 'Note'}
          </p>
          <p className="line-clamp-4 break-words text-sm font-medium leading-snug" title={order.latest_courier_note}>{order.latest_courier_note}</p>
        </div>
      )}
    </div>
  );
}

export function ResellerInfo({ order }: { order: CustomerCellProps['order'] }) {
  return (
    <div data-testid="order-reseller" className="space-y-0.5 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200">
      <p className="flex items-start gap-1 font-medium"><Store className="mt-0.5 h-3 w-3 shrink-0" /><span className="break-words">Reseller{order.reseller_business_name ? `: ${order.reseller_business_name}` : ''}</span></p>
      {order.reseller_phone && <PhoneLink phone={order.reseller_phone} />}
      {Number(order.reseller_profit) > 0 && <p>Reseller profit: {formatMoneyTk(Number(order.reseller_profit))}</p>}
      {['api', 'shopify', 'csv'].includes(order.order_source ?? '') && (
        <p className="font-medium text-violet-800 dark:text-violet-300">{order.order_source === 'shopify' ? 'Shopify' : order.order_source === 'csv' ? 'File import' : 'Website'}{order.source_site ? ` · ${order.source_site}` : ''}{order.external_number ? ` #${order.external_number}` : ''}</p>
      )}
      {Number(order.reseller_customer_paid) > 0 && (
        <p className="font-medium text-emerald-800 dark:text-emerald-300">Customer paid the reseller  {formatMoneyTk(Number(order.reseller_customer_paid))} · courier collects {formatMoneyTk(Math.max(0, Number(order.total || 0) - Number(order.reseller_customer_paid)))}</p>
      )}
      {order.courier_self_booked ? (
        <p className="font-medium text-amber-700 dark:text-amber-400">Booked by reseller · <span className="capitalize">{order.external_courier}</span> <span className="font-mono">{order.consignment_id}</span> · hand over, do not book</p>
      ) : order.courier_source === 'reseller' && (
        <p className="font-medium text-amber-700 dark:text-amber-400" title="This order ships under the reseller's own courier account, not Aziz Bazar's — do not create an Aziz Bazar consignment for it.">White-label courier</p>
      )}
    </div>
  );
}

function Line({ label, value, minus, className }: { label: string; value: string; minus?: boolean; className?: string }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3', className)}>
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{minus ? '−' : ''}{value}</span>
    </div>
  );
}

const ADVANCE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Advance due', cls: 'text-orange-700 dark:text-orange-400' },
  paid: { label: 'Advance paid', cls: 'text-emerald-700 dark:text-emerald-400' },
  failed: { label: 'Advance failed', cls: 'text-red-600' },
};

export function MoneyCell({ order, money }: { order: { total: number | string; discount_amount?: number | string | null; advance_payment_status: string; advance_payment_amount?: number | string | null }; money?: OrderMoney | null }) {
  const advance = ADVANCE[order.advance_payment_status];
  const discount = Number(order.discount_amount || 0);
  return (
    <div className="w-[140px] space-y-0.5 text-xs">
      <div className="text-sm font-semibold tabular-nums">{formatMoneyTk(Number(order.total))}</div>
      {/* money.items is after the discount; show the goods price so the lines above add up to the total. */}
      {money && <Line label="Items" value={formatMoneyTk(money.items + discount)} />}
      {money && <Line label="Delivery" value={money.delivery > 0 ? formatMoneyTk(money.delivery) : 'Free'} />}
      {discount > 0 && <Line label="Discount" value={formatMoneyTk(discount)} minus />}
      {advance && <Line label={advance.label} value={formatMoneyTk(Number(order.advance_payment_amount || 0))} className={cn('font-medium', advance.cls)} />}
      {money && (
        <div className="mt-1 space-y-0.5 border-t pt-1">
          {money.cost > 0 && <Line label="Cost" value={formatMoneyTk(money.cost)} minus />}
          {money.courier > 0 && <Line label={money.courier_estimated ? 'Courier*' : 'Courier'} value={formatMoneyTk(money.courier)} minus />}
          {money.cod_fee > 0 && <Line label="COD fee*" value={formatMoneyTk(money.cod_fee)} minus />}
          {(money.reseller ?? 0) > 0 && <Line label="Reseller" value={formatMoneyTk(money.reseller ?? 0)} minus />}
          {money.profit !== null && (
            <div className={cn('flex items-baseline justify-between gap-3 font-semibold', money.profit < 0 ? 'text-red-600' : 'text-emerald-600')}>
              <span>{money.expected ? 'Exp. profit' : 'Profit'}</span>
              <span className="tabular-nums">{money.profit < 0 ? '−' : ''}{formatMoneyTk(Math.abs(money.profit))}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface StatusCellOrder {
  id: string; order_number: string; status: OrderStatus; consignment_id?: string | null; tracking_code?: string | null;
  fulfillment_status?: string | null; pickup_status?: string | null; pickup_source?: string | null; pickup_verified?: boolean;
  courier_status?: string | null; courier_status_raw?: string | null; courier_status_at?: string | null; return_status?: string | null;
  has_open_exception?: boolean | null; courier_last_sync_at?: string | null; label_created_at?: string | null; updated_at?: string | null;
  cancel_reason?: string | null; latest_courier_note?: string | null; courier_message?: string | null;
}

/** What the order is waiting for, in Zabely's words. */
export function nextStep(o: StatusCellOrder): { who: 'staff' | 'courier'; text: string } | null {
  if (o.status === 'pending') return { who: 'staff', text: 'Needs confirmation call' };
  if (o.status === 'confirmed') return o.consignment_id ? { who: 'courier', text: 'Awaiting courier pickup update' } : { who: 'staff', text: 'Ready to book courier' };
  if (o.status === 'shipped') return { who: 'courier', text: hasPickupEvidence(o) ? 'Awaiting courier delivery update' : 'Awaiting courier pickup update' };
  if (o.status === 'returned' && o.return_status !== 'inspected') return { who: 'staff', text: 'Return needs inspection' };
  return null;
}

const when = (value: string) => format(new Date(value), 'dd MMM, hh:mm a');

export function ConsignmentLine({ id, tracking }: { id: string; tracking?: string | null }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(id); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs">
      <span className="text-muted-foreground">CID</span>
      <button type="button" onClick={copy} title="Copy consignment ID" className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono font-semibold hover:bg-muted/70">
        {id}{copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3 opacity-60" />}
      </button>
      {tracking && tracking !== id && <span className="break-all font-mono text-muted-foreground" title="Tracking code">{tracking}</span>}
    </div>
  );
}

export type PurchaseTracking = { purchase_sent_at?: string | null; purchase_response?: { error?: { message?: string } | null; skipped?: unknown } | null };

export function PurchaseLine({ status, tracking, onOpen }: { status: string; tracking?: PurchaseTracking; onOpen: (e: React.MouseEvent) => void }) {
  const sent = !!tracking?.purchase_sent_at;
  const failed = sent && !!tracking?.purchase_response?.error;
  const eligible = ['confirmed', 'shipped', 'delivered'].includes(status);
  const label = failed ? 'Failed' : sent ? 'Sent' : !eligible ? 'Not a purchase yet' : tracking?.purchase_response?.skipped ? 'Not sent (৳0)' : 'Not sent';
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
      <button type="button" onClick={onOpen} title={failed ? tracking?.purchase_response?.error?.message : sent ? `Purchase sent ${when(tracking!.purchase_sent_at!)}` : 'Meta Purchase history'}
        className={cn('inline-flex items-center gap-1 hover:underline', failed && 'text-destructive')}>
        {sent && !failed ? <CheckCircle2 className="h-3 w-3 text-emerald-600" /> : <AlertCircle className="h-3 w-3" />}Purchase: {label}
      </button>
      {eligible && (!sent || failed) && (
        <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={onOpen}><Send className="mr-1 h-3 w-3" />{failed ? 'Resend' : 'Send'}</Button>
      )}
    </div>
  );
}

export function StatusCell({ order, labels, colors, onChange }: {
  order: StatusCellOrder; labels: Record<OrderStatus, string>; colors: Record<OrderStatus, string>; onChange: (status: OrderStatus) => void;
}) {
  const next = allowedNextStatuses(order).filter((s) => s !== order.status) as OrderStatus[];
  const label = order.status === 'shipped' ? operationalStage(order).label : labels[order.status];
  const hint = nextStep(order);
  const booked = !!order.consignment_id && ['confirmed', 'shipped'].includes(order.status);
  return (
    <div className="flex min-w-[9rem] flex-col gap-1">
      <div className="flex items-center gap-1">
        <Badge variant="outline" className={cn('whitespace-nowrap text-xs font-medium', colors[order.status])} aria-label={`Order status: ${label}`}>{label}</Badge>
        {next.length > 0 && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 px-1.5" aria-label={`Change status of order ${order.order_number}`}><ChevronDown className="h-3.5 w-3.5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuLabel className="text-xs text-muted-foreground">Next steps</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {next.map((s) => (
                <DropdownMenuItem key={s} onSelect={() => onChange(s)} className={cn((s === 'cancelled' || s === 'returned') && 'text-destructive focus:text-destructive')}>{labels[s]}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <LifecycleBadges order={order} compact />
      {order.status === 'cancelled' && order.cancel_reason && <span className="rounded bg-red-50 px-1.5 py-1 text-[11px] text-red-700">Reason: {order.cancel_reason.replace(/_/g, ' ')}</span>}
      {booked && (
        <div className="space-y-0.5 text-xs text-muted-foreground">
          {order.label_created_at && <p>Booked: {when(order.label_created_at)}</p>}
          {order.courier_status_raw && <p>Courier: {order.courier_status_raw}</p>}
          {order.courier_status_at && <p>Saved update: {when(order.courier_status_at)}</p>}
        </div>
      )}
      {order.courier_message && ['confirmed', 'shipped'].includes(order.status) && (
        <p className="flex items-start gap-1 text-xs" data-testid="rider-note"><MessageCircle className="mt-0.5 h-3 w-3 shrink-0" /><span className="break-words">{order.courier_message}</span></p>
      )}
      {hint && (
        <span className={cn('flex items-center gap-1 text-[11px] leading-tight', hint.who === 'courier' ? 'text-muted-foreground' : 'text-primary')}>
          {hint.who === 'courier' ? <Truck className="h-3 w-3 shrink-0" /> : <UserCheck className="h-3 w-3 shrink-0" />}{hint.text}
        </span>
      )}
    </div>
  );
}
