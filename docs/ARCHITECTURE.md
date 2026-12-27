# Architecture and migration plan

> Status 2026-12-27: migration finished. azizbazar.com runs only on the cPanel server; Supabase is no longer used or connected. The sections below are the original plan, kept for history.

Goal: rewrite the AzizBazar.com backend (Supabase: Postgres, RLS, 20 edge functions) as a Laravel + MySQL
application that runs on **cPanel shared hosting and on a VPS without code changes**.

## Hosting-neutral rules (cPanel and VPS)
- PHP 8.3, Laravel 12, MySQL 8 / MariaDB 10.6+. No Docker, Redis, Node or root access required on the server.
- Queue, cache and sessions use the **database** driver. The scheduler and queue worker run from a single
  cron line (`* * * * *`), which works on cPanel and VPS.
- Real-time admin notifications use short polling (works everywhere). Reverb/websockets stay optional on a VPS.
- The frontend is built in GitHub Actions and uploaded as static files; the server never needs Node.
- Laravel lives outside the public web root; only `public/` and the built frontend are web-visible.
- Deploy over SSH/rsync from GitHub Actions (secrets `SSH_*`). No passwords stored in the repo.
- Same domain and same URLs, so ads and SEO keep working at cut-over.

## Current system (measured on the live Supabase project, read-only)
- 76 public tables, 52 SQL functions, 131 RLS policies, 111 auth users, 1,133 storage objects, 1 cron job, 38 MB.
- Frontend calls: 63 tables, 23 RPC functions (21 admin, 1 reseller, 1 store), 16 edge functions.
- Admin RPCs (orders, pickup batches, returns, courier charges, withdrawals) hold the money/stock rules and
  must be reimplemented as Laravel services with DB transactions and automated tests.

## Phases
1. Laravel foundation: project, MySQL migrations for all 76 tables, auth (admin, reseller, customer OTP), roles.
2. Public store API: products, categories, search, checkout, orders, order tracking.
3. Admin API: orders and fulfillment, pickup batches, returns, reports, inventory, team, settings.
4. Reseller API: signup/approval, orders, wallet, withdrawals, fraud check.
5. Integrations as queued jobs: courier (create, sync, webhook), SMS, UddoktaPay, Meta CAPI, email, sitemap, notifications.
6. Frontend switched from Supabase client to the Laravel API (UI and design unchanged).
7. Data + image migration into a staging copy on the real domain, full comparison, then DNS/name-server switch.

## Safety rules
- The live Supabase project is only ever read. Nothing is written to it.
- No data, dumps, `.env` files or keys are committed (this repository may be public).
- The old site stays online until the final cut-over is verified.
