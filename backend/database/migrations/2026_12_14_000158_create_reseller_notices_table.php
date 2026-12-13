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
        Schema::create('reseller_notices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('title');
            $table->text('message');
            $table->text('priority')->default(DB::raw('(\'normal\')'));
            $table->uuid('target_reseller_id')->nullable();
            $table->dateTime('starts_at', 6)->useCurrent();
            $table->dateTime('ends_at', 6)->nullable();
            $table->boolean('is_active')->default(true);
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['is_active', 'starts_at', 'ends_at']);
            $table->index(['target_reseller_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_notices');
    }
};
