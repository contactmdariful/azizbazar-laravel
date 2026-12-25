<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Landing Pages: revision history. One row per distinct saved state of a page (hash-deduplicated —
 * saving unchanged content never adds a row; see LandingPages::saveRevisionIfChanged), capped at
 * the most recent 30 per page. `custom_html`/`custom_css` are reserved, currently-unused columns
 * for a future custom-HTML page mode (`landing_pages` has no such mode yet) — kept here so adding
 * that mode later never requires another revisions-table migration.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Guarded per the 2026_12_24_000007 fix note: cheap insurance against this table also
        // already existing out-of-band, so this migration can complete and record itself as run.
        if (! Schema::hasTable('landing_page_revisions')) {
            Schema::create('landing_page_revisions', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('page_id');
                $table->string('title', 200);
                $table->string('status', 10);
                $table->char('hash', 64);
                $table->json('content');
                $table->text('custom_html')->nullable();
                $table->text('custom_css')->nullable();
                $table->uuid('created_by')->nullable();
                $table->dateTime('created_at', 6)->useCurrent();

                $table->index(['page_id', 'created_at']);
                $table->foreign('page_id')->references('id')->on('landing_pages')->cascadeOnDelete();
                $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('landing_page_revisions');
    }
};
