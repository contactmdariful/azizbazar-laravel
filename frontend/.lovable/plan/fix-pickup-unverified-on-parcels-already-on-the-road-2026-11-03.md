# Fix "Pickup unverified" on parcels already on the road

## Why it shows this
Both orders (ORD-20261102-7370, ORD-20261102-2652) have only received the Steadfast status **"pending"**. We made the system strict: "pending" alone didn't count as proof of pickup, because Steadfast uses it both before and after pickup. So the parcel shows "Pickup unverified" + "Courier pending · pickup not proven", even though it's actually on the road.

In Steadfast, the order before pickup is **"in_review"**; once the rider takes it, it becomes **"pending"** (meaning "not delivered or cancelled yet"). So for Steadfast, "pending" really does mean the courier has the parcel.

## What will change
1. **Steadfast "pending" = with courier.** A Steadfast "pending" status will count as pickup proof and show as **"In transit (with courier)"**. "in_review" stays as "Awaiting pickup". Other couriers are unchanged.
2. **Existing orders fixed automatically.** All orders currently stuck as "Pickup unverified" with Steadfast "pending" (including these two) will be updated to "In transit".
3. **Cleaner status column.** The big dropdown will show the real stage (e.g. "In transit") instead of "Pickup unverified", and the duplicate orange badges will be reduced to one small line.
4. **One-click manual confirm.** For any parcel still unverified (other couriers), a small "Mark picked up" button lets staff confirm it in one click (recorded in the order history).

## Technical details
- Update `apply_courier_event` / `order_has_pickup_evidence`: provider `steadfast` + raw `pending` counts as pickup evidence; `in_review` does not. Keep `delivered_approval_pending` handled as delivery-side, not pickup.
- Backfill migration: recompute evidence for orders with Steadfast pending events; set `pickup_source='courier_progress'` where null-proof.
- `src/lib/orderLifecycle.ts` `courierStage()/hasPickupEvidence()`: same Steadfast rule; update tests in `src/test/order-operations.test.ts`.
- `Orders.tsx` status cell: show operational stage label in select; collapse duplicate badges; add "Mark picked up" calling existing `order_fulfillment_action` handover (permission-checked).
- Run tests and confirm the two orders show "In transit".
