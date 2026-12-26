<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Zabely parity (marketing): which ad / channel an order came from — the ad link's own tags,
// the referring site's host and the channel worked out from them. No personal data. Additive.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            foreach (['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as $c) {
                if (! Schema::hasColumn('orders', $c)) { $t->string($c, 200)->nullable(); }
            }
            if (! Schema::hasColumn('orders', 'src_channel')) { $t->string('src_channel', 30)->nullable()->index(); }
            if (! Schema::hasColumn('orders', 'src_referrer')) { $t->string('src_referrer', 120)->nullable(); }
            if (! Schema::hasColumn('orders', 'src_click')) { $t->string('src_click', 10)->nullable(); }
        });
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src_channel', 'src_referrer', 'src_click']));
    }
};
