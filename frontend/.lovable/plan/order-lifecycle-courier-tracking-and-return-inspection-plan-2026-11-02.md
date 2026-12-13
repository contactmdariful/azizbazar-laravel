# Order Lifecycle, Courier Tracking and Return Inspection — Plan

## What exists today (to reuse, not duplicate)

- **Orders**: one `orders` table (43 live orders: 1 pending, 5 confirmed, 7 shipped, 25 delivered, 5 cancelled) with `order_items` (multi-product, size/color, cost price). Order IDs stay as they are.
- **Status today**: a single `status` field (pending, confirmed, shipped, delivered, cancelled, returned, abandoned). Courier, pickup and return state are all squeezed into it — that is why "Shipping Label" and "Shipped" look the same in your screenshot.
- **Things that depend on `status`**: reseller wallet (credits on delivered, voids on cancelled/returned), Meta Purchase sending, SMS notifications, reports, customer order counts. These must keep working unchanged.
- **Couriers**: Steadfast is the only active courier (API key + webhook secret set). Pathao and RedX code exists but is not configured. Existing pieces: create consignment, live status sync, signed webhook, `webhook_logs`, guarded status mapping that stops late callbacks reopening finished orders.
- **Stock**: lives on `product_variants.stock`, changed directly by checkout, order confirm and order item edits. `stock_adjustments` exists but has 0 rows — **there is no real inventory ledger yet**.
- **Roles/permissions**: `user_roles` (super_admin, admin, manager, support, technical), `permissions` + `role_permissions` + `user_permissions`, `is_staff()` check, `activity_logs`.

## Design decision

Keep `orders.status` as the main order status with its current values, so wallet, Meta, SMS and reports keep working. Add **separate fields** for the new lifecycle instead of a new order system:

```text
orders.status          pending → confirmed → shipped → delivered | cancelled | returned   (unchanged)
orders.fulfillment     ready_to_ship, label_created
orders.pickup_status   none, requested, picked_up (only by staff confirmation or courier "picked" event)
orders.courier_status  picked_up, in_transit, out_for_delivery, delivery_pending, delivered,
                       delivery_failed, customer_refused, return_initiated, return_in_transit,
                       returned_to_merchant, hold, unknown  (+ raw courier text, last sync time)
orders.return_status   none, expected, in_transit, received, inspection_pending, inspected,
                       restocked, damaged, missing_item, disputed
```

Rule: a label or booking only sets `label_created` / pickup `requested` — never `picked_up`.

## Phases (each shipped and checked before the next)

**Phase 1 — Foundation (database + rules)**
- New fields above on `orders`, defaulted from current data (shipped orders → pickup unknown-but-handed, delivered stay delivered). No existing value changes.
- New tables: order timeline events, courier notes/exceptions, courier tracking events (raw payload, provider, tracking ID, event time; unique key so duplicate webhooks are ignored), pickup batches + batch parcels, returns + return items + inspections (with photos), inventory movements ledger (unique idempotency key, never edited or deleted).
- Server-side transition functions that check permission, validate the transition, write the change and the timeline event in one transaction.
- New permissions: confirm orders, ship, confirm pickup, receive returns, inspect returns, adjust stock. Admin/super admin get them by default.
- Indexes on status fields, tracking code, consignment ID, dates, courier, zone.
- Tests for the transition rules.

**Phase 2 — Courier tracking**
- Steadfast webhook and sync write normalized courier status + raw event into tracking events (duplicate-safe), and only move `orders.status` through the existing guarded mapping.
- Show last successful sync time; flag "stale" when no update for 48h on an active parcel.
- Manual courier status + note entry for couriers without API (clearly labelled "Manual").
- Tests for webhook duplication and mapping.

**Phase 3 — Orders dashboard and details**
- Clickable summary cards (All, Pending Confirmation, Ready to Ship, Pickup Pending, In Transit, Delivery Pending, Delivered, Return in Transit, Returned to Merchant, Inspection Pending, Damaged Returns) with server-side counts.
- Table with server-side pagination, search, date/status/courier/zone filters, column visibility; separate badges for order, courier, pickup and return status (icon + text, not color alone). Secondary info goes into row expansion or the details drawer.
- Order Details drawer: customer (Bengali-friendly), products, pricing, payment, shipping, tracking, notes, return info, full timeline with who/what/when/why.
- Courier notes with reasons (refused, later delivery, unavailable, phone unreachable, wrong address, attempt failed, damaged), follow-up flag and resolution; unresolved filter.
- Bulk actions with confirmation dialogs.

**Phase 4 — Pickup batches**
- Select Ready to Ship orders → create dated batch → tick parcels actually handed to the rider → batch status (draft, handed over, partial) and parcel count.
- Printable/exportable handover manifest.

**Phase 5 — Returns, inspection and stock**
- Return record on failed delivery/return (no stock change).
- "Return received" step, then inspection form per item: expected/received qty, packaging, product condition, accessories, damage, missing parts, notes, photos, inspector, time.
- Outcomes: Restock, Damaged, Quarantine, Missing, Disputed. Only Restock adds saleable stock, through one server function with an idempotency key — repeating the submit does nothing.
- Existing stock changes (checkout, confirm, item edit) start writing ledger rows too, without changing how much stock moves.
- Tests for duplicate restock prevention and inventory consistency.

**Phase 6 — Reports**
- Pending pickup, handed to courier, delivered, failed, refused, returns in transit, awaiting inspection, damaged, courier-related losses.
- Delivery/return charges: shown as **actual** only when the courier reports a charge, otherwise marked **estimate** (from shipping zone cost).

## Technical details

- Migrations only add columns/tables/functions; no existing rows or order IDs are rewritten, no deletes. Order deletion stays soft (`is_deleted`).
- All lifecycle changes go through SECURITY DEFINER functions with `is_staff()` + permission checks; new tables have RLS (staff read, writes only via functions; ledger and timeline append-only).
- Return photos go to a new private storage bucket.
- No new environment variables needed for Steadfast. Pathao/RedX need their API credentials in Courier settings before live tracking works for them.

## Limitations to know

- Steadfast's API has no "pickup request" or "picked up" confirmation endpoint; pickup is recorded by staff (batch handover) or inferred only from a courier status that explicitly means picked up.
- Steadfast does not send delivery/return charges per parcel in its status webhook, so those costs will be estimates unless entered manually.
- I cannot sign in to the admin panel from my side, so signed-in flows will be checked with tests and database readback, not clicked through.
- This is a large job; I'll build it across several messages, one phase at a time.
