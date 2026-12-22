<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

// Phase 6: subscription plans (admin-editable price + landing-page limit) and
// per-reseller subscription history (one row per activation/renewal, ledger-style
// like reseller_topups, so billing history is never overwritten).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reseller_subscription_plans', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('slug', 40)->unique();
            $table->string('name', 120);
            $table->decimal('price', 12, 2)->default(0);
            // 0 = no recurring billing (the free plan). Otherwise days until the subscription must renew.
            $table->unsignedInteger('billing_period_days')->default(0);
            // null = unlimited landing pages. 0 = none (free plan default).
            $table->unsignedInteger('landing_page_limit')->nullable();
            $table->boolean('is_premium')->default(false);
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('reseller_subscriptions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('reseller_id');
            $table->uuid('plan_id');
            $table->string('status', 20)->default('pending'); // pending, active, expired, cancelled
            $table->dateTime('started_at', 6)->nullable();
            $table->dateTime('current_period_end', 6)->nullable();
            $table->boolean('auto_renew')->default(true);
            $table->string('gateway', 20)->default('uddoktapay');
            $table->string('invoice_id', 100)->nullable();
            // Set when a renewal reminder/checkout was sent ahead of expiry, so the reminder job doesn't repeat it.
            $table->dateTime('renewal_notified_at', 6)->nullable();
            $table->dateTime('cancelled_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['reseller_id', 'status']);
            $table->index('invoice_id');
            $table->foreign('reseller_id')->references('id')->on('resellers')->cascadeOnDelete();
            $table->foreign('plan_id')->references('id')->on('reseller_subscription_plans');
        });

        // Seed the 3 plans described in the product plan: Free, Premium Monthly, Premium Yearly.
        // Prices are starting defaults — admin can edit them from the Plans admin page.
        $now = now();
        DB::table('reseller_subscription_plans')->insert([
            ['id' => (string) Str::uuid(), 'slug' => 'free', 'name' => 'Free', 'price' => 0, 'billing_period_days' => 0, 'landing_page_limit' => 0, 'is_premium' => false, 'is_active' => true, 'sort_order' => 1, 'created_at' => $now, 'updated_at' => $now],
            ['id' => (string) Str::uuid(), 'slug' => 'premium_monthly', 'name' => 'Premium (Monthly)', 'price' => 499, 'billing_period_days' => 30, 'landing_page_limit' => null, 'is_premium' => true, 'is_active' => true, 'sort_order' => 2, 'created_at' => $now, 'updated_at' => $now],
            ['id' => (string) Str::uuid(), 'slug' => 'premium_yearly', 'name' => 'Premium (Yearly)', 'price' => 4999, 'billing_period_days' => 365, 'landing_page_limit' => null, 'is_premium' => true, 'is_active' => true, 'sort_order' => 3, 'created_at' => $now, 'updated_at' => $now],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_subscriptions');
        Schema::dropIfExists('reseller_subscription_plans');
    }
};
