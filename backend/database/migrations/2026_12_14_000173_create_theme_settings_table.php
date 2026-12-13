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
        Schema::create('theme_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('primary_color')->nullable()->default(DB::raw('(\'#3B82F6\')'));
            $table->text('accent_color')->nullable()->default(DB::raw('(\'#14B8A6\')'));
            $table->text('font_family')->nullable()->default(DB::raw('(\'Inter\')'));
            $table->text('border_radius')->nullable()->default(DB::raw('(\'0.625rem\')'));
            $table->boolean('dark_mode')->nullable()->default(false);
            $table->text('custom_css')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('theme_settings');
    }
};
