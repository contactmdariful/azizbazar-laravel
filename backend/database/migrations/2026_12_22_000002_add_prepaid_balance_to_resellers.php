<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Prepaid wallet resellers top up (via Uddokta Pay) to cover delivery charge + packaging
// cost upfront on the default Aziz-Bazar-courier path (no product cost is ever prepaid
// there — only white-label-courier orders, Phase 8, will require prepaying product cost).
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('resellers', function (Blueprint $table) {
            $table->decimal('prepaid_balance', 20, 6)->default(0)->after('wallet_balance');
        });
    }

    public function down(): void
    {
        Schema::table('resellers', function (Blueprint $table) {
            $table->dropColumn('prepaid_balance');
        });
    }
};
