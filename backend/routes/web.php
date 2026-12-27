<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

// Old-style public object URLs (kept so URLs stored in the database keep working).
Route::get('/storage/v1/object/public/{bucket}/{path}', [\App\Http\Controllers\StorageController::class, 'publicObject'])->where('path', '.*');

Route::get('/sitemap.xml', \App\Http\Controllers\SitemapController::class);

// Phase 4 (landing-page spec completion): server-rendered SEO + bootstrap data for a landing
// page, hit via deploy/web/htaccess's `^lp/` rewrite (NOT the `/api` prefix — this returns real
// HTML, not JSON). See LandingPageSeoController for why this exists.
Route::get('/lp/{slug}', \App\Http\Controllers\LandingPageSeoController::class)->where('slug', '[a-z0-9-]+');

// The favicon saved in Settings (see FaviconController). On the live server a real web-root favicon.ico is kept in step by App\Services\Favicon.
Route::get('/favicon.ico', \App\Http\Controllers\FaviconController::class);
