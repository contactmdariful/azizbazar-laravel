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
        Schema::create('products', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name_en');
            $table->string('slug', 255);
            $table->text('description_en')->nullable();
            $table->decimal('price', 20, 6)->default(0);
            $table->decimal('compare_price', 20, 6)->nullable();
            $table->decimal('cost_price', 20, 6)->nullable()->default(0);
            $table->text('sku')->nullable();
            $table->text('video_url')->nullable();
            $table->boolean('is_active')->default(true);
            $table->boolean('is_featured')->default(false);
            $table->uuid('brand_id')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->boolean('free_delivery')->default(false);
            $table->boolean('bogo_enabled')->default(false);
            $table->uuid('bogo_free_product_id')->nullable();
            $table->dateTime('bogo_ends_at', 6)->nullable();
            $table->unique(['slug']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
