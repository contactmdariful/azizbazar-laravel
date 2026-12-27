<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Stock is taken by the server when an order line is saved, given back when the order is cancelled (or put in Trash)
 * before the courier picks it up, and taken again if it is reopened. Server-only columns:
 *  - order_items.stock_taken_qty / stock_variant_id: what this line took off the shelf (null = nothing, e.g. old orders);
 *  - orders.stock_released_at: when the order's stock went back on the shelf.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $t) {
            if (! Schema::hasColumn('order_items', 'stock_taken_qty')) { $t->integer('stock_taken_qty')->nullable(); }
            if (! Schema::hasColumn('order_items', 'stock_variant_id')) { $t->uuid('stock_variant_id')->nullable(); }
        });
        Schema::table('orders', function (Blueprint $t) {
            if (! Schema::hasColumn('orders', 'stock_released_at')) { $t->dateTime('stock_released_at', 6)->nullable(); }
        });
    }

    public function down(): void
    {
        Schema::table('order_items', fn (Blueprint $t) => $t->dropColumn(['stock_taken_qty', 'stock_variant_id']));
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn('stock_released_at'));
    }
};
