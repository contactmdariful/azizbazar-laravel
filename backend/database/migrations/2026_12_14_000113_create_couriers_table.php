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
        Schema::create('couriers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('name');
            $table->text('code');
            $table->text('api_key')->nullable()->default(DB::raw('(\'\')'));
            $table->text('api_secret')->nullable()->default(DB::raw('(\'\')'));
            $table->text('location')->nullable();
            $table->boolean('is_active')->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->nullable()->useCurrent();
            $table->text('webhook_secret')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('couriers');
    }
};
