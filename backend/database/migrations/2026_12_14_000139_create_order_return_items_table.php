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
        Schema::create('order_return_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('return_id');
            $table->uuid('order_item_id');
            $table->uuid('product_id')->nullable();
            $table->uuid('variant_id')->nullable();
            $table->text('product_name');
            $table->text('size')->nullable();
            $table->text('color')->nullable();
            $table->integer('expected_qty');
            $table->integer('received_qty')->nullable();
            $table->integer('restock_qty')->default(0);
            $table->integer('damaged_qty')->default(0);
            $table->integer('quarantine_qty')->default(0);
            $table->integer('missing_qty')->default(0);
            $table->integer('disputed_qty')->default(0);
            $table->text('outcome')->nullable();
            $table->text('packaging_condition')->nullable();
            $table->text('product_condition')->nullable();
            $table->boolean('accessories_complete')->nullable();
            $table->text('damage_details')->nullable();
            $table->text('missing_parts')->nullable();
            $table->text('notes')->nullable();
            $table->json('photos')->default(DB::raw('(\'{}\')'));
            $table->uuid('inspected_by')->nullable();
            $table->text('inspected_by_name')->nullable();
            $table->dateTime('inspected_at', 6)->nullable();
            $table->dateTime('disposition_applied_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['return_id', 'order_item_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_return_items');
    }
};
