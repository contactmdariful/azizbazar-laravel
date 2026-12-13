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
        Schema::create('stock_adjustments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('product_id')->nullable();
            $table->uuid('product_size_id')->nullable();
            $table->uuid('variant_id')->nullable();
            $table->text('size')->nullable();
            $table->integer('previous_stock')->nullable()->default(0);
            $table->integer('new_stock')->nullable()->default(0);
            $table->integer('adjustment')->nullable()->default(0);
            $table->text('reason')->nullable();
            $table->text('notes')->nullable();
            $table->uuid('adjusted_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_adjustments');
    }
};
