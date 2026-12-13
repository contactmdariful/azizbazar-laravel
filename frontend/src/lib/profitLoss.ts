// Single profit/loss formula used by every report.
// Rules: profit counts only after delivery; customer delivery fee is not profit
// (it offsets the courier charge); free delivery means we pay the courier;
// refused/returned parcels cost delivery + return charges; damaged/missing
// returned items lose their cost price.

export interface CourierRates {
  inside_dhaka_delivery: number;
  outside_dhaka_delivery: number;
  inside_dhaka_return: number;
  outside_dhaka_return: number;
}

export const DEFAULT_COURIER_RATES: CourierRates = {
  inside_dhaka_delivery: 60,
  outside_dhaka_delivery: 110,
  inside_dhaka_return: 60,
  outside_dhaka_return: 110,
};

export interface PnlOrderItem {
  id?: string;
  quantity?: number | null;
  product_price?: number | null;
  cost_price?: number | null;
  products?: { cost_price?: number | null } | null;
}

export interface PnlReturnItem {
  order_item_id?: string | null;
  damaged_qty?: number | null;
  missing_qty?: number | null;
}

export interface PnlOrder {
  status?: string | null;
  shipping_cost?: number | null;
  discount_amount?: number | null;
  shipping_zone?: string | null;
  courier_status?: string | null;
  return_status?: string | null;
  picked_up_at?: string | null;
  tracking_code?: string | null;
  courier_delivery_charge?: number | null;
  courier_return_charge?: number | null;
  order_items?: PnlOrderItem[] | null;
  order_returns?: { order_return_items?: PnlReturnItem[] | null }[] | null;
}

export type PnlOutcome = 'delivered' | 'returned' | 'cancelled_before_pickup' | 'pending' | 'ignored';

export interface OrderPnl {
  outcome: PnlOutcome;
  productRevenue: number;
  discount: number;
  costOfGoods: number;
  productProfit: number;
  customerDelivery: number;
  courierDelivery: number;
  courierReturn: number;
  deliveryNet: number; // customer paid − courier delivery (delivered orders)
  freeDeliveryCost: number; // courier charge we paid on free-delivery orders
  returnLoss: number; // courier costs lost on returned parcels (net of fee collected)
  damageLoss: number;
  netProfit: number; // realised; 0 for pending
  pendingProfit: number; // expected, not yet realised
  estimated: boolean; // courier charge was estimated
}

const n = (v: unknown) => Number(v ?? 0) || 0;
// Older orders saved cost 0; fall back to the product's current cost price.
export const itemCost = (i: PnlOrderItem) => n(i.cost_price) || n(i.products?.cost_price);

function wentToCourier(o: PnlOrder) {
  return !!(o.picked_up_at || (o.return_status && o.return_status !== 'none') ||
    ['return_initiated', 'return_in_transit', 'returned_to_merchant', 'partial_delivered', 'delivery_pending', 'in_transit', 'picked_up', 'out_for_delivery'].includes(o.courier_status ?? ''));
}

export function classifyOrder(o: PnlOrder): PnlOutcome {
  const s = o.status ?? '';
  if (s === 'delivered') return 'delivered';
  if (s === 'returned') return 'returned';
  if (s === 'cancelled') return wentToCourier(o) ? 'returned' : 'cancelled_before_pickup';
  if (['pending', 'confirmed', 'processing', 'shipped'].includes(s)) return 'pending';
  return 'ignored';
}

export function computeOrderPnl(o: PnlOrder, rates: CourierRates = DEFAULT_COURIER_RATES): OrderPnl {
  const outside = o.shipping_zone === 'outside_dhaka';
  const items = o.order_items ?? [];
  const productRevenue = items.reduce((s, i) => s + n(i.product_price) * (n(i.quantity) || 1), 0);
  const costOfGoods = items.reduce((s, i) => s + itemCost(i) * (n(i.quantity) || 1), 0);
  const discount = n(o.discount_amount);
  const productProfit = productRevenue - discount - costOfGoods;
  const customerDelivery = n(o.shipping_cost);
  const estimated = o.courier_delivery_charge == null;
  const courierDelivery = o.courier_delivery_charge != null ? n(o.courier_delivery_charge)
    : outside ? rates.outside_dhaka_delivery : rates.inside_dhaka_delivery;
  const courierReturnRaw = o.courier_return_charge != null ? n(o.courier_return_charge)
    : outside ? rates.outside_dhaka_return : rates.inside_dhaka_return;

  const costById = new Map(items.map((i) => [i.id, itemCost(i)]));
  const damageLoss = (o.order_returns ?? []).flatMap((r) => r.order_return_items ?? [])
    .reduce((s, ri) => s + (n(ri.damaged_qty) + n(ri.missing_qty)) * (costById.get(ri.order_item_id ?? undefined) ?? 0), 0);

  const outcome = classifyOrder(o);
  const base: OrderPnl = {
    outcome, productRevenue, discount, costOfGoods, productProfit, customerDelivery,
    courierDelivery: 0, courierReturn: 0, deliveryNet: 0, freeDeliveryCost: 0,
    returnLoss: 0, damageLoss: 0, netProfit: 0, pendingProfit: 0, estimated: false,
  };

  if (outcome === 'delivered') {
    const free = customerDelivery <= 0;
    const deliveryNet = free ? 0 : customerDelivery - courierDelivery;
    const freeDeliveryCost = free ? courierDelivery : 0;
    return { ...base, courierDelivery, deliveryNet, freeDeliveryCost, estimated,
      netProfit: productProfit + deliveryNet - freeDeliveryCost };
  }
  if (outcome === 'returned') {
    // Fee collected from the customer on a paid-delivery return offsets courier costs.
    const feeCollected = o.courier_status === 'partial_delivered' ? customerDelivery : 0;
    const returnLoss = courierDelivery + courierReturnRaw - feeCollected;
    return { ...base, courierDelivery, courierReturn: courierReturnRaw, returnLoss, damageLoss,
      estimated: estimated || o.courier_return_charge == null,
      netProfit: -returnLoss - damageLoss };
  }
  if (outcome === 'pending') {
    const free = customerDelivery <= 0;
    return { ...base, pendingProfit: productProfit + (free ? -courierDelivery : customerDelivery - courierDelivery) };
  }
  return base;
}

export interface PnlSummary {
  deliveredCount: number;
  returnedCount: number;
  pendingCount: number;
  productRevenue: number;
  discount: number;
  costOfGoods: number;
  productProfit: number;
  customerDelivery: number;
  courierDelivery: number;
  deliveryNet: number;
  freeDeliveryCost: number;
  returnLoss: number;
  damageLoss: number;
  netOrderProfit: number;
  pendingProfit: number;
  estimatedCount: number;
}

export function summarizePnl(orders: PnlOrder[], rates: CourierRates = DEFAULT_COURIER_RATES): PnlSummary {
  const s: PnlSummary = { deliveredCount: 0, returnedCount: 0, pendingCount: 0, productRevenue: 0, discount: 0,
    costOfGoods: 0, productProfit: 0, customerDelivery: 0, courierDelivery: 0, deliveryNet: 0, freeDeliveryCost: 0,
    returnLoss: 0, damageLoss: 0, netOrderProfit: 0, pendingProfit: 0, estimatedCount: 0 };
  for (const o of orders) {
    const p = computeOrderPnl(o, rates);
    if (p.estimated) s.estimatedCount++;
    if (p.outcome === 'delivered') {
      s.deliveredCount++;
      s.productRevenue += p.productRevenue; s.discount += p.discount; s.costOfGoods += p.costOfGoods;
      s.productProfit += p.productProfit; s.customerDelivery += p.customerDelivery;
      s.courierDelivery += p.courierDelivery; s.deliveryNet += p.deliveryNet; s.freeDeliveryCost += p.freeDeliveryCost;
    } else if (p.outcome === 'returned') {
      s.returnedCount++; s.returnLoss += p.returnLoss; s.damageLoss += p.damageLoss;
    } else if (p.outcome === 'pending') {
      s.pendingCount++; s.pendingProfit += p.pendingProfit;
    }
    s.netOrderProfit += p.netProfit;
  }
  return s;
}

export const PNL_ORDER_SELECT =
  'id, status, created_at, shipping_cost, discount_amount, shipping_zone, courier_status, return_status, picked_up_at, tracking_code, courier_delivery_charge, courier_return_charge, order_items(id, quantity, product_price, cost_price, products:product_id(cost_price)), order_returns(order_return_items(order_item_id, damaged_qty, missing_qty))';

export function parseCourierRates(v: unknown): CourierRates {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const pick = (k: keyof CourierRates) => (Number.isFinite(Number(o[k])) && o[k] != null ? Number(o[k]) : DEFAULT_COURIER_RATES[k]);
  return { inside_dhaka_delivery: pick('inside_dhaka_delivery'), outside_dhaka_delivery: pick('outside_dhaka_delivery'),
    inside_dhaka_return: pick('inside_dhaka_return'), outside_dhaka_return: pick('outside_dhaka_return') };
}
