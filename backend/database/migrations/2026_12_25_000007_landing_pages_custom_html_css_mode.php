<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Zabely parity (ধাপ ৩২+): "Paste your own HTML instead" full custom-HTML mode + page-scoped
// Custom CSS -- the two real gaps left over from the earlier builder-UX audit (ধাপ ২১/২২).
// `landing_page_revisions.custom_html`/`custom_css` already existed as reserved/unused columns
// (2026_12_25_000003); this migration adds the live columns on `landing_pages` itself. Purely
// additive and nullable/defaulted -- every existing row (and every existing SELECT *) is
// unaffected until the application code (next commit) starts reading/writing them.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            // 'builder' = the normal block-tree canvas (unchanged default/behaviour for every
            // existing page); 'html' = the whole page is the raw `custom_html` below, with the
            // existing order-form auto-injected under it on the public render.
            $table->string('mode', 10)->default('builder')->after('template_id');
            $table->mediumText('custom_html')->nullable()->after('mode');
            // Applied on the public page only, scoped to that page's own root element id so one
            // page's CSS can never leak into another page or into the admin shell.
            $table->mediumText('custom_css')->nullable()->after('custom_html');
        });
    }

    public function down(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->dropColumn(['mode', 'custom_html', 'custom_css']);
        });
    }
};
