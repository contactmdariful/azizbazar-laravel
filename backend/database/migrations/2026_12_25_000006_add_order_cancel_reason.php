<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Zabely parity: why staff cancelled an order (no answer, fake, changed mind, price, duplicate,
// out of stock, delivery time, other) — recorded for reporting. Nullable/additive only; the
// column is written exclusively by the admin status-change UI (Orders.tsx / OrderCardView.tsx),
// never by ManageResellers::placeOrder() or the storefront checkout, so those are unaffected.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->string('cancel_reason', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn('cancel_reason'));
    }
};
