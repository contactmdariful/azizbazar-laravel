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

        Schema::table('landing_page_views', function (Blueprint $table) {
            $table->char('variant', 1)->default('a')->after('day');
        });
        Schema::table('landing_page_views', function (Blueprint $table) {
            $table->dropUnique(['page_id', 'day']);
            $table->unique(['page_id', 'day', 'variant']);
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->char('ab_variant', 1)->nullable()->after('landing_page_id');
        });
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
