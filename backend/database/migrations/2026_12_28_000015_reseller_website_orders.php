<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Orders sent from a reseller's own website ("Send to Aziz Bazar"):
 *  - where an order came from (panel / landing page / website API / Shopify / CSV), which site and the site's own order number;
 *  - money the customer already paid the reseller (advance / online payment), so the courier only collects the rest,
 *    and the part of it Aziz Bazar holds from prepaid when the advance is more than the reseller's profit;
 *  - Shopify store connections (server-only table, access token stored encrypted).
 */
return new class extends Migration
{
    public function up(): void
    {
        // Safe to run again after a partial run (MySQL/MariaDB do not roll back schema changes).
        $cols = ['order_source' => fn (Blueprint $t) => $t->string('order_source', 20)->nullable(),
            'source_site' => fn (Blueprint $t) => $t->string('source_site', 190)->nullable(),
            'external_number' => fn (Blueprint $t) => $t->string('external_number', 100)->nullable(),
            'reseller_customer_paid' => fn (Blueprint $t) => $t->decimal('reseller_customer_paid', 20, 6)->default(0),
            'reseller_advance_prepaid' => fn (Blueprint $t) => $t->decimal('reseller_advance_prepaid', 20, 6)->default(0),
            'reseller_advance_refunded_at' => fn (Blueprint $t) => $t->dateTime('reseller_advance_refunded_at', 6)->nullable()];
        foreach ($cols as $c => $add) {
            if (! Schema::hasColumn('orders', $c)) { Schema::table('orders', fn (Blueprint $t) => $add($t)); }
        }
        if (! Schema::hasIndex('orders', ['reseller_id', 'order_source'])) {
            Schema::table('orders', fn (Blueprint $t) => $t->index(['reseller_id', 'order_source'], 'orders_reseller_source_idx'));
        }
        // Older orders: work out the source from what is already stored.
        DB::table('orders')->whereNull('order_source')->whereNotNull('reseller_id')->whereNotNull('reseller_external_id')->update(['order_source' => 'api']);
        DB::table('orders')->whereNull('order_source')->whereNotNull('landing_page_id')->update(['order_source' => 'landing']);
        DB::table('orders')->whereNull('order_source')->whereNotNull('reseller_id')->update(['order_source' => 'panel']);

        if (! Schema::hasTable('reseller_shop_connections')) {
            Schema::create('reseller_shop_connections', function (Blueprint $t) {
                $t->uuid('id')->primary();
                $t->uuid('reseller_id');
                $t->string('platform', 20);
                $t->string('shop_domain', 190);
                $t->text('access_token');
                $t->string('status', 20)->default('active');
                $t->text('last_error')->nullable();
                $t->dateTime('last_checked_at', 6)->nullable();
                $t->dateTime('created_at', 6)->useCurrent();
                $t->dateTime('updated_at', 6)->useCurrent();
            });
        }
        // MySQL/MariaDB allow 64-character index names, so this one is named short.
        if (! Schema::hasIndex('reseller_shop_connections', ['reseller_id', 'platform', 'shop_domain'], 'unique')) {
            Schema::table('reseller_shop_connections', fn (Blueprint $t) => $t->unique(['reseller_id', 'platform', 'shop_domain'], 'rsc_reseller_platform_shop_unique'));
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_shop_connections');
        Schema::table('orders', function (Blueprint $t) {
            foreach (['orders_reseller_source_idx', 'orders_reseller_id_order_source_index'] as $i) { if (Schema::hasIndex('orders', $i)) { $t->dropIndex($i); } }
            $t->dropColumn(['order_source', 'source_site', 'external_number', 'reseller_customer_paid', 'reseller_advance_prepaid', 'reseller_advance_refunded_at']);
        });
    }
};
