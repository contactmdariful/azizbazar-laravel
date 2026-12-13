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
        Schema::create('order_returns', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->text('reason')->nullable();
            $table->text('return_tracking')->nullable();
            $table->text('initiated_source')->default(DB::raw('(\'staff\')'));
            $table->dateTime('received_at', 6)->nullable();
            $table->uuid('received_by')->nullable();
            $table->text('received_by_name')->nullable();
            $table->text('packaging_condition')->nullable();
            $table->text('receive_note')->nullable();
            $table->dateTime('disposition_applied_at', 6)->nullable();
            $table->uuid('disposition_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['order_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_returns');
    }
};
