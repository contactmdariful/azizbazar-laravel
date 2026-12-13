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
        Schema::create('fraud_check_cache', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('phone', 255);
            $table->integer('rating')->default(0);
            $table->integer('total_deliveries')->default(0);
            $table->integer('successful_deliveries')->default(0);
            $table->integer('failed_deliveries')->default(0);
            $table->json('courier_data')->nullable();
            $table->text('source')->nullable()->default(DB::raw('(\'new_customer\')'));
            $table->boolean('is_fallback')->nullable()->default(true);
            $table->dateTime('expires_at', 6)->nullable();
            $table->dateTime('checked_at', 6)->useCurrent();
            $table->dateTime('cached_at', 6)->nullable()->useCurrent();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->nullable()->useCurrent();
            $table->unique(['phone']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fraud_check_cache');
    }
};
