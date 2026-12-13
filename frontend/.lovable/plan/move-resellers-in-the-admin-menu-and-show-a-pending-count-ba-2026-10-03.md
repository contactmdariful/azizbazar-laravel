# Move Resellers in the admin menu and show a pending-count badge

## What changes
1. **Resellers moves up** into the STORE group, right below Customers: Dashboard, Orders, Customers, Resellers. The separate Resellers block near Settings is removed. This applies to both the desktop menu and the mobile menu.
2. **Notification bubble on Resellers**: a red count bubble shows how many applications are still Pending (1, 2, 3 … up to 99+), just like the one on Orders. It disappears when nothing is pending, and updates on its own when a new application comes in or one is approved, rejected, or suspended.

## Technical details
- New hook `usePendingResellersCount`: a head-only count query on `resellers` filtered to `status = 'pending'`. It reuses the polling or refetch pattern of `usePendingOrdersCount` and uses a realtime subscription on `resellers` if one is already available, with cleanup on unmount.
- Admin Resellers page: after Approve, Reject, Suspend, or Create, invalidate the count query so the badge updates right away.
- `AdminSidebar.tsx` and `MobileAdminSidebar.tsx`: add a Resellers item to the store menu items with a `badgeKey` so each item gets the right count, and delete the old standalone Resellers section.
