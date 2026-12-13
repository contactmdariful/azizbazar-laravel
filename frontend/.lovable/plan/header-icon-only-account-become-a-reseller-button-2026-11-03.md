# Header: icon-only Account + "Become a Reseller" button

## What changes (desktop header, right side)

```text
[ Search ............ ]   [ Become a Reseller ]  (👤)  | (🛒)
```

1. **Account becomes an icon only** — the round user icon stays, the "Account" text and arrow are removed. Clicking it opens the same menu (Reseller Login / Customer Login, or My Orders when signed in). A tooltip/label "Account" stays for screen readers.
2. **New "Become a Reseller" button** to the left of the account icon, in the brand purple, with a store icon. It opens the reseller registration page.
3. **Registration page shows both choices** — the reseller registration page gets a clear top switch: "Register" / "Already a reseller? Login", so visitors can sign up or sign in from the same place.
4. **Mobile**: add "Become a Reseller" into the mobile menu next to the existing Login link (header space is too tight for a button).

Nothing changes in login, sign-up logic, or reseller approval.

## Technical details
- `src/components/layout/Header.tsx`: replace the Account trigger button with an icon-only `Button size="icon"` (aria-label "Account"); add a `Link to="/reseller/register"` button before it (`hidden md:inline-flex`, semantic primary tokens); add mobile menu entry near line ~488.
- `src/pages/ResellerRegister.tsx`: add a Register/Login segmented toggle at the top linking to `/reseller/login` (and mirror on ResellerLogin linking back), keeping existing form submission untouched.
