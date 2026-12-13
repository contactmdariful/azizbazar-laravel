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
        Schema::create('meta_event_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->text('event_name')->default(DB::raw('(\'Purchase\')'));
            $table->text('event_id')->nullable();
            $table->text('trigger')->nullable();
            $table->text('result');
            $table->integer('http_status')->nullable();
            $table->decimal('value', 20, 6)->nullable();
            $table->json('response')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->index(['order_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('meta_event_logs');
    }
};
