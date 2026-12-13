import type { ShippingZone } from '@/types/database';

export interface DeliveryProduct {
  id: string;
  free_delivery: boolean;
}

export function qualifiesForFreeDelivery(productIds: string[], products: DeliveryProduct[]): boolean {
  const flags = new Map(products.map(product => [product.id, product.free_delivery]));
  return productIds.length > 0 && productIds.every(id => flags.get(id) === true);
}

export function deliveryCost(zone: ShippingZone | null, rates: Partial<Record<ShippingZone, number>> | undefined, free: boolean): number {
  if (!zone || free) return 0;
  return rates?.[zone] ?? (zone === 'inside_dhaka' ? 60 : 120);
}