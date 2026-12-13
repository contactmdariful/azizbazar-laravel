<?php

use App\Http\Controllers\GatewayController;
use Illuminate\Support\Facades\Route;

Route::post('/db', GatewayController::class)->middleware('throttle:240,1');
Route::post('/rpc', \App\Http\Controllers\RpcController::class)->middleware('throttle:240,1');
Route::get('/sitemap.xml', \App\Http\Controllers\SitemapController::class);
Route::get('/functions/generate-sitemap', \App\Http\Controllers\SitemapController::class);
Route::match(['GET', 'POST'], '/functions/{name}/{action?}', \App\Http\Controllers\FunctionsController::class)->where('name', '[a-z0-9-]+')->where('action', '[a-z0-9-]+')->middleware('throttle:120,1');
Route::prefix('auth')->middleware('throttle:60,1')->group(function () {
    Route::post('/login', [\App\Http\Controllers\AuthController::class, 'login']);
    Route::post('/refresh', [\App\Http\Controllers\AuthController::class, 'refresh']);
    Route::post('/logout', [\App\Http\Controllers\AuthController::class, 'logout']);
    Route::get('/user', [\App\Http\Controllers\AuthController::class, 'user']);
    Route::put('/user', [\App\Http\Controllers\AuthController::class, 'update']);
    Route::post('/recover', [\App\Http\Controllers\AuthController::class, 'recover']);
    Route::post('/verify-recovery', [\App\Http\Controllers\AuthController::class, 'verifyRecovery']);
});
