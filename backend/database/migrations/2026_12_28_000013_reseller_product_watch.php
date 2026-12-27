<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Product change tracking for the Reseller API: a fingerprint per reseller product (stock/price and content),
 * compared every minute to push product webhooks and to make `updated_since` exact. Server-only tables.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reseller_product_state', function (Blueprint $t) {
            $t->uuid('product_id')->primary();
            $t->boolean('available')->default(true);
            $t->string('inv_sig', 64);
            $t->string('content_sig', 64);
            $t->dateTime('inv_changed_at', 6)->nullable();
            $t->dateTime('content_changed_at', 6)->nullable();
            $t->dateTime('created_at', 6)->useCurrent();
            $t->index('inv_changed_at');
            $t->index('content_changed_at');
        });
        Schema::table('reseller_webhook_deliveries', function (Blueprint $t) {
            $t->uuid('product_id')->nullable();
            $t->longText('ref_ids')->nullable(); // product ids for inventory.updated
            $t->index(['reseller_id', 'status', 'event']);
        });
    }

    public function down(): void
    {
        Schema::table('reseller_webhook_deliveries', function (Blueprint $t) {
            $t->dropIndex(['reseller_id', 'status', 'event']);
            $t->dropColumn(['product_id', 'ref_ids']);
        });
        Schema::dropIfExists('reseller_product_state');
    }
};
