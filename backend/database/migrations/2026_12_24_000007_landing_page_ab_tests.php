<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Landing Pages: A/B testing (Performance page). A "test" pairs an existing page (A, the one
// visitors actually land on) with an alternate page (B) whose content is shown instead of A's own,
// at A's own URL — no redirect, same shape as Zabely's Performance-page A/B feature. One test
// config per page A (unique page_a_id); Start/Stop just flips `status`, no new row per run.
// Visits and orders are tagged by which variant a visitor actually saw so Performance can split
// results; a page with no test row behaves exactly as before — variant defaults to 'a' and
// orders.ab_variant stays null, the pre-existing single-variant path, unchanged.
return new class extends Migration
{
    public function up(): void
    {
        // Phase 4 fix (2026-12-25): this migration was found to be silently blocking every single
        // deploy's `artisan migrate --force` since it first shipped -- `landing_page_ab_tests`
        // existed in production (almost certainly created out-of-band at some point, outside the
        // normal migrate flow) without a matching `migrations` table row, so `Schema::create()`
        // below threw "table already exists" on every run and Laravel aborted the ENTIRE migrate
        // batch right there -- meaning every migration dated after this one (theme tokens,
        // permission keys, landing_blocks, revisions, and Phase 4's SEO fields) never actually
        // applied to production across Phases 1-4, despite every deploy reporting green (the smoke
        // test only checks HTTP status codes, not schema state). Guarding every statement here with
        // an existence check lets this migration finally complete (and record itself as run)
        // regardless of which pieces already exist, unblocking everything queued behind it.
        if (! Schema::hasTable('landing_page_ab_tests')) {
            Schema::create('landing_page_ab_tests', function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('page_a_id');
                $table->uuid('page_b_id');
                $table->unsignedTinyInteger('split_percent')->default(50); // % of visitors shown page B
                $table->string('status', 10)->default('draft'); // draft | running | stopped
                $table->dateTime('started_at', 6)->nullable();
                $table->dateTime('stopped_at', 6)->nullable();
                $table->dateTime('created_at', 6)->useCurrent();
                $table->dateTime('updated_at', 6)->useCurrent();

                $table->unique('page_a_id');
                $table->foreign('page_a_id')->references('id')->on('landing_pages')->cascadeOnDelete();
                $table->foreign('page_b_id')->references('id')->on('landing_pages')->cascadeOnDelete();
            });
        }

        if (! Schema::hasColumn('landing_page_views', 'variant')) {
            Schema::table('landing_page_views', function (Blueprint $table) {
                $table->char('variant', 1)->default('a')->after('day');
            });
        }
        $hasVariantUnique = collect(Schema::getIndexes('landing_page_views'))
            ->contains(fn ($idx) => $idx['columns'] === ['page_id', 'day', 'variant'] && $idx['unique']);
        if (! $hasVariantUnique) {
            $indexes = collect(Schema::getIndexes('landing_page_views'));
            $hasOldUnique = $indexes->contains(fn ($idx) => $idx['columns'] === ['page_id', 'day'] && $idx['unique']);
            // MariaDB refuses to drop an index that's the only one backing page_id's foreign key
            // (found live: "Cannot drop index ... needed in a foreign key constraint") -- the old
            // unique(page_id, day) is exactly that index here, since `day` isn't itself indexed
            // separately. Add a plain supporting index on page_id first so the FK survives the swap,
            // then drop it again afterwards once the new unique(page_id, day, variant) -- which also
            // starts with page_id -- can take over that job.
            $hasPlainPageIdIndex = $indexes->contains(fn ($idx) => $idx['columns'][0] === 'page_id' && ! $idx['unique'] && ! $idx['primary']);
            if ($hasOldUnique && ! $hasPlainPageIdIndex) {
                Schema::table('landing_page_views', function (Blueprint $table) {
                    $table->index('page_id', 'landing_page_views_page_id_fk_tmp');
                });
            }
            Schema::table('landing_page_views', function (Blueprint $table) use ($hasOldUnique) {
                if ($hasOldUnique) { $table->dropUnique(['page_id', 'day']); }
                $table->unique(['page_id', 'day', 'variant']);
            });
            if (collect(Schema::getIndexes('landing_page_views'))->contains('name', 'landing_page_views_page_id_fk_tmp')) {
                Schema::table('landing_page_views', function (Blueprint $table) {
                    $table->dropIndex('landing_page_views_page_id_fk_tmp');
                });
            }
        }

        if (! Schema::hasColumn('orders', 'ab_variant')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->char('ab_variant', 1)->nullable()->after('landing_page_id');
            });
        }
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn('ab_variant');
        });
        Schema::table('landing_page_views', function (Blueprint $table) {
            $table->dropUnique(['page_id', 'day', 'variant']);
            $table->unique(['page_id', 'day']);
            $table->dropColumn('variant');
        });
        Schema::dropIfExists('landing_page_ab_tests');
    }
};
