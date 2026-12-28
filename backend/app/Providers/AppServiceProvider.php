<?php

namespace App\Providers;

use App\Services\StorefrontRevision;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // API request budgets. The old `throttle:240,1` counted per IP address, so one admin screen (30+ data
        // calls per page) plus a few reloads, or several staff behind one office connection, ran out and every
        // further call failed until the minute passed — screens showed nothing until a reload. Signed-in users
        // now get their own, larger budget; visitors stay limited per IP, with room for mobile networks where many
        // customers share one address.
        DB::listen(fn (QueryExecuted $q) => StorefrontRevision::observe($q));
        $this->app->terminating(fn () => StorefrontRevision::flush());

        RateLimiter::for('data', fn (Request $r) => self::budget($r, 1500, 1200));
        RateLimiter::for('functions', fn (Request $r) => self::budget($r, 600, 400));
    }

    private static function budget(Request $r, int $signedIn, int $visitor): Limit
    {
        $uid = $r->bearerToken() ? Auth::guard('sanctum')->user()?->getAuthIdentifier() : null;
        return $uid ? Limit::perMinute($signedIn)->by('u:' . $uid) : Limit::perMinute($visitor)->by('ip:' . $r->ip());
    }
}
