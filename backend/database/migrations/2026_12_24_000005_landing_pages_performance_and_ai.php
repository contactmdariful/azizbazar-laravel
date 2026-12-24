<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Landing Pages: "Performance" (per-page view/order tracking) and "AI Builder" (usage log for the
// admin-configured Anthropic key). Settings themselves live in the existing site_settings table
// (key = 'landing_ai'), matching how payment_gateway credentials are already stored there — no new
// settings table needed.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            // Lifetime view counter (cheap, matches products.views-style counters elsewhere); the
            // day-level breakdown needed for the 7/30/90-day Performance ranges lives in
            // landing_page_views below, same split Zabely uses.
            $table->unsignedInteger('views')->default(0)->after('combo_price');
            // Which template (if any) a page was created from, so Performance can show a
            // per-template breakdown. Null for blank or AI-generated pages.
            $table->uuid('template_id')->nullable()->after('views');
            $table->foreign('template_id')->references('id')->on('landing_page_templates')->nullOnDelete();
        });

        Schema::create('landing_page_views', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('page_id');
            $table->date('day');
            $table->unsignedInteger('views')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();

            $table->unique(['page_id', 'day']);
            $table->foreign('page_id')->references('id')->on('landing_pages')->cascadeOnDelete();
        });

        // One row per AI Builder call (settings_get/save are not runs) — lets the admin settings
        // page show this month's estimated spend and today's/this month's run counts, same shape
        // as Zabely's landing_ai_runs.
        Schema::create('landing_ai_runs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('user_id')->nullable();
            $table->string('kind', 20); // generate | test
            $table->string('model', 60);
            $table->unsignedInteger('tokens_in')->default(0);
            $table->unsignedInteger('tokens_out')->default(0);
            $table->unsignedBigInteger('cost_micro')->default(0); // estimated cost in millionths of a USD
            $table->boolean('ok')->default(false);
            $table->dateTime('created_at', 6)->useCurrent();

            $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('landing_ai_runs');
        Schema::dropIfExists('landing_page_views');
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->dropForeign(['template_id']);
            $table->dropColumn(['views', 'template_id']);
        });
    }
};
