<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Reseller API: several named keys and webhooks (one per website), and daily usage counters. Server-only tables. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reseller_api_keys', function (Blueprint $t) {
            $t->string('label', 60)->nullable();
        });
        Schema::table('reseller_webhooks', function (Blueprint $t) {
            $t->dropUnique(['reseller_id']);
            $t->index('reseller_id');
        });
        Schema::table('reseller_webhook_deliveries', function (Blueprint $t) {
            $t->uuid('webhook_id')->nullable();
            $t->index(['webhook_id', 'status']);
        });
        Schema::create('reseller_api_usage', function (Blueprint $t) {
            $t->uuid('key_id');
            $t->date('day');
            $t->unsignedInteger('requests')->default(0);
            $t->unsignedInteger('errors')->default(0);
            $t->primary(['key_id', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_api_usage');
        Schema::table('reseller_webhook_deliveries', function (Blueprint $t) {
            $t->dropIndex(['webhook_id', 'status']);
            $t->dropColumn('webhook_id');
        });
        Schema::table('reseller_webhooks', function (Blueprint $t) {
            $t->dropIndex(['reseller_id']);
            $t->unique('reseller_id');
        });
        Schema::table('reseller_api_keys', fn (Blueprint $t) => $t->dropColumn('label'));
    }
};
