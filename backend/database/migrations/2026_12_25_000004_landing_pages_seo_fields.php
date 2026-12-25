<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 4 (spec-driven completion): per-page SEO fields.
 *
 * Genuine gap found while auditing Phase 4 — there was no per-page SEO storage at all (only the
 * static default title/description baked into the built frontend/index.html at build time), so
 * every published landing page shared Aziz Bazar's generic storefront title/description/OG image
 * when shared on Facebook/WhatsApp. All four columns are nullable/defaulted, so every existing
 * page keeps working unchanged until an admin fills them in (LandingPageSeoController falls back
 * to the page's own title + the "default_share_image" global setting already in place).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->string('seo_title', 200)->nullable()->after('title');
            $table->string('seo_description', 500)->nullable()->after('seo_title');
            $table->string('og_image', 500)->nullable()->after('seo_description');
            $table->boolean('noindex')->default(false)->after('og_image');
        });
    }

    public function down(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->dropColumn(['seo_title', 'seo_description', 'og_image', 'noindex']);
        });
    }
};
