# Orders: one-row queue bar so the orders list starts higher

## What changes
The two rows of big count boxes (All Orders, Pending Confirmation … Stale Tracking) become **one slim row of pills**:

```text
[All 43] [Pending 1•] [Ready to ship 0] [Pickup pending 0] [In transit 0] [Delivery pending 3•] [Delivered 28] [Returning 1] … >
```
- Each pill shows a short name plus its number. Click it to filter, the same as now.
- Pills that need attention (pending, delivery pending, inspection, damaged, follow-up, stale) show a red number and dot when above 0.
- Pills with 0 are greyed out so the busy ones stand out.
- The selected pill is filled in your brand colour.
- On narrow screens the row scrolls sideways, with soft fade edges and small left/right arrows, so it never wraps onto a second line.
- Hovering over a pill shows the full name and a one-line explanation.

## Toolbar tidy-up
- Search, filters, Columns, Export CSV and Create Order sit in one compact toolbar row. Create Order moves to the right end, so it no longer takes up a separate line.
- Less empty space between the header, tabs, pills and table.

Result: the order table starts roughly 150px higher. Nothing else changes: the counts, the filters and the order data stay the same.

## Technical details
- Rewrite `LifecycleSummaryCards.tsx` as a single `flex overflow-x-auto` strip with pill buttons (`rounded-full`, semantic tokens only), a short-label map, a tooltip for the full label, and scroll arrows that use a ref and `scrollBy`.
- In `Orders.tsx`, merge the filter row and the Export/Create row into one `flex flex-wrap` toolbar and use smaller vertical gaps.
