<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Clicks on the site's WhatsApp / Call / Messenger links per day, page and ad (Reports → Sources & Ads). Server-only. */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('contact_clicks')) {
            return;
        }
        Schema::create('contact_clicks', function (Blueprint $t) {
            $t->id();
            $t->date('day');
            $t->string('channel', 20);
            $t->string('page', 120);
            $t->string('src_channel', 40)->nullable();
            $t->string('ad_key', 60)->nullable();
            $t->unsignedInteger('clicks')->default(0);
            $t->unique(['day', 'channel', 'page', 'src_channel', 'ad_key'], 'contact_clicks_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_clicks');
    }
};
