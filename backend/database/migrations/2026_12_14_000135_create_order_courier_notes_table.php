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
        Schema::create('order_courier_notes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->text('source')->default(DB::raw('(\'staff\')'));
            $table->text('reason')->nullable();
            $table->text('courier_status')->nullable();
            $table->text('note');
            $table->boolean('requires_follow_up')->default(false);
            $table->dateTime('follow_up_at', 6)->nullable();
            $table->dateTime('resolved_at', 6)->nullable();
            $table->uuid('resolved_by')->nullable();
            $table->text('resolved_by_name')->nullable();
            $table->text('resolution')->nullable();
            $table->uuid('created_by')->nullable();
            $table->text('created_by_name')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->uuid('provider_event_id')->nullable();
            $table->text('provider')->nullable();
            $table->dateTime('occurred_at', 6)->nullable();
            $table->index(['order_id', 'created_at']);
            $table->index(['order_id']);
            $table->unique(['provider_event_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_courier_notes');
    }
};
