# Cut-over: done

azizbazar.com runs only on the cPanel server (Laravel + React). The old Lovable/Supabase system is not connected any more:
the Supabase data import, schema generator, Supabase check and old-vs-new screenshot workflows were removed (2026-12-27).
Every deploy installs the scheduler cron (courier sync, stock alerts, WhatsApp queue, Steadfast payouts, ad spend,
reseller subscription check). Courier and UddoktaPay webhooks go to `https://azizbazar.com/api/functions/<name>`
(courier-webhook/{steadfast|pathao|redx}, uddoktapay/webhook).
