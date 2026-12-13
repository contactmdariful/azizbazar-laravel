<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Generated from the live schema by tools/pg2laravel.py (schema only, no data).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('order_number', 255);
            $table->uuid('customer_id');
            $table->string('status', 255)->default('pending');
            $table->text('payment_status')->default(DB::raw('(\'pending\')'));
            $table->string('shipping_zone', 255)->default('inside_dhaka');
            $table->decimal('shipping_cost', 20, 6)->default(0);
            $table->decimal('subtotal', 20, 6)->default(0);
            $table->decimal('total', 20, 6)->default(0);
            $table->text('customer_name');
            $table->string('customer_phone', 255);
            $table->text('customer_address');
            $table->text('notes')->nullable();
            $table->text('admin_notes')->nullable();
            $table->integer('risk_score')->default(0);
            $table->boolean('is_flagged')->default(false);
            $table->uuid('courier_id')->nullable();
            $table->string('consignment_id', 255)->nullable();
            $table->string('tracking_code', 255)->nullable();
            $table->boolean('is_deleted')->default(false);
            $table->dateTime('deleted_at', 6)->nullable();
            $table->boolean('requires_advance_payment')->default(false);
            $table->text('advance_payment_status')->default(DB::raw('(\'not_required\')'));
            $table->decimal('advance_payment_amount', 20, 6)->nullable();
            $table->text('payment_transaction_id')->nullable();
            $table->decimal('discount_amount', 20, 6)->nullable();
            $table->text('discount_note')->nullable();
            $table->text('device_id')->nullable();
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
            $table->text('ip_address')->nullable();
            $table->string('invoice_share_token', 255)->nullable();
            $table->text('advance_payment_zone')->nullable();
            $table->uuid('reseller_id')->nullable();
            $table->decimal('reseller_base_amount', 20, 6)->nullable();
            $table->decimal('reseller_sale_amount', 20, 6)->nullable();
            $table->decimal('reseller_packaging_cost', 20, 6)->nullable();
            $table->decimal('reseller_profit', 20, 6)->nullable();
            $table->text('reseller_profit_state')->default(DB::raw('(\'none\')'));
            $table->text('fulfillment_status')->default(DB::raw('(\'none\')'));
            $table->dateTime('ready_to_ship_at', 6)->nullable();
            $table->dateTime('label_created_at', 6)->nullable();
            $table->string('pickup_status', 255)->default('none');
            $table->dateTime('pickup_requested_at', 6)->nullable();
            $table->dateTime('picked_up_at', 6)->nullable();
            $table->text('pickup_source')->nullable();
            $table->text('courier_status')->nullable();
            $table->text('courier_status_raw')->nullable();
            $table->dateTime('courier_status_at', 6)->nullable();
            $table->dateTime('courier_last_sync_at', 6)->nullable();
            $table->string('return_status', 255)->default('none');
            $table->boolean('has_open_exception')->default(false);
            $table->decimal('courier_delivery_charge', 20, 6)->nullable();
            $table->decimal('courier_return_charge', 20, 6)->nullable();
            $table->dateTime('last_activity_at', 6)->nullable();
            $table->text('courier_charge_source')->nullable();
            $table->boolean('is_on_hold')->default(false);
            $table->text('hold_reason')->nullable();
            $table->dateTime('held_at', 6)->nullable();
            $table->text('held_by_name')->nullable();
            $table->unique(['order_number']);
            $table->unique(['invoice_share_token']);
            $table->index(['invoice_share_token']);
            $table->index(['reseller_id']);
            $table->index(['status', 'created_at']);
            $table->index(['created_at']);
            $table->index(['order_number']);
            $table->index(['tracking_code']);
            $table->index(['consignment_id']);
            $table->index(['courier_id']);
            $table->index(['shipping_zone']);
            $table->index(['pickup_status']);
            $table->index(['return_status']);
            $table->index(['customer_phone']);
            $table->index(['created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
