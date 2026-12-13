# Orders: live updates + one combined Orders workspace

## What we found
- Courier webhooks ARE arriving and being saved (26 in the last 3 days, latest a few minutes ago, results "success"/"no_change").
- The problem is the screen: the Orders page never listens for changes. The order list only refreshes when you reload or change a filter, so courier updates look "stuck".
- Pickup batches, Returns and Logistics report are separate pages, so work is split across the menu.

## 1. Real-time Orders page
- Turn on live change feed for orders, order timeline events and courier tracking events (still respecting staff-only access).
- Orders list, queue cards, and an open order's details/timeline refresh automatically within ~1 second when a webhook, sync, or another staff member changes an order.
- Small "Live" dot in the Orders header (green = connected, grey = reconnecting) plus "Last updated hh:mm:ss".
- Short toast when a visible order's courier status changes (e.g. "ORD-…5297 → Delivered").
- Safety net: if live connection drops, fall back to refreshing every 30 seconds.

## 2. Courier webhook audit (repeat-check)
- Re-verify each webhook end to end: log → courier event → order courier/lifecycle fields → order status, using real recent webhook rows.
- Show a "Courier feed" health line in Orders: last webhook received, last failure (if any), with a link to the details.
- Fix any webhook that is stored but did not update the order (e.g. unmatched consignment ID) and flag those as "Needs attention".

## 3. Everything inside Orders
Orders page gets tabs at the top, all in one place:

```text
[ Orders ] [ Pickup batches ] [ Returns & inspection ] [ Reports ]
```
- Each tab is the existing screen moved inside Orders, addressable by URL (e.g. /admin/orders?tab=returns) so links and refresh work.
- Old menu items for Pickups/Returns/Report are removed from the sidebar; old addresses redirect to the matching tab.
- Queue cards stay on the Orders tab; clicking "Awaiting inspection" jumps to the Returns tab, "Ready to ship" offers "Create pickup batch".
- Tab badges show counts (ready to ship, awaiting inspection).

## 4. Friendlier layout
- Clear short help line under each tab explaining the step (Label created ≠ Picked up ≠ Delivered).
- Consistent action buttons, mobile-friendly tabs (scrollable), no change to order data or checkout.

## Technical details
- Migration: `ALTER PUBLICATION supabase_realtime ADD TABLE orders, order_events, courier_tracking_events, order_returns, pickup_batches` (RLS already staff-only).
- One `useOrdersRealtime` hook (useEffect + removeChannel cleanup, unique channel name) invalidating `admin_orders_page`, `order_lifecycle_counts`, order detail and timeline queries, debounced 500 ms.
- Tabs via Radix Tabs + `useSearchParams`; PickupBatches/Returns/LogisticsReport rendered as embedded components; route redirects in App.tsx; sidebar/breadcrumb updated.
- Verify: insert a test courier event via SQL rollback-free path on a real order's webhook replay, confirm UI updates in Playwright where auth allows; run existing tests.
