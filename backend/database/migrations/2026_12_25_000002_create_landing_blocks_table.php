<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Landing Pages: "My blocks" — a small shared library of reusable saved sections (one or more
 * builder blocks a staff member saves once and re-inserts on any later page), distinct from the
 * seeded `landing_page_templates` catalog (full-page starting points). Stored as `blocks` (a JSON
 * array of the same Block[] shape as `landing_pages.tree`) rather than `section`, matching this
 * app's existing block-tree terminology.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('landing_blocks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name', 150);
            $table->json('blocks');
            $table->uuid('created_by')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();

            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('landing_blocks');
    }
};
