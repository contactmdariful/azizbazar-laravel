<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Replaces the single live pg_cron job (courier-auto-sync, every 30 minutes).
\Illuminate\Support\Facades\Schedule::command('courier:sync')->everyThirtyMinutes()->withoutOverlapping(25);
// Low-stock alert: only sends when enabled in settings. Time in Bangladesh (BST) as in the old UI default (09:00).
\Illuminate\Support\Facades\Schedule::command('stock:alert')->dailyAt('09:00')->timezone('Asia/Dhaka');
// Phase 6: remind resellers 3 days before a premium subscription expires, and expire lapsed ones.
\Illuminate\Support\Facades\Schedule::command('subscription:renewal-check')->dailyAt('10:00')->timezone('Asia/Dhaka');
// WhatsApp (Zabely parity): keep the connector running and send queued messages a few at a time.
\Illuminate\Support\Facades\Schedule::call(fn () => \App\Services\WhatsApp\WhatsApp::watch())->everyMinute()->name('whatsapp-watch')->withoutOverlapping(10);
\Illuminate\Support\Facades\Schedule::call(fn () => \App\Services\WhatsApp\WhatsApp::dispatchDue())->everyMinute()->name('whatsapp-dispatch')->withoutOverlapping(10);
// Zabely parity (accounting): real Steadfast charges from payouts, and Meta ad spend (only when a read-only token is saved).
\Illuminate\Support\Facades\Schedule::call(fn () => \App\Services\Courier\SteadfastPayments::sync())->hourlyAt(17)->name('courier-payments-sync')->withoutOverlapping(15);
\Illuminate\Support\Facades\Schedule::call(function () {
    if (\App\Services\Marketing\AdSpend::token() && \App\Services\Marketing\AdSpend::account()) { \App\Services\Marketing\AdSpend::sync(3); }
})->hourlyAt(41)->name('ad-spend-sync')->withoutOverlapping(20);

// Reseller API webhooks: detect order changes and deliver signed events (with retries).
\Illuminate\Support\Facades\Schedule::call(function () {
    \App\Services\ResellerApi\Webhooks::scan();
    \App\Services\ResellerApi\Webhooks::deliver();
})->everyMinute()->name('reseller-webhooks')->withoutOverlapping(10);
