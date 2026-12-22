<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Web push (no native app yet): subscriptions per browser/device, tagged by audience
// (customer / reseller / staff) so an admin broadcast can target one or more groups.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('push_subscriptions', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('audience', 20); // customer | reseller | staff
            $table->uuid('subscriber_id')->nullable(); // resellers.id or users.id; null for anonymous storefront visitors
            $table->text('endpoint');
            $table->string('endpoint_hash', 64)->unique(); // sha256(endpoint) for fast, size-bounded uniqueness lookups
            $table->string('p256dh');
            $table->string('auth');
            $table->string('user_agent', 300)->nullable();
            $table->timestamps();

            $table->index(['audience', 'subscriber_id']);
        });

        Schema::create('push_broadcasts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('title', 150);
            $table->string('body', 500);
            $table->string('url', 500)->nullable();
            $table->string('audience', 30); // all | customer | reseller | staff (comma-free single value; multi-target sends one row per audience)
            $table->unsignedInteger('sent_count')->default(0);
            $table->unsignedInteger('failed_count')->default(0);
            $table->uuid('created_by')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('push_broadcasts');
        Schema::dropIfExists('push_subscriptions');
    }
};
