# Orders operations verification

## Implemented
- Booking and ambiguous pending updates no longer prove physical pickup in event processing.
- Historical evidence is read without rewriting existing order records; Orders uses verified operational presentation and the Pickup view lists reconciliation candidates.
- Authenticated note-only tracking callbacks are persisted before acknowledgment. Available sync messages are included in duplicate identity; manual notes remain explicitly staff-recorded.
- Batch handover validates active membership, booking, courier, return eligibility and physical collection; repeated handover is idempotent. Untaken parcels can be released for another dated batch.
- Partial receipt selects returning items and expected quantities. Inspection requires a matching variant; saleable stock still changes only through existing guarded once-only disposition.
- Realtime covers notes, batch items and return inspection records. Approval pending and COD remittance are not presented as final delivery/payment evidence.

## Checks
- 121 frontend/unit tests passed, including 14 new custody/note/outcome rules.
- Seven courier Deno tests passed.
- Preview build reports `build OK`; whitespace diff check passed.
- Live grouped read found three courier-pending pickups and 25 delivery-source pickups needing evidence review. The restricted diagnostics role could not execute the protected evidence helper, so the exact reconciliation total remains unverified. No historical records were changed.
- Eleven isolated database checks were added in `supabase/tests/order_operations_check.sql`, but were NOT executed beyond their prerequisite: connected backend returned `Designated Super Admin missing`. Readback confirms designated auth account is absent and no fixture orders exist.
- Browser login with the designated account remained at `/admin/login`; no alternative account was used. Authenticated desktop/mobile rendering and live handover/receipt/restock are unverified.

## Provider and security limits
- Public Steadfast package documents status values, but does not verify every rider note or approval-pending webhook field. Parser support is not proof of provider capability. No unsupported endpoints or dashboard scraping were added.
- Three new authenticated SECURITY DEFINER warnings are intentional, reviewed and documented: each RPC checks the existing staff permission before accessing protected records; anon has no access. Existing 27 security findings were not changed.
- Existing delivered/payment/wallet behavior is preserved. COD remittance is explicitly unverified, not derived from delivered. Multi-stage repeated return receipts for a single order remain limited by the existing one-return-per-order model.
- No real shipments, receipt assertions, stock changes, financial transactions or test accounts were created for verification.