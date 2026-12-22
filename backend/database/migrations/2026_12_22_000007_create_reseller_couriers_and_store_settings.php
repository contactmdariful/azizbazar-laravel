<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Phase 8: premium reseller's own "store" branding + their own courier account credentials
// (white-label shipping), per §13 of the product plan.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('resellers', function (Blueprint $table) {
            $table->text('store_name')->nullable()->after('business_name');
            $table->text('store_address')->nullable()->after('store_name');
            $table->text('store_logo_url')->nullable()->after('store_address');
            // Premium-gated: when true, new orders reserve the full product cost upfront (not the
            // delivery charge) and are shipped using this reseller's own courier credentials.
            $table->boolean('use_own_courier')->default(false)->after('store_logo_url');
        });

        // A parallel table to the existing global `couriers` (which stays unchanged for the
        // Aziz Bazar default path). One row per reseller per courier company they've connected.
        Schema::create('reseller_couriers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('reseller_id');
            $table->string('code', 20); // pathao | steadfast | redx
            $table->text('api_key');
            $table->text('api_secret')->nullable();
            $table->string('store_id', 100)->nullable();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['reseller_id', 'code']);
            $table->foreign('reseller_id')->references('id')->on('resellers')->cascadeOnDelete();
        });

        Schema::table('orders', function (Blueprint $table) {
            // Mirrors reseller_delivery_prepaid/refunded_at (Phase 4) for the own-courier path:
            // here the FULL product cost is reserved upfront instead of the delivery charge.
            $table->decimal('reseller_product_prepaid', 20, 6)->default(0)->after('reseller_delivery_refunded_at');
            $table->dateTime('reseller_product_prepaid_refunded_at', 6)->nullable()->after('reseller_product_prepaid');
            $table->string('courier_source', 20)->default('aziz_bazar')->after('courier_id'); // aziz_bazar | reseller
            $table->uuid('reseller_courier_id')->nullable()->after('courier_source');
            $table->foreign('reseller_courier_id')->references('id')->on('reseller_couriers')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropForeign(['reseller_courier_id']);
            $table->dropColumn(['reseller_product_prepaid', 'reseller_product_prepaid_refunded_at', 'courier_source', 'reseller_courier_id']);
        });
        Schema::dropIfExists('reseller_couriers');
        Schema::table('resellers', function (Blueprint $table) {
            $table->dropColumn(['store_name', 'store_address', 'store_logo_url', 'use_own_courier']);
        });
    }
};
