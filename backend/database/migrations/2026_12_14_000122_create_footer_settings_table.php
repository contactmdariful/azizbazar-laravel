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
        Schema::create('footer_settings', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->text('about_text_en')->nullable();
            $table->text('copyright_text_en')->nullable();
            $table->text('facebook_url')->nullable();
            $table->text('instagram_url')->nullable();
            $table->text('youtube_url')->nullable();
            $table->text('tiktok_url')->nullable();
            $table->text('whatsapp_number')->nullable();
            $table->text('whatsapp_message')->nullable()->default(DB::raw('(\'Hi, I need help!\')'));
            $table->text('contact_phone')->nullable();
            $table->text('contact_email')->nullable();
            $table->text('contact_address')->nullable();
            $table->text('payment_methods')->nullable()->default(DB::raw('(\'bKash,Nagad,COD\')'));
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('footer_settings');
    }
};
