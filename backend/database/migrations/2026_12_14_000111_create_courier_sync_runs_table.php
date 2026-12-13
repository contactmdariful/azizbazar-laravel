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
        Schema::create('courier_sync_runs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('token');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('used_at', 6)->nullable();
            $table->integer('checked')->nullable();
            $table->integer('updated')->nullable();
            $table->integer('errors')->nullable();
            $table->unique(['token']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('courier_sync_runs');
    }
};
