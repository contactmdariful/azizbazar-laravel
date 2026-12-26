export type AgeSize = '0-1' | '1-2' | '2-3' | '3-4' | '4-5' | '5-6' | '6-8' | '8-10' | '10-12';

export interface ProductSpecification {
  id: string;
  product_id: string;
  spec_key: string;
  spec_value: string;
  sort_order: number;
  created_at: string;
}
export type OrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled' | 'returned' | 'abandoned';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';
export type ShippingZone = 'inside_dhaka' | 'outside_dhaka';
export type AdvancePaymentStatus = 'not_required' | 'pending' | 'paid' | 'failed';
export type CategoryType = 'gender' | 'product_type' | 'season' | 'occasion';

export interface Category {
  id: string;
  name_en: string;
  slug: string;
  type: CategoryType;
  parent_id: string | null;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface Product {
  id: string;
  name_en: string;
  slug: string;
  description_en: string | null;
  price: number;
  cost_price: number | null;
  compare_price: number | null;
  sku: string | null;
  video_url: string | null;
  is_active: boolean;
  is_featured: boolean;
  free_delivery?: boolean;
  brand_id: string | null;
  created_at: string;
  updated_at: string;
  /** Packaging & other cost per piece (staff only). */
  extra_cost?: number | null;
  /** Buy-one-get-one: the free product and until when. */
  bogo_enabled?: boolean;
  bogo_free_product_id?: string | null;
  bogo_ends_at?: string | null;
  /** Zabely product-page extras (saved; the shop does not show them yet). */
  description_html?: string | null;
  short_description?: string | null;
  offer_ends_at?: string | null;
  warranty_text?: string | null;
  warranty_terms?: string | null;
  faqs?: { q: string; a: string }[] | null;
  highlights?: string[] | null;
  quantity_tiers?: { qty: number; price: number }[] | null;
  cross_sell_ids?: string[] | null;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  alt_text: string | null;
  sort_order: number;
  created_at: string;
}


export interface Size {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Color {
  id: string;
  name: string;
  hex_code: string;
  is_active: boolean;
  created_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  size_id: string | null;
  color_id: string | null;
  stock: number;
  sku_suffix: string | null;
  /** Photo for this size/colour (optional). */
  image_url?: string | null;
  created_at: string;
  size?: Size | null;
  color?: Color | null;
}

export interface ProductWithDetails extends Product {
  images: ProductImage[];
  categories: Category[];
  variants?: ProductVariant[];
  specifications?: ProductSpecification[];
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  area: string | null;
  ip_address: string | null;
  risk_score: number;
  is_blocked: boolean;
  block_reason: string | null;
  notes: string | null;
  total_orders: number;
  successful_orders: number;
  cancelled_orders: number;
  is_deleted: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  customer_id: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  shipping_zone: ShippingZone;
  shipping_cost: number;
  subtotal: number;
  total: number;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  notes: string | null;
  admin_notes: string | null;
  risk_score: number;
  is_flagged: boolean;
  courier_id: string | null;
  consignment_id: string | null;
  tracking_code: string | null;
  is_deleted: boolean;
  deleted_at: string | null;
  requires_advance_payment: boolean;
  advance_payment_status: AdvancePaymentStatus;
  advance_payment_amount: number | null;
  payment_transaction_id: string | null;
  discount_amount: number | null;
  discount_note: string | null;
  geo_division?: string | null;
  geo_district?: string | null;
  geo_upazila?: string | null;
  geo_postcode?: string | null;
  geo_confidence?: number | null;
  geo_source?: string | null;
  cancel_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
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
}

export interface Banner {
  id: string;
  title_en: string | null;
  subtitle_en: string | null;
  image_url: string;
  link_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SiteSettings {
  id: string;
  key: string;
  value: Record<string, unknown>;
  updated_at: string;
}

export interface ShippingRates {
  inside_dhaka: number;
  outside_dhaka: number;
}

export interface SiteInfo {
  name_en: string;
  name_bn?: string;
  phone: string;
  email: string;
  address: string;
  logo_url?: string;
  header_logo_url?: string;
  footer_logo_url?: string;
  header_logo_height?: number;
  footer_logo_height?: number;
  favicon_url?: string;
}
