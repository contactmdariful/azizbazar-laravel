<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// The shop already asked for this number to know when its cached data is old; the table was never created.
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('storefront_revision')) {
            Schema::create('storefront_revision', function (Blueprint $table) {
                $table->unsignedInteger('id')->primary();
                $table->unsignedBigInteger('rev')->default(1);
                $table->dateTime('updated_at')->nullable();
            });
            DB::table('storefront_revision')->insert(['id' => 1, 'rev' => 1]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('storefront_revision');
    }
};
