<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reseller dashboard redesign (owner approved 2026-12-27):
 * - credit line per reseller (limit set by admin, used when prepaid is short, repaid automatically)
 * - low prepaid balance alert, preferred courier, accepted rules version
 * - plan feature list, renewal reminder stage
 * - reseller rules / money settings
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('resellers', function (Blueprint $t) {
            $t->decimal('credit_limit', 20, 6)->default(0);
            $t->decimal('credit_used', 20, 6)->default(0);
            $t->dateTime('credit_due_at', 6)->nullable();
            $t->decimal('low_balance_alert', 20, 6)->nullable();
            $t->string('default_courier_code', 20)->nullable();
            $t->unsignedInteger('rules_accepted_version')->nullable();
            $t->dateTime('rules_accepted_at', 6)->nullable();
        });
        Schema::table('reseller_settings', function (Blueprint $t) {
            $t->unsignedInteger('credit_repay_days')->default(15);
            $t->unsignedInteger('plan_grace_days')->default(3);
            $t->string('withdraw_processing_text', 200)->nullable();
            $t->unsignedInteger('rules_version')->default(1);
            $t->dateTime('rules_updated_at', 6)->nullable();
            $t->text('rules_extra')->nullable();
            $t->text('rules_change_note')->nullable();
            $t->string('suspension_profit_text', 500)->nullable();
        });
        Schema::table('reseller_subscription_plans', function (Blueprint $t) {
            $t->text('features')->nullable();
        });
        Schema::table('reseller_subscriptions', function (Blueprint $t) {
            $t->unsignedTinyInteger('renewal_stage')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('resellers', fn (Blueprint $t) => $t->dropColumn(['credit_limit', 'credit_used', 'credit_due_at', 'low_balance_alert', 'default_courier_code', 'rules_accepted_version', 'rules_accepted_at']));
        Schema::table('reseller_settings', fn (Blueprint $t) => $t->dropColumn(['credit_repay_days', 'plan_grace_days', 'withdraw_processing_text', 'rules_version', 'rules_updated_at', 'rules_extra', 'rules_change_note', 'suspension_profit_text']));
        Schema::table('reseller_subscription_plans', fn (Blueprint $t) => $t->dropColumn('features'));
        Schema::table('reseller_subscriptions', fn (Blueprint $t) => $t->dropColumn('renewal_stage'));
    }
};
