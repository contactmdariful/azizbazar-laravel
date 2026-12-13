<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Generated from the live schema by tools/pg2laravel.py (schema only, no data).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('abandoned_checkouts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('phone');
            $table->text('name')->nullable();
            $table->text('address')->nullable();
            $table->text('device_id')->nullable();
            $table->json('cart_data')->nullable();
            $table->text('shipping_zone')->nullable();
            $table->boolean('is_recovered')->default(false);
            $table->uuid('converted_order_id')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('abandoned_checkouts');
    }
};
