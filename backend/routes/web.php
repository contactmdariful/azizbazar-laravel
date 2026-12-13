<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

// Old-style public object URLs (kept so URLs stored in the database keep working).
Route::get('/storage/v1/object/public/{bucket}/{path}', [\App\Http\Controllers\StorageController::class, 'publicObject'])->where('path', '.*');

Route::get('/sitemap.xml', \App\Http\Controllers\SitemapController::class);
