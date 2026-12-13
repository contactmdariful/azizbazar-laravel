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
        Schema::create('announcement_bar', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('text')->nullable()->default(DB::raw('(\'\')'));
            $table->boolean('is_active')->default(true);
            $table->text('bg_color')->nullable();
            $table->text('text_color')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('announcement_bar');
    }
};
