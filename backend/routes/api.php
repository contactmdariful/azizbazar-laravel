<?php

use App\Http\Controllers\GatewayController;
use Illuminate\Support\Facades\Route;

Route::post('/db', GatewayController::class)->middleware('throttle:240,1');
Route::post('/rpc', \App\Http\Controllers\RpcController::class)->middleware('throttle:240,1');
Route::get('/health', function () {
    try { \Illuminate\Support\Facades\DB::select('select 1'); $db = true; } catch (\Throwable $e) { $db = false; }
    return response()->json(['ok' => $db, 'app' => 'azizbazar', 'db' => $db], $db ? 200 : 503);
});
Route::get('/sitemap.xml', \App\Http\Controllers\SitemapController::class);
Route::get('/functions/generate-sitemap', \App\Http\Controllers\SitemapController::class);
Route::match(['GET', 'POST'], '/functions/{name}/{action?}', \App\Http\Controllers\FunctionsController::class)->where('name', '[a-z0-9-]+')->where('action', '[a-z0-9-]+')->middleware('throttle:120,1');

// Phase 9 -- reseller product-sync API: a reseller's own external website calls this with its
// own API key (not a Laravel session) to pull the reseller-enabled product catalog. Its own
// throttle bucket, separate from the internal /functions traffic, since this is third-party
// traffic we don't control the shape/rate of.
Route::get('/reseller-products/v1', [\App\Http\Controllers\ResellerProductsApiController::class, 'index'])->middleware('throttle:60,1');
Route::prefix('auth')->middleware('throttle:60,1')->group(function () {
    Route::post('/login', [\App\Http\Controllers\AuthController::class, 'login']);
    Route::post('/refresh', [\App\Http\Controllers\AuthController::class, 'refresh']);
    Route::post('/logout', [\App\Http\Controllers\AuthController::class, 'logout']);
    Route::get('/user', [\App\Http\Controllers\AuthController::class, 'user']);
    Route::put('/user', [\App\Http\Controllers\AuthController::class, 'update']);
    Route::post('/recover', [\App\Http\Controllers\AuthController::class, 'recover']);
    Route::post('/verify-recovery', [\App\Http\Controllers\AuthController::class, 'verifyRecovery']);
});

Route::post('/storage/{bucket}/upload', [\App\Http\Controllers\StorageController::class, 'upload'])->middleware('throttle:120,1');
Route::post('/storage/{bucket}/remove', [\App\Http\Controllers\StorageController::class, 'remove']);
Route::post('/storage/{bucket}/list', [\App\Http\Controllers\StorageController::class, 'list']);
Route::post('/storage/{bucket}/sign', [\App\Http\Controllers\StorageController::class, 'sign']);
Route::get('/storage/signed/{bucket}/{path}', [\App\Http\Controllers\StorageController::class, 'signed'])->where('path', '.*');
