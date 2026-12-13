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
        Schema::create('manual_payment_methods', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->string('slug', 255);
            $table->text('logo_url')->nullable();
            $table->text('payment_number');
            $table->text('account_type')->default(DB::raw('(\'personal\')'));
            $table->text('instructions_bn')->nullable();
            $table->boolean('is_enabled')->default(true);
            $table->integer('sort_order')->default(0);
            $table->boolean('require_transaction_id')->default(true);
            $table->boolean('require_sender_number')->default(true);
            $table->boolean('allow_screenshot')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['slug']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('manual_payment_methods');
    }
};
