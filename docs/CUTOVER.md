# Cut-over checklist (azizbazar.com: Lovable/Supabase -> cPanel/Laravel)

State (2026-12-27, owner confirmed): azizbazar.com is served by this cPanel server; nothing is hosted on the old one.
`LIVE=1` in `deploy/target.env` makes the next deploy create `shared/CUTOVER_DONE`: the scheduler cron is installed
(courier sync, stock alerts, WhatsApp queue, Steadfast payouts, ad spend) and the old-data import is refused for good.
Steps 1–3 below are done. Still worth checking: step 5 (webhook URLs) and that the old Supabase project no longer runs its cron.

1. Final data refresh: push a change to `deploy/migrate.trigger` (or run "Migrate data" in Actions). Check `deploy/status/migration-report.txt` says `IMPORT_OK`.
2. Switch the name servers / A record of azizbazar.com to the cPanel server.
3. In cPanel run AutoSSL for azizbazar.com (SSL/TLS Status) so the certificate matches the domain.
4. Create `~/azizbazar-app/shared/CUTOVER_DONE` (cut-over workflow) and redeploy: this installs the scheduler cron and blocks any further data import.
5. Update webhook URLs in the courier panels / UddoktaPay to `https://azizbazar.com/api/functions/<name>` (courier-webhook/{steadfast|pathao|redx}, uddoktapay/webhook).
6. Keep the old Supabase project untouched for at least 2 weeks as a rollback.
