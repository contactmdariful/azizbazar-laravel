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
        Schema::create('email_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('provider')->default(DB::raw('(\'resend\')'));
            $table->boolean('enabled')->default(false);
            $table->text('resend_api_key')->nullable();
            $table->text('from_name')->default(DB::raw('(\'Aziz Bazar\')'));
            $table->text('from_email')->nullable();
            $table->text('reply_to')->nullable();
            $table->boolean('send_password_reset')->default(true);
            $table->boolean('send_order_updates')->default(true);
            $table->boolean('send_reseller_notices')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('email_settings');
    }
};
