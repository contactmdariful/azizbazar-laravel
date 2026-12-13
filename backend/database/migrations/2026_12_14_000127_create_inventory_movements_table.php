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
        Schema::create('inventory_movements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('product_id')->nullable();
            $table->uuid('variant_id')->nullable();
            $table->integer('quantity');
            $table->text('stock_bucket')->default(DB::raw('(\'saleable\')'));
            $table->text('action');
            $table->integer('stock_before')->nullable();
            $table->integer('stock_after')->nullable();
            $table->uuid('source_order_id')->nullable();
            $table->uuid('return_id')->nullable();
            $table->uuid('return_item_id')->nullable();
            $table->string('idempotency_key', 255);
            $table->text('note')->nullable();
            $table->uuid('actor_id')->nullable();
            $table->text('actor_name')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['idempotency_key']);
            $table->index(['variant_id', 'created_at']);
            $table->index(['source_order_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_movements');
    }
};
