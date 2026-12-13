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
        Schema::create('reseller_payout_otps', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->json('payload');
            $table->text('sent_to');
            $table->text('code_hash');
            $table->dateTime('expires_at', 6);
            $table->integer('attempts')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_payout_otps');
    }
};
