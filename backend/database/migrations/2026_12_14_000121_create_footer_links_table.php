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
        Schema::create('footer_links', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('title_en');
            $table->text('url');
            $table->text('group_name_en')->default(DB::raw('(\'Links\')'));
            $table->integer('sort_order')->default(0);
            $table->boolean('is_active')->nullable()->default(true);
            $table->dateTime('created_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('footer_links');
    }
};
