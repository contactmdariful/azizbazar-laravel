<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reseller product-sync API (Phase 9): one active key per reseller, premium-gated, lets
 * a reseller's own website pull the live reseller-enabled product catalog (the same set
 * `product_reseller_prices` already exposes to the Catalog/New Order screens) instead of
 * entering products one by one. Only the hash is stored -- the plaintext key is shown to
 * the reseller once, at generation time, exactly like how most API providers do it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reseller_api_keys', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('reseller_id');
            $table->string('key_prefix', 12); // shown in the UI so the reseller can recognize which key this is
            $table->string('key_hash', 64); // sha256 of the full key -- the plaintext is never stored
            $table->dateTime('last_used_at', 6)->nullable();
            $table->dateTime('revoked_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index('reseller_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_api_keys');
    }
};
