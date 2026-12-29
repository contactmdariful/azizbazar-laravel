<?php

use App\Http\Controllers\GatewayController;
use Illuminate\Support\Facades\Route;

Route::post('/db', GatewayController::class)->middleware('throttle:data');
Route::post('/rpc', \App\Http\Controllers\RpcController::class)->middleware('throttle:data');
Route::get('/health', function () {
    try { \Illuminate\Support\Facades\DB::select('select 1'); $db = true; } catch (\Throwable $e) { $db = false; }
    return response()->json(['ok' => $db, 'app' => 'azizbazar', 'db' => $db], $db ? 200 : 503);
});
Route::get('/sitemap.xml', \App\Http\Controllers\SitemapController::class);
Route::get('/functions/generate-sitemap', \App\Http\Controllers\SitemapController::class);
Route::match(['GET', 'POST'], '/functions/{name}/{action?}', \App\Http\Controllers\FunctionsController::class)->where('name', '[a-z0-9-]+')->where('action', '[a-z0-9-]+')->middleware('throttle:functions');

// Phase 9 -- reseller product-sync API: a reseller's own external website calls this with its
// own API key (not a Laravel session) to pull the reseller-enabled product catalog. Its own
// throttle bucket, separate from the internal /functions traffic, since this is third-party
// traffic we don't control the shape/rate of.
Route::get('/reseller-products/v1', [\App\Http\Controllers\ResellerProductsApiController::class, 'index'])->middleware('throttle:60,1');
// Sign-in and recovery stay tightly limited per IP; token refresh and "who am I" run on every page load,
// so they use the per-user data budget (a busy shared IP must not sign everyone out).
Route::prefix('auth')->middleware('throttle:60,1')->group(function () {
    Route::post('/login', [\App\Http\Controllers\AuthController::class, 'login']);
    Route::post('/recover', [\App\Http\Controllers\AuthController::class, 'recover']);
    Route::post('/verify-recovery', [\App\Http\Controllers\AuthController::class, 'verifyRecovery']);
});
Route::prefix('auth')->middleware('throttle:data')->group(function () {
    Route::post('/refresh', [\App\Http\Controllers\AuthController::class, 'refresh']);
    Route::post('/logout', [\App\Http\Controllers\AuthController::class, 'logout']);
    Route::get('/user', [\App\Http\Controllers\AuthController::class, 'user']);
    Route::put('/user', [\App\Http\Controllers\AuthController::class, 'update']);
});

// AB Reseller mobile app sign-in (approved resellers only, no sign-up).
Route::prefix('app')->controller(\App\Http\Controllers\ResellerAppController::class)->group(function () {
    Route::middleware('throttle:60,1')->group(function () {
        Route::post('/login', 'login');
        Route::post('/password/code', 'passwordCode');
        Route::post('/password/reset', 'passwordReset');
    });
    Route::middleware('throttle:data')->group(function () {
        Route::post('/unlock', 'unlock');
        Route::post('/pin', 'pin');
        Route::post('/password', 'changePassword');
        Route::post('/logout', 'logout');
    });
});

Route::post('/storage/{bucket}/upload', [\App\Http\Controllers\StorageController::class, 'upload'])->middleware('throttle:120,1');
Route::post('/storage/{bucket}/remove', [\App\Http\Controllers\StorageController::class, 'remove']);
Route::post('/storage/{bucket}/list', [\App\Http\Controllers\StorageController::class, 'list']);
Route::post('/storage/{bucket}/sign', [\App\Http\Controllers\StorageController::class, 'sign']);
Route::get('/storage/signed/{bucket}/{path}', [\App\Http\Controllers\StorageController::class, 'signed'])->where('path', '.*');

// Reseller API v1 — resellers' own websites / WordPress plugin. Auth = reseller API key (per-key limit inside the controller).
// Docs: /developers ; spec: /api/reseller/v1/openapi.json
Route::prefix('reseller/v1')->controller(\App\Http\Controllers\ResellerApiV1Controller::class)->group(function () {
    Route::get('/openapi.json', 'openapi');
    Route::get('/me', 'me');
    Route::get('/shipping', 'shipping');
    Route::get('/products', 'products');
    Route::get('/products/{id}', 'product');
    Route::get('/inventory', 'inventory');
    Route::get('/categories', 'categories');
    Route::get('/export/{format}', 'export')->whereIn('format', ['shopify', 'woocommerce']);
    Route::get('/orders', 'orders');
    Route::post('/orders', 'createOrder');
    Route::post('/orders/preview', 'previewOrder');
    Route::get('/customers/risk', 'customerRisk');
    Route::get('/orders/{ref}', 'order')->where('ref', '[^/]+');
    Route::post('/orders/{ref}/notes', 'addNote')->where('ref', '[^/]+');
    Route::post('/orders/{ref}/cancel', 'cancelOrder')->where('ref', '[^/]+');
    Route::post('/orders/{ref}/courier-status', 'courierStatus')->where('ref', '[^/]+');
    Route::get('/webhook', 'webhook');
    Route::get('/webhooks', 'webhook');
    Route::delete('/webhook', 'deleteWebhook');
    Route::put('/webhook', 'saveWebhook');
    Route::post('/webhook/test', 'testWebhook');
});
