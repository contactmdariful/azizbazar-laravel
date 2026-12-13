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
        Schema::create('customer_auth_tokens', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('phone');
            $table->text('otp_code');
            $table->dateTime('expires_at', 6);
            $table->boolean('is_used')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_auth_tokens');
    }
};
