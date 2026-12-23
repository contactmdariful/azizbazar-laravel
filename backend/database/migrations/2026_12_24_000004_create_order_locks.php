<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Order locks: "who's working on this order" presence, ported from the Zabely sister codebase's
 * `order_locks` table (backend/database/migrations/2026_12_21_000100_create_order_locks.php there).
 *
 * This is a small, polling-based presence table — no websocket/broadcast infra, no queue worker.
 * A row means "this staff member currently has this order open"; `App\Functions\OrderLock`
 * owns all reads/writes (acquire/release/list), heartbeat-refreshed every 30s by the admin UI and
 * cleaned up (rows stale >10 min deleted) on every `list` call. See OrderLock.php for the full
 * acquire/force-takeover semantics.
 *
 * Scope: this table and its handler are admin-panel-only. Nothing here is read or written by
 * ManageResellers::placeOrder, the reseller dashboard, or any storefront-facing code path.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('order_locks')) {
            return;
        }
        Schema::create('order_locks', function (Blueprint $table) {
            $table->string('order_id', 36)->primary();
            $table->string('user_id', 36);
            $table->string('user_name', 120);
            $table->dateTime('locked_at');
            $table->dateTime('last_seen');
            $table->index('user_id');
            $table->index('last_seen');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_locks');
    }
};
