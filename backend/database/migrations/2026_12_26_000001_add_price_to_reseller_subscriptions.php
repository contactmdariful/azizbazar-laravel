<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Price grandfathering: a reseller's subscription row now locks in the price they were actually
// charged (or that admin granted it at), independent of the live reseller_subscription_plans.price.
// Without this, raising a plan's price in the admin Plans page would silently re-price every past
// and future renewal for every reseller already on that plan -- the owner was explicit that an
// existing subscriber keeps their original price forever; only a brand-new subscriber gets the
// new price. Nullable so existing rows (created before this migration) fall back to the plan's
// current price when read, exactly as they always have.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reseller_subscriptions', function (Blueprint $table) {
            $table->decimal('price', 12, 2)->nullable()->after('plan_id');
        });
    }

    public function down(): void
    {
        Schema::table('reseller_subscriptions', function (Blueprint $table) {
            $table->dropColumn('price');
        });
    }
};
