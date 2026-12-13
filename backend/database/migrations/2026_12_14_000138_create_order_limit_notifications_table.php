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
        Schema::create('order_limit_notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('phone');
            $table->text('customer_name')->nullable();
            $table->dateTime('notify_at', 6);
            $table->boolean('is_sent')->default(false);
            $table->dateTime('sent_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_limit_notifications');
    }
};
