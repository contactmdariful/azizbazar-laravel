<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Parcels a reseller booked with their own courier: Aziz Bazar only packs them and hands them over. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('orders', 'courier_self_booked')) {
            Schema::table('orders', fn (Blueprint $t) => $t->boolean('courier_self_booked')->default(false));
        }
        if (! Schema::hasColumn('orders', 'external_courier')) {
            Schema::table('orders', fn (Blueprint $t) => $t->string('external_courier', 60)->nullable());
        }
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn(['courier_self_booked', 'external_courier']));
    }
};
