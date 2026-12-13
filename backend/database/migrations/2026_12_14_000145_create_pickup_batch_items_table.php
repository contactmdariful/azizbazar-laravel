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
        Schema::create('pickup_batch_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('batch_id');
            $table->uuid('order_id');
            $table->boolean('handed_over')->default(false);
            $table->dateTime('handed_over_at', 6)->nullable();
            $table->dateTime('removed_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['batch_id', 'order_id']);
            $table->index(['order_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pickup_batch_items');
    }
};
