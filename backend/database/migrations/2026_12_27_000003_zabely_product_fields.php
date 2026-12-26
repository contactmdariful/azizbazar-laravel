<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Zabely parity (product editor): the product-page extras Zabely's editor saves, and a photo per
// size/colour. Additive and nullable; the shop does not read the extras yet.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $t) {
            foreach (['short_description' => 'text', 'description_html' => 'longText', 'warranty_text' => 'text', 'warranty_terms' => 'text'] as $c => $type) {
                if (! Schema::hasColumn('products', $c)) { $t->{$type}($c)->nullable(); }
            }
            if (! Schema::hasColumn('products', 'offer_ends_at')) { $t->dateTime('offer_ends_at', 6)->nullable(); }
            foreach (['faqs', 'highlights', 'quantity_tiers', 'cross_sell_ids'] as $c) {
                if (! Schema::hasColumn('products', $c)) { $t->json($c)->nullable(); }
            }
        });
        Schema::table('product_variants', function (Blueprint $t) {
            if (! Schema::hasColumn('product_variants', 'image_url')) { $t->text('image_url')->nullable(); }
        });
    }

    public function down(): void
    {
        Schema::table('product_variants', fn (Blueprint $t) => $t->dropColumn('image_url'));
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn(['short_description', 'description_html', 'warranty_text', 'warranty_terms', 'offer_ends_at',
            'faqs', 'highlights', 'quantity_tiers', 'cross_sell_ids']));
    }
};
