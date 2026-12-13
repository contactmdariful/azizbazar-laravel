<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Generated from the live schema by tools/pg2laravel.py (schema only, no data).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('courier_tracking_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->text('provider');
            $table->text('tracking_code')->nullable();
            $table->text('consignment_id')->nullable();
            $table->text('raw_status');
            $table->text('normalized_status');
            $table->text('message')->nullable();
            $table->dateTime('event_at', 6)->useCurrent();
            $table->dateTime('received_at', 6)->useCurrent();
            $table->text('source');
            $table->string('dedupe_key', 255);
            $table->json('raw_payload')->nullable();
            $table->uuid('recorded_by')->nullable();
            $table->unique(['dedupe_key']);
            $table->index(['order_id', 'event_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('courier_tracking_events');
    }
};
