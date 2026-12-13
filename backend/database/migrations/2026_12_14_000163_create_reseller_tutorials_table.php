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
        Schema::create('reseller_tutorials', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('title');
            $table->text('youtube_video_id');
            $table->integer('sort_order')->default(0);
            $table->boolean('is_published')->default(true);
            $table->uuid('created_by');
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->index(['sort_order', 'created_at', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_tutorials');
    }
};
