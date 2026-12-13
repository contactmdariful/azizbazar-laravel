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
        Schema::create('pickup_batches', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('batch_number', 255);
            $table->date('pickup_date');
            $table->uuid('courier_id')->nullable();
            $table->text('status')->default(DB::raw('(\'draft\')'));
            $table->text('rider_name')->nullable();
            $table->text('rider_phone')->nullable();
            $table->text('notes')->nullable();
            $table->integer('parcel_count')->default(0);
            $table->integer('handed_count')->default(0);
            $table->uuid('created_by')->nullable();
            $table->text('created_by_name')->nullable();
            $table->dateTime('handed_over_at', 6)->nullable();
            $table->uuid('handed_over_by')->nullable();
            $table->text('handed_over_by_name')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->unique(['batch_number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pickup_batches');
    }
};
