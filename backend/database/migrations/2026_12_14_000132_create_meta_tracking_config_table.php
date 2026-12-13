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
        Schema::create('meta_tracking_config', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('pixel_id')->nullable();
            $table->text('access_token')->nullable();
            $table->boolean('is_enabled')->nullable()->default(false);
            $table->text('test_event_code')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('meta_tracking_config');
    }
};
