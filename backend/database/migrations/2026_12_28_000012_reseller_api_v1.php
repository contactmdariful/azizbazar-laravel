<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reseller API v1: idempotent orders from resellers' own websites, and signed webhooks for order changes.
 * All tables here are server-only (not in schema_meta.json, so the data gateway never exposes them).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            // The reseller's own order id (e.g. WooCommerce order #1234). Unique per reseller, so a retried request never creates a second order.
            $t->string('reseller_external_id', 100)->nullable();
            $t->unique(['reseller_id', 'reseller_external_id'], 'orders_reseller_external_unique');
        });

        Schema::create('reseller_api_idempotency', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('reseller_id');
            $t->string('idem_key', 120);
            $t->string('request_hash', 64);
            $t->uuid('order_id')->nullable();
            $t->dateTime('created_at', 6)->useCurrent();
            $t->unique(['reseller_id', 'idem_key']);
        });

        Schema::create('reseller_webhooks', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('reseller_id')->unique();
            $t->string('url', 500);
            $t->string('secret', 80);
            $t->boolean('is_active')->default(true);
            $t->unsignedInteger('consecutive_failures')->default(0);
            $t->dateTime('created_at', 6)->useCurrent();
            $t->dateTime('updated_at', 6)->useCurrent();
        });

        Schema::create('reseller_webhook_state', function (Blueprint $t) {
            $t->uuid('order_id')->primary();
            $t->uuid('reseller_id');
            $t->string('signature', 64);
            $t->unsignedInteger('team_notes')->default(0);
            $t->dateTime('updated_at', 6)->useCurrent();
            $t->index('reseller_id');
        });

        Schema::create('reseller_webhook_deliveries', function (Blueprint $t) {
            $t->uuid('id')->primary();
            $t->uuid('reseller_id');
            $t->string('event', 40);
            $t->uuid('order_id')->nullable();
            $t->longText('payload');
            $t->string('status', 12)->default('pending'); // pending | sent | failed
            $t->unsignedSmallInteger('attempts')->default(0);
            $t->dateTime('next_attempt_at', 6)->nullable();
            $t->unsignedSmallInteger('response_code')->nullable();
            $t->string('response_excerpt', 300)->nullable();
            $t->dateTime('delivered_at', 6)->nullable();
            $t->dateTime('created_at', 6)->useCurrent();
            $t->index(['status', 'next_attempt_at']);
            $t->index(['reseller_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_webhook_deliveries');
        Schema::dropIfExists('reseller_webhook_state');
        Schema::dropIfExists('reseller_webhooks');
        Schema::dropIfExists('reseller_api_idempotency');
        Schema::table('orders', function (Blueprint $t) {
            $t->dropUnique('orders_reseller_external_unique');
            $t->dropColumn('reseller_external_id');
        });
    }
};
