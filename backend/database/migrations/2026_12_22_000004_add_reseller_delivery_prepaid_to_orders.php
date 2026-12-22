<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Tracks how much of a reseller's prepaid_balance was reserved for this order's
// delivery charge + packaging cost, so it can be refunded back if the order is
// cancelled/returned before the courier picks it up.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->decimal('reseller_delivery_prepaid', 20, 6)->default(0)->after('reseller_profit_state');
            $table->timestamp('reseller_delivery_refunded_at')->nullable()->after('reseller_delivery_prepaid');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['reseller_delivery_prepaid', 'reseller_delivery_refunded_at']);
        });
    }
};
