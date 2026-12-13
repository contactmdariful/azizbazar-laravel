<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Switches email_settings from Resend to a custom SMTP account (cPanel-provided or any mail host).
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('email_settings', function (Blueprint $table) {
            $table->text('smtp_host')->nullable()->after('provider');
            $table->integer('smtp_port')->nullable()->after('smtp_host');
            $table->text('smtp_username')->nullable()->after('smtp_port');
            $table->text('smtp_password')->nullable()->after('smtp_username');
            $table->text('smtp_encryption')->nullable()->after('smtp_password'); // tls | ssl | none
        });
    }

    public function down(): void
    {
        Schema::table('email_settings', function (Blueprint $table) {
            $table->dropColumn(['smtp_host', 'smtp_port', 'smtp_username', 'smtp_password', 'smtp_encryption']);
        });
    }
};
