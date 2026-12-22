<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Tracks Uddokta Pay top-ups into a reseller's prepaid_balance, separate from the
// generic order-scoped `payments` table (which has no reseller_id column).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reseller_topups', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('reseller_id');
            $table->decimal('amount', 20, 6);
            $table->string('invoice_id')->nullable()->unique();
            $table->string('status', 20)->default('pending'); // pending | completed | failed
            $table->string('gateway', 30)->default('uddoktapay');
            $table->timestamps();

            $table->foreign('reseller_id')->references('id')->on('resellers')->cascadeOnDelete();
            $table->index(['reseller_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_topups');
    }
};
