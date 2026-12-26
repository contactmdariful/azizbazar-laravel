<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Zabely parity (finance & accounting): the columns and tables Zabely's order-money model uses.
// Additive only. delivered_at is backfilled from the order's own history (the status event that
// marked it delivered, else the courier's delivered time, else its last update) so reports can
// count each delivered order on its delivery day; nothing is estimated or invented.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            if (! Schema::hasColumn('orders', 'delivered_at')) { $t->dateTime('delivered_at', 6)->nullable()->index(); }
            if (! Schema::hasColumn('orders', 'cod_charge')) { $t->decimal('cod_charge', 12, 2)->nullable(); }
            if (! Schema::hasColumn('orders', 'cod_collected')) { $t->decimal('cod_collected', 12, 2)->nullable(); }
            if (! Schema::hasColumn('orders', 'courier_paid_at')) { $t->dateTime('courier_paid_at', 6)->nullable(); }
            if (! Schema::hasColumn('orders', 'courier_payment_ref')) { $t->string('courier_payment_ref', 60)->nullable(); }
            // Which Meta ad an order came from (filled from the ad link by the storefront; read by the ads-profit report).
            if (! Schema::hasColumn('orders', 'ad_id')) { $t->string('ad_id', 40)->nullable()->index(); }
            if (! Schema::hasColumn('orders', 'adset_id')) { $t->string('adset_id', 40)->nullable(); }
            if (! Schema::hasColumn('orders', 'campaign_id')) { $t->string('campaign_id', 40)->nullable(); }
        });
        Schema::table('order_items', function (Blueprint $t) {
            if (! Schema::hasColumn('order_items', 'extra_cost')) { $t->decimal('extra_cost', 12, 2)->nullable(); }
        });
        Schema::table('products', function (Blueprint $t) {
            if (! Schema::hasColumn('products', 'extra_cost')) { $t->decimal('extra_cost', 12, 2)->nullable(); }
        });
        if (! Schema::hasTable('courier_payments')) {
            Schema::create('courier_payments', function (Blueprint $t) {
                $t->string('payment_id', 60)->primary();
                $t->string('courier', 20)->default('steadfast');
                $t->string('method', 40)->nullable();
                $t->string('status', 30)->nullable();
                $t->decimal('amount', 12, 2)->default(0);
                $t->decimal('due_bills', 12, 2)->default(0);
                $t->decimal('paid_bills', 12, 2)->default(0);
                $t->decimal('charges', 12, 2)->default(0);
                $t->decimal('total', 12, 2)->default(0);
                $t->unsignedInteger('parcels')->default(0);
                $t->unsignedInteger('matched_orders')->default(0);
                $t->dateTime('requested_at', 6)->nullable();
                $t->dateTime('paid_at', 6)->nullable()->index();
                $t->dateTime('synced_at', 6)->nullable();
            });
        }
        if (! Schema::hasTable('finance_closings')) {
            Schema::create('finance_closings', function (Blueprint $t) {
                $t->char('month', 7)->primary(); // YYYY-MM (Dhaka)
                $t->longText('snapshot');
                $t->decimal('net_profit', 14, 2)->default(0);
                $t->char('closed_by', 36)->nullable();
                $t->dateTime('closed_at')->useCurrent();
            });
        }
        if (! Schema::hasTable('ad_spend_daily')) {
            Schema::create('ad_spend_daily', function (Blueprint $t) {
                $t->date('day');
                $t->string('ad_id', 40);
                $t->string('ad_name', 255)->nullable();
                $t->string('adset_id', 40)->nullable();
                $t->string('adset_name', 255)->nullable();
                $t->string('campaign_id', 40)->nullable()->index();
                $t->string('campaign_name', 255)->nullable();
                $t->decimal('spend', 12, 2)->default(0);
                $t->unsignedInteger('impressions')->default(0);
                $t->unsignedInteger('link_clicks')->default(0);
                $t->string('currency', 3)->nullable();
                $t->dateTime('updated_at')->nullable();
                $t->primary(['day', 'ad_id']);
            });
        }
        if (! Schema::hasTable('ad_report_settings')) {
            Schema::create('ad_report_settings', function (Blueprint $t) {
                $t->string('key', 40)->primary();
                $t->text('value')->nullable();
                $t->dateTime('updated_at')->nullable();
            });
        }

        // Backfill delivered_at for orders already delivered.
        $ids = DB::table('orders')->where('status', 'delivered')->whereNull('delivered_at')->pluck('id');
        foreach ($ids->chunk(500) as $chunk) {
            $events = DB::table('order_events')->whereIn('order_id', $chunk->all())->where('field', 'status')->where('to_value', 'delivered')
                ->groupBy('order_id')->selectRaw('order_id, max(created_at) at')->pluck('at', 'order_id');
            foreach (DB::table('orders')->whereIn('id', $chunk->all())->get(['id', 'courier_status', 'courier_status_at', 'updated_at']) as $o) {
                $at = $events[$o->id] ?? (($o->courier_status === 'delivered' && $o->courier_status_at) ? $o->courier_status_at : $o->updated_at);
                DB::table('orders')->where('id', $o->id)->update(['delivered_at' => $at]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ad_report_settings');
        Schema::dropIfExists('ad_spend_daily');
        Schema::dropIfExists('finance_closings');
        Schema::dropIfExists('courier_payments');
        Schema::table('products', fn (Blueprint $t) => $t->dropColumn('extra_cost'));
        Schema::table('order_items', fn (Blueprint $t) => $t->dropColumn('extra_cost'));
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn(['delivered_at', 'cod_charge', 'cod_collected', 'courier_paid_at', 'courier_payment_ref', 'ad_id', 'adset_id', 'campaign_id']));
    }
};
