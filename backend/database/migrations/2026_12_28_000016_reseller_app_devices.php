<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Phones signed in to the AB Reseller app (server-only tables). A phone keeps a long random key;
 * it becomes a session only together with the reseller's PIN.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Safe to run again after a partial run (MySQL/MariaDB do not roll back schema changes).
        if (! Schema::hasTable('reseller_app_devices')) {
            Schema::create('reseller_app_devices', function (Blueprint $t) {
                $t->uuid('id')->primary();
                $t->uuid('user_id');
                $t->uuid('reseller_id');
                $t->string('name', 120)->default('Phone');
                $t->string('platform', 20)->default('android');
                $t->string('app_version', 20)->nullable();
                $t->string('secret_hash', 64);
                $t->string('password_mark', 64); // signs the phone out when the password changes
                $t->string('pin_hash')->nullable();
                $t->unsignedTinyInteger('pin_attempts')->default(0);
                $t->dateTime('last_used_at', 6)->nullable();
                $t->string('last_ip', 64)->nullable();
                $t->dateTime('revoked_at', 6)->nullable();
                $t->string('revoked_reason', 30)->nullable();
                $t->dateTime('created_at', 6)->useCurrent();
                $t->dateTime('updated_at', 6)->useCurrent();
                $t->index('user_id', 'rad_user_idx');
                $t->index('reseller_id', 'rad_reseller_idx');
            });
        }
        if (! Schema::hasTable('reseller_app_reset_codes')) {
            Schema::create('reseller_app_reset_codes', function (Blueprint $t) {
                $t->string('email', 190)->primary();
                $t->string('code_hash', 64);
                $t->unsignedTinyInteger('attempts')->default(0);
                $t->dateTime('created_at', 6)->useCurrent();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('reseller_app_reset_codes');
        Schema::dropIfExists('reseller_app_devices');
    }
};
