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
        Schema::create('sms_logs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('phone');
            $table->text('message');
            $table->text('status')->default(DB::raw('(\'pending\')'));
            $table->json('response')->nullable();
            $table->uuid('order_id')->nullable();
            $table->text('order_number')->nullable();
            $table->text('phone_number')->nullable();
            $table->text('error_message')->nullable();
            $table->text('template')->nullable();
            $table->text('type')->nullable()->default(DB::raw('(\'order\')'));
            $table->text('provider')->nullable()->default(DB::raw('(\'sms\')'));
            $table->json('provider_response')->nullable();
            $table->dateTime('sent_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sms_logs');
    }
};
