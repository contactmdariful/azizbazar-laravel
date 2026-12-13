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
        Schema::create('reseller_withdrawals', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('reseller_id');
            $table->decimal('amount', 20, 6);
            $table->text('method');
            $table->text('account_number');
            $table->text('account_name')->nullable();
            $table->text('note')->nullable();
            $table->text('status')->default(DB::raw('(\'pending\')'));
            $table->text('admin_note')->nullable();
            $table->text('transaction_ref')->nullable();
            $table->dateTime('processed_at', 6)->nullable();
            $table->uuid('processed_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['reseller_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_withdrawals');
    }
};
