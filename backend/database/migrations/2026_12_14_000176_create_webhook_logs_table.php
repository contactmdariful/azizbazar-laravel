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
        Schema::create('webhook_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('source');
            $table->text('event')->nullable();
            $table->json('payload')->nullable();
            $table->text('status')->default(DB::raw('(\'received\')'));
            $table->text('courier_code')->nullable();
            $table->uuid('order_id')->nullable();
            $table->text('order_number')->nullable();
            $table->text('status_received')->nullable();
            $table->text('status_mapped')->nullable();
            $table->text('consignment_id')->nullable();
            $table->json('raw_payload')->nullable();
            $table->text('processing_notes')->nullable();
            $table->boolean('is_processed')->nullable()->default(false);
            $table->text('tracking_code')->nullable();
            $table->text('processing_result')->nullable();
            $table->text('error_message')->nullable();
            $table->json('request_headers')->nullable();
            $table->json('response_sent')->nullable();
            $table->text('ip_address')->nullable();
            $table->integer('retry_count')->nullable()->default(0);
            $table->dateTime('processed_at', 6)->nullable();
            $table->dateTime('updated_at', 6)->nullable()->useCurrent();
            $table->dateTime('created_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('webhook_logs');
    }
};
