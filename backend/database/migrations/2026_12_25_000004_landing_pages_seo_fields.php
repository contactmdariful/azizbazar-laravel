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
        // Guarded per the 2026_12_24_000007 fix note (migrate was silently aborting on an earlier
        // migration in the batch, so this one never actually ran in production before that fix) --
        // added column-by-column so a partial prior application of any of these four still lets
        // the rest apply cleanly instead of the whole migration throwing again.
        Schema::table('landing_pages', function (Blueprint $table) {
            if (! Schema::hasColumn('landing_pages', 'seo_title')) { $table->string('seo_title', 200)->nullable()->after('title'); }
            if (! Schema::hasColumn('landing_pages', 'seo_description')) { $table->string('seo_description', 500)->nullable()->after('seo_title'); }
            if (! Schema::hasColumn('landing_pages', 'og_image')) { $table->string('og_image', 500)->nullable()->after('seo_description'); }
            if (! Schema::hasColumn('landing_pages', 'noindex')) { $table->boolean('noindex')->default(false)->after('og_image'); }
        });
    }

    public function down(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->dropColumn(['seo_title', 'seo_description', 'og_image', 'noindex']);
        });
    }
};
