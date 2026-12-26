<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** ad_purchase_events: which confirmed orders were already reported to an ad platform (TikTok Events API). Zabely parity. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('ad_purchase_events')) {
            Schema::create('ad_purchase_events', function (Blueprint $t) {
                $t->string('order_id', 36);
                $t->string('platform', 20);
                $t->string('event_id', 100);
                $t->string('status', 20)->default('pending');
                $t->unsignedSmallInteger('retry_count')->default(0);
                $t->text('error_message')->nullable();
                $t->dateTime('last_try_at')->nullable();
                $t->dateTime('sent_at')->nullable();
                $t->primary(['order_id', 'platform']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ad_purchase_events');
    }
};
