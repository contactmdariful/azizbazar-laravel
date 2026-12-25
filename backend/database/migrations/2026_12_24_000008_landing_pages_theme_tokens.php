<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Landing Pages: a small, page-level reusable colour-token system ("Theme colours": primary,
// background, text, muted — same idea as Zabely's per-page theme.accent/bg/text/muted tokens
// read in frontend/src/pages/admin/LandingPageEditor.tsx's "Colours and style" panel). Stored as
// its own nullable JSON column (not stuffed into `tree`) so the builder's block tree keeps its
// existing flat Block[] shape untouched. Builder lets the admin set these once and then
// "quick-apply" a token's value into any block's own color/background field (one-click fill, not
// a live-bound reference — see LandingPageBuilder.tsx StyleFields for why: a true live-binding
// token system would require storing a token id instead of a literal colour in every block style
// and re-resolving it at render time, a larger schema/renderer change intentionally deferred).
return new class extends Migration
{
    public function up(): void
    {
        // Guarded per the 2026_12_24_000007 fix note: cheap insurance against this column also
        // already existing out-of-band, so this migration can complete and record itself as run.
        if (! Schema::hasColumn('landing_pages', 'theme')) {
            Schema::table('landing_pages', function (Blueprint $table) {
                $table->json('theme')->nullable()->after('tree');
            });
        }
    }

    public function down(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->dropColumn('theme');
        });
    }
};
