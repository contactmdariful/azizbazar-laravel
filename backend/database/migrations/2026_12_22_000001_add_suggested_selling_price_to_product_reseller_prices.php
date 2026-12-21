<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// A reference/display price only ("we sell this at X") shown to resellers alongside
// their cost (reseller_price). It is never a validation ceiling — a reseller can
// still set any selling price above their cost, same as before this column existed.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('product_reseller_prices', function (Blueprint $table) {
            $table->decimal('suggested_selling_price', 20, 6)->nullable()->after('reseller_price');
        });
    }

    public function down(): void
    {
        Schema::table('product_reseller_prices', function (Blueprint $table) {
            $table->dropColumn('suggested_selling_price');
        });
    }
};
