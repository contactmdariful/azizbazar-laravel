<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Coupons (admin-managed discount codes), ported from the Zabely sister codebase's idea.
 *
 * Deliberately storefront-direct-order-only: applied in frontend/src/pages/Checkout.tsx before
 * the direct `orders` insert, and counted via Coupons::apply() right after that insert succeeds.
 * Reseller orders (ManageResellers::placeOrder, POS, and the landing-page checkout that reuses
 * it) never see or apply a coupon — reseller profit/wallet math is untouched by design. See the
 * plan doc for the reasoning.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('coupons')) {
            return;
        }
        Schema::create('coupons', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('code', 40)->unique();
            $table->string('discount_type', 10); // percent | fixed
            $table->decimal('value', 12, 2);
            $table->decimal('min_subtotal', 12, 2)->nullable();
            $table->decimal('max_discount', 12, 2)->nullable();
            $table->dateTime('starts_at')->nullable();
            $table->dateTime('ends_at')->nullable();
            $table->unsignedInteger('usage_limit')->nullable();
            $table->unsignedInteger('used_count')->default(0);
            $table->boolean('is_active')->default(true);
            $table->text('note')->nullable();
            $table->dateTime('created_at')->useCurrent();
            $table->dateTime('updated_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('coupons');
    }
};
