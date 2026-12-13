<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Foreign keys are added after all tables exist (avoids ordering problems).
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('abandoned_checkouts', function (Blueprint $table) {
            $table->foreign(['converted_order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('categories', function (Blueprint $table) {
            $table->foreign(['parent_id'])->references(['id'])->on('categories')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('courier_tracking_events', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('expenses', function (Blueprint $table) {
            $table->foreign(['category_id'])->references(['id'])->on('expense_categories')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('incomes', function (Blueprint $table) {
            $table->foreign(['category_id'])->references(['id'])->on('income_categories')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('inventory_movements', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['variant_id'])->references(['id'])->on('product_variants')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['source_order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['return_id'])->references(['id'])->on('order_returns')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['return_item_id'])->references(['id'])->on('order_return_items')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('menu_items', function (Blueprint $table) {
            $table->foreign(['menu_id'])->references(['id'])->on('menus')->onDelete('cascade')->onUpdate('restrict');
            $table->foreign(['parent_id'])->references(['id'])->on('menu_items')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('meta_event_logs', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('order_courier_notes', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['provider_event_id'])->references(['id'])->on('courier_tracking_events')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('order_events', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('order_items', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('cascade')->onUpdate('restrict');
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('set null')->onUpdate('restrict');
        });
        Schema::table('order_return_items', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['variant_id'])->references(['id'])->on('product_variants')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['return_id'])->references(['id'])->on('order_returns')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['order_item_id'])->references(['id'])->on('order_items')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('order_returns', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('order_tracking', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('cascade')->onUpdate('restrict');
            $table->foreign(['consent_choice_id'])->references(['id'])->on('ad_consent_choices')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('orders', function (Blueprint $table) {
            $table->foreign(['customer_id'])->references(['id'])->on('customers')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['courier_id'])->references(['id'])->on('couriers')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['reseller_id'])->references(['id'])->on('resellers')->onDelete('set null')->onUpdate('restrict');
        });
        Schema::table('payments', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['customer_id'])->references(['id'])->on('customers')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('pickup_batch_items', function (Blueprint $table) {
            $table->foreign(['batch_id'])->references(['id'])->on('pickup_batches')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('pickup_batches', function (Blueprint $table) {
            $table->foreign(['courier_id'])->references(['id'])->on('couriers')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('product_categories', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
            $table->foreign(['category_id'])->references(['id'])->on('categories')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('product_images', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('product_reseller_prices', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('product_reviews', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('product_sizes', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('product_specifications', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('product_variants', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
            $table->foreign(['size_id'])->references(['id'])->on('sizes')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['color_id'])->references(['id'])->on('colors')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('products', function (Blueprint $table) {
            $table->foreign(['brand_id'])->references(['id'])->on('brands')->onDelete('restrict')->onUpdate('restrict');
            $table->foreign(['bogo_free_product_id'])->references(['id'])->on('products')->onDelete('set null')->onUpdate('restrict');
        });
        Schema::table('purchase_notification_entries', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('reseller_notices', function (Blueprint $table) {
            $table->foreign(['target_reseller_id'])->references(['id'])->on('resellers')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('reseller_payout_accounts', function (Blueprint $table) {
            $table->foreign(['reseller_id'])->references(['id'])->on('resellers')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('reseller_withdrawals', function (Blueprint $table) {
            $table->foreign(['reseller_id'])->references(['id'])->on('resellers')->onDelete('cascade')->onUpdate('restrict');
        });
        Schema::table('sms_logs', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
        });
        Schema::table('stock_adjustments', function (Blueprint $table) {
            $table->foreign(['product_id'])->references(['id'])->on('products')->onDelete('set null')->onUpdate('restrict');
            $table->foreign(['variant_id'])->references(['id'])->on('product_variants')->onDelete('set null')->onUpdate('restrict');
        });
        Schema::table('webhook_logs', function (Blueprint $table) {
            $table->foreign(['order_id'])->references(['id'])->on('orders')->onDelete('restrict')->onUpdate('restrict');
        });
    }

    public function down(): void
    {
    }
};
