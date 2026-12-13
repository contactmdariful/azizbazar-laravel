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
        Schema::create('reseller_payout_accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('reseller_id');
            $table->string('method', 255);
            $table->text('account_number');
            $table->text('account_name')->nullable();
            $table->text('bank_name')->nullable();
            $table->text('branch_name')->nullable();
            $table->text('routing_number')->nullable();
            $table->boolean('allow_edit')->default(false);
            $table->dateTime('verified_at', 6)->useCurrent();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['reseller_id', 'method']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_payout_accounts');
    }
};
