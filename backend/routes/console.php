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
