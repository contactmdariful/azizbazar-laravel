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
        Schema::create('permissions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('key', 255);
            $table->text('label');
            $table->text('group_name')->default(DB::raw('(\'General\')'));
            $table->dateTime('created_at', 6)->useCurrent();
            $table->unique(['key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('permissions');
    }
};
