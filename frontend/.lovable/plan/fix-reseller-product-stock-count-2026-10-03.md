# Fix reseller product stock count

## Confirmed issue
The shown product has three color variants with stock **300 + 400 + 300 = 1,000**. The reseller Products card currently totals the separate size-stock records, but this product has no records there, so it incorrectly displays **Out of stock**.

## Changes
- Make the reseller product catalogue read stock from the same product variants used by Inventory and New Order.
- Sum every variant's available quantity and show the correct total on both the product card and product details.
- Keep ordering behavior unchanged; variant-level availability and quantity limits will continue using the existing stock records.

## Verification
- Confirm this product displays **1,000 in stock** instead of **Out of stock**.
- Check products with one or multiple variants, including genuinely zero-stock products.
- Confirm the catalogue loads without errors on desktop and mobile.
