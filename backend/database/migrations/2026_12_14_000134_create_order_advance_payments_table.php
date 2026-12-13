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
        Schema::create('order_advance_payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->uuid('customer_id')->nullable();
            $table->decimal('required_amount', 20, 6)->default(0);
            $table->uuid('payment_method_id')->nullable();
            $table->text('transaction_id')->nullable();
            $table->text('sender_mobile')->nullable();
            $table->text('screenshot_url')->nullable();
            $table->text('customer_note')->nullable();
            $table->text('admin_note')->nullable();
            $table->text('rejection_reason')->nullable();
            $table->string('verification_status', 255)->default('submitted');
            $table->dateTime('submitted_at', 6)->nullable()->useCurrent();
            $table->dateTime('verified_at', 6)->nullable();
            $table->uuid('verified_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['order_id']);
            $table->index(['verification_status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_advance_payments');
    }
};
