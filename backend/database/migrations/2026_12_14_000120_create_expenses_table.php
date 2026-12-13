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
        Schema::create('expenses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('category_id')->nullable();
            $table->decimal('amount', 20, 6)->default(0);
            $table->text('description')->nullable();
            $table->date('date')->default(DB::raw('(CURRENT_DATE)'));
            $table->date('expense_date')->nullable()->default(DB::raw('(CURRENT_DATE)'));
            $table->text('reference')->nullable();
            $table->boolean('is_paid')->nullable()->default(true);
            $table->text('payment_method')->nullable();
            $table->text('notes')->nullable();
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->nullable()->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
    }
};
