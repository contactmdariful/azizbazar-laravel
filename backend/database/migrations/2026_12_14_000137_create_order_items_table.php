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
        Schema::create('order_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->uuid('product_id')->nullable();
            $table->text('product_name');
            $table->decimal('product_price', 20, 6)->default(0);
            $table->text('size')->nullable();
            $table->text('color')->nullable();
            $table->integer('quantity')->default(1);
            $table->decimal('total', 20, 6)->default(0);
            $table->decimal('cost_price', 20, 6)->nullable()->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->boolean('is_free_gift')->default(false);
            $table->uuid('gift_for_item_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_items');
    }
};
