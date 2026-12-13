# Reseller Fraud Checker

## What will change
- Add **Fraud Checker** to the reseller dashboard navigation, accessible from the desktop sidebar and mobile menu.
- Provide a customer phone-number field and **Check customer** button.
- Display courier delivery success rate, total parcels, delivered and cancelled parcels, plus a breakdown for each courier.
- Show clear loading, invalid-number, unavailable-service and no-history states. Keep all on-screen text in English.

## Access and privacy
- Only approved, signed-in resellers can perform checks.
- Use the existing configured Fraud Checker API; do not expose its credentials or customer names, addresses, IDs or the store's internal order history.
- Preserve existing admin and checkout checking behavior.

## Technical details
- Add a URL-addressable dashboard section and a focused lookup form.
- Add an authenticated Supabase function that reuses the existing courier checker and returns only aggregate courier statistics.
- No new database tables or changes to existing data-access policies.
- Test lookup validation, results and failure states; authenticated live verification depends on an available reseller session.