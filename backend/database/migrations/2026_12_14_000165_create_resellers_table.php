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
        Schema::create('resellers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id');
            $table->text('full_name');
            $table->text('phone');
            $table->text('email')->nullable();
            $table->text('business_name');
            $table->text('page_url')->nullable();
            $table->text('address')->nullable();
            $table->text('nid_number')->nullable();
            $table->text('status')->default(DB::raw('(\'pending\')'));
            $table->text('admin_note')->nullable();
            $table->decimal('wallet_balance', 20, 6)->default(0);
            $table->decimal('pending_balance', 20, 6)->default(0);
            $table->decimal('total_withdrawn', 20, 6)->default(0);
            $table->dateTime('approved_at', 6)->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('avatar_url')->nullable();
            $table->dateTime('phone_verified_at', 6)->nullable();
            $table->dateTime('email_verified_at', 6)->nullable();
            $table->unique(['user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resellers');
    }
};
