<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Zabely parity (OrderGeoPanel.tsx): the place read from the customer's address, or corrected by
// staff on the order page — division / district / upazila-or-thana / postcode. Used for courier
// booking context and, in a future pass, Meta matching. All columns nullable and additive; nothing
// reads or writes them yet except the new OrderGeoPanel UI, so existing order-placement flows
// (ManageResellers::placeOrder and the storefront checkout) are completely unaffected.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->string('geo_division', 40)->nullable();
            $t->string('geo_district', 40)->nullable();
            $t->string('geo_upazila', 60)->nullable();
            $t->string('geo_postcode', 4)->nullable();
            $t->decimal('geo_confidence', 3, 2)->nullable();
            $t->string('geo_source', 10)->nullable(); // 'admin' (only source this pass writes)
        });
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn([
            'geo_division', 'geo_district', 'geo_upazila', 'geo_postcode', 'geo_confidence', 'geo_source',
        ]));
    }
};
