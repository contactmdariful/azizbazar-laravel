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
        Schema::create('purchase_notification_settings', function (Blueprint $table) {
            $table->boolean('id')->default(true)->primary();
            $table->boolean('enabled')->default(false);
            $table->text('mode')->default(DB::raw('(\'real\')'));
            $table->text('position')->default(DB::raw('(\'bottom-left\')'));
            $table->integer('display_seconds')->default(6);
            $table->integer('initial_delay_seconds')->default(8);
            $table->integer('interval_seconds')->default(25);
            $table->integer('max_per_session')->default(5);
            $table->json('page_targets')->default(DB::raw('(\'{}\')'));
            $table->json('real_statuses')->default(DB::raw('(\'["delivered"]\')'));
            $table->integer('real_lookback_days')->default(14);
            $table->boolean('show_location')->default(true);
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->uuid('updated_by')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('purchase_notification_settings');
    }
};
