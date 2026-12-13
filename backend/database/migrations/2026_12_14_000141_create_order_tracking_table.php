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
        Schema::create('order_tracking', function (Blueprint $table) {
            $table->uuid('order_id')->primary();
            $table->text('fbp')->nullable();
            $table->text('fbc')->nullable();
            $table->text('client_ip')->nullable();
            $table->text('user_agent')->nullable();
            $table->text('event_source_url')->nullable();
            $table->text('external_id')->nullable();
            $table->text('placed_event_id')->nullable();
            $table->dateTime('purchase_sent_at', 6)->nullable();
            $table->json('purchase_response')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->uuid('consent_choice_id')->nullable();
            $table->dateTime('purchase_event_time', 6)->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_tracking');
    }
};
