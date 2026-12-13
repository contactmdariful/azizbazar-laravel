<?php

use App\Http\Controllers\GatewayController;
use Illuminate\Support\Facades\Route;

Route::post('/db', GatewayController::class)->middleware('throttle:240,1');
