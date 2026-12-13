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
        Schema::create('order_events', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->text('event_type');
            $table->text('field')->nullable();
            $table->text('from_value')->nullable();
            $table->text('to_value')->nullable();
            $table->text('reason')->nullable();
            $table->text('note')->nullable();
            $table->text('source')->default(DB::raw('(\'staff\')'));
            $table->uuid('actor_id')->nullable();
            $table->text('actor_name')->nullable();
            $table->json('metadata')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->index(['order_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_events');
    }
};
