<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Phase 7: Landing Page system — freeform drag-and-drop builder, admin- and (premium) reseller-owned
// pages, many-to-many product/combo attachment, public checkout that feeds the existing order pipeline.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('landing_pages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('owner_type', 10); // admin | reseller
            $table->uuid('owner_reseller_id')->nullable();
            $table->string('slug', 150)->unique();
            $table->string('title', 200);
            $table->string('status', 10)->default('draft'); // draft | published
            // Component tree: ordered array of {id, type, props, style:{base, mobile?, desktop?}}.
            // Stored as JSON rather than a separate table — matches how other flexible structured
            // data (e.g. site_settings.value, shipping_rates) is stored in this schema.
            $table->json('tree')->nullable();
            // Optional bundle price for a multi-product combo page; overrides the per-product sum.
            $table->decimal('combo_price', 20, 6)->nullable();
            $table->dateTime('published_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();

            $table->foreign('owner_reseller_id')->references('id')->on('resellers')->cascadeOnDelete();
        });

        Schema::create('landing_page_products', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('landing_page_id');
            $table->uuid('product_id');
            $table->integer('quantity')->default(1);
            $table->integer('sort_order')->default(0);
            // Per-product display price shown on the page for this line (falls back to
            // products.price when null) — lets a reseller/admin offer a page-specific price
            // without touching the catalog price.
            $table->decimal('display_price', 20, 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();

            $table->unique(['landing_page_id', 'product_id']);
            $table->foreign('landing_page_id')->references('id')->on('landing_pages')->cascadeOnDelete();
            $table->foreign('product_id')->references('id')->on('products')->cascadeOnDelete();
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->uuid('landing_page_id')->nullable()->after('reseller_id');
            $table->foreign('landing_page_id')->references('id')->on('landing_pages')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropForeign(['landing_page_id']);
            $table->dropColumn('landing_page_id');
        });
        Schema::dropIfExists('landing_page_products');
        Schema::dropIfExists('landing_pages');
    }
};
