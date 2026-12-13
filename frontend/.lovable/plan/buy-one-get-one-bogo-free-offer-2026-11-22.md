# Buy One Get One (BOGO) Free Offer

## What you get
- **Admin product form:** a "Buy 1 Get 1 Free" switch. Turn it on, then choose the free product (any active product, or the same product) and an optional end date.
- **Product page (phone and computer):** an eye-catching offer box under the price:
  - "১টি কিনলে ১টি ফ্রি" badge with soft animation (orange/blue theme).
  - Free product's photo and name.
  - Price comparison: "দুটোর মোট দাম ৳X" (crossed), "আপনি দিচ্ছেন ৳Y", "সাশ্রয় ৳Z".
- **Product cards (shop/home):** a small "Buy 1 Get 1" badge next to existing offer badges.
- **Cart and checkout:** the free product shows as its own line at ৳0 with a "ফ্রি" tag; it follows the paid quantity (buy 2 → get 2 free). Order summary shows total saving.
- **Admin order view, invoice and courier:** the free item appears at ৳0 so it gets packed and shipped.

## Rules
- Free item price is always ৳0; customer pays only the main product.
- Free quantity = paid quantity.
- Offer stops automatically after the end date or if the free product is out of stock/inactive.
- Profit report counts the free item's cost as our cost (like free delivery).
- Stock is reduced for the free item too.

## Technical details
- Migration: products add `bogo_enabled boolean default false`, `bogo_free_product_id uuid null` (FK products), `bogo_ends_at timestamptz null`; order_items add `is_free_gift boolean default false`, `gift_for_item_id uuid null`.
- Shared pure helper `src/lib/bogo.ts` (active check, comparison values, cart line expansion) used by ProductDetail, ProductCard, CheckoutModal and Checkout.
- New `BogoOfferBox` component + badge in ProductOfferBadges.
- Order creation recalculates the free line server-side from the current product (no trusting client price).
- profitLoss.ts includes free item cost_price.
- Tests: free price 0, quantity matches, expired offer inactive, savings math.
