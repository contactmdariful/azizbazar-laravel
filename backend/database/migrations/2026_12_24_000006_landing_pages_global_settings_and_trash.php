<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Landing Pages: soft-delete (Trash/Restore, matching Zabely's All/Live/Draft/Scheduled/Trash
// filter tabs) so "move to trash" is recoverable rather than a permanent delete. Global page
// settings (sticky order bar, floating WhatsApp/Call buttons, default share image/button text)
// continue the existing site_settings key/value convention (key = 'landing_global'), same as
// 'landing_ai' — no new settings table needed.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->dateTime('deleted_at', 6)->nullable()->after('published_at');
        });
    }

    public function down(): void
    {
        Schema::table('landing_pages', function (Blueprint $table) {
            $table->dropColumn('deleted_at');
        });
    }
};
