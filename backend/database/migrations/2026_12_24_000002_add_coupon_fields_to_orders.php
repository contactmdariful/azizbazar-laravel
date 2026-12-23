<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Additive-only columns so a storefront-direct order can optionally record which coupon (if any)
 * was used and how much it discounted. Nullable/defaulted, never read by the reseller order path
 * (ManageResellers::placeOrder) — resellers orders simply never set these.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'coupon_id')) {
                $table->uuid('coupon_id')->nullable()->after('id');
            }
            if (! Schema::hasColumn('orders', 'discount_amount')) {
                $table->decimal('discount_amount', 12, 2)->nullable()->after('coupon_id');
            }
            if (! Schema::hasColumn('orders', 'coupon_counted')) {
                $table->boolean('coupon_counted')->default(false)->after('discount_amount');
            }
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['coupon_id', 'discount_amount', 'coupon_counted']);
        });
    }
};
