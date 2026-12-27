<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Admin tools for resellers (server-only tables, reached through ResellerAdminRpc / ResellerSupportRpc):
 *  - reseller_wallet_transactions: every change to a reseller's wallet, pending or prepaid balance (the ledger);
 *  - reseller_tickets + reseller_ticket_messages: problems a reseller reports and the conversation on them;
 *  - reseller_activity: what changed on the account and admin notes;
 *  - resellers.nid_verified_at.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('reseller_wallet_transactions')) {
            Schema::create('reseller_wallet_transactions', function (Blueprint $t) {
                $t->uuid('id')->primary();
                $t->uuid('reseller_id')->index();
                $t->string('bucket', 20); // wallet | pending | prepaid | withdrawn
                $t->string('type', 40); // order_pending, order_credit, order_void, order_clawback, order_change, withdrawal_request, withdrawal_paid, withdrawal_rejected, prepaid_topup, prepaid_reserve, prepaid_refund, adjustment
                $t->decimal('amount', 20, 6);
                $t->decimal('balance_after', 20, 6);
                $t->uuid('order_id')->nullable();
                $t->string('order_number', 60)->nullable();
                $t->uuid('withdrawal_id')->nullable();
                $t->string('note', 500)->nullable();
                $t->uuid('actor_id')->nullable();
                $t->string('actor_name', 120)->nullable();
                $t->dateTime('created_at', 6)->useCurrent();
                $t->index(['reseller_id', 'created_at']);
            });
        }
        if (! Schema::hasTable('reseller_tickets')) {
            Schema::create('reseller_tickets', function (Blueprint $t) {
                $t->uuid('id')->primary();
                $t->unsignedInteger('number')->unique();
                $t->uuid('reseller_id')->index();
                $t->string('subject', 200);
                $t->string('category', 30)->default('other'); // payment, order, courier, account, subscription, other
                $t->string('priority', 20)->default('normal'); // normal | urgent
                $t->string('status', 20)->default('open'); // open | waiting (on reseller) | resolved
                $t->uuid('assigned_to')->nullable();
                $t->uuid('withdrawal_id')->nullable();
                $t->string('order_number', 60)->nullable();
                $t->boolean('needs_reply')->default(true);
                $t->dateTime('first_reply_at', 6)->nullable();
                $t->dateTime('last_message_at', 6)->nullable();
                $t->dateTime('resolved_at', 6)->nullable();
                $t->dateTime('created_at', 6)->useCurrent();
                $t->dateTime('updated_at', 6)->useCurrent();
                $t->index(['status', 'last_message_at']);
            });
        }
        if (! Schema::hasTable('reseller_ticket_messages')) {
            Schema::create('reseller_ticket_messages', function (Blueprint $t) {
                $t->uuid('id')->primary();
                $t->uuid('ticket_id')->index();
                $t->string('author_type', 20); // reseller | admin | system
                $t->uuid('author_id')->nullable();
                $t->string('author_name', 120)->nullable();
                $t->text('body');
                $t->boolean('is_internal')->default(false);
                $t->dateTime('created_at', 6)->useCurrent();
            });
        }
        if (! Schema::hasTable('reseller_activity')) {
            Schema::create('reseller_activity', function (Blueprint $t) {
                $t->uuid('id')->primary();
                $t->uuid('reseller_id')->index();
                $t->string('action', 60); // note, approved, suspended, profile_updated, nid_verified, payout_verified, ...
                $t->text('details')->nullable();
                $t->uuid('actor_id')->nullable();
                $t->string('actor_name', 120)->nullable();
                $t->dateTime('created_at', 6)->useCurrent();
                $t->index(['reseller_id', 'created_at']);
            });
        }
        Schema::table('resellers', function (Blueprint $t) {
            if (! Schema::hasColumn('resellers', 'nid_verified_at')) { $t->dateTime('nid_verified_at', 6)->nullable(); }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_ticket_messages');
        Schema::dropIfExists('reseller_tickets');
        Schema::dropIfExists('reseller_wallet_transactions');
        Schema::dropIfExists('reseller_activity');
        Schema::table('resellers', fn (Blueprint $t) => $t->dropColumn('nid_verified_at'));
    }
};
