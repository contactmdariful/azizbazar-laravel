<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Reseller order notes live in order_courier_notes (source reseller / reseller_rider); staff notes can be shown to the reseller. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_courier_notes', function (Blueprint $t) {
            $t->boolean('visible_to_reseller')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('order_courier_notes', fn (Blueprint $t) => $t->dropColumn('visible_to_reseller'));
    }
};
