# Cut-over checklist (azizbazar.com: Lovable/Supabase -> cPanel/Laravel)

State now: the new site is deployed and tested on the cPanel server under the real domain name
(`deploy/status/*.txt` hold the latest reports). DNS is untouched; the old site keeps taking orders.
The scheduler (courier auto-sync, stock alerts) is intentionally OFF until cut-over so customers are not notified twice.

1. Final data refresh: push a change to `deploy/migrate.trigger` (or run "Migrate data" in Actions). Check `deploy/status/migration-report.txt` says `IMPORT_OK`.
2. Switch the name servers / A record of azizbazar.com to the cPanel server.
3. In cPanel run AutoSSL for azizbazar.com (SSL/TLS Status) so the certificate matches the domain.
4. Create `~/azizbazar-app/shared/CUTOVER_DONE` (cut-over workflow) and redeploy: this installs the scheduler cron and blocks any further data import.
5. Update webhook URLs in the courier panels / UddoktaPay to `https://azizbazar.com/api/functions/<name>` (courier-webhook/{steadfast|pathao|redx}, uddoktapay/webhook).
6. Keep the old Supabase project untouched for at least 2 weeks as a rollback.
