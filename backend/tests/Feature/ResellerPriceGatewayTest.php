<?php

namespace Tests\Feature;

use App\Gateway\Access;
use App\Gateway\Gateway;
use App\Gateway\Schema as Meta;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResellerPriceGatewayTest extends TestCase
{
    use RefreshDatabase;

    public function test_product_form_can_read_and_save_the_suggested_selling_price(): void
    {
        $uid = User::create(['email' => 'staff@example.com', 'password' => 'x'])->id;
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'role' => 'admin']);
        $pid = (string) Str::uuid();
        DB::table('products')->insert(['id' => $pid, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 500, 'is_active' => 1]);
        DB::table('product_reseller_prices')->insert(['product_id' => $pid, 'reseller_price' => 300, 'suggested_selling_price' => 450, 'created_at' => now(), 'updated_at' => now()]);

        $gw = new Gateway(new Access($uid));
        $read = fn () => $gw->run(['table' => 'product_reseller_prices', 'action' => 'select', 'select' => 'reseller_price, suggested_selling_price',
            'filters' => [['op' => 'eq', 'col' => 'product_id', 'val' => $pid]]]);
        $this->assertEquals(450, $read()['data'][0]['suggested_selling_price']);


        $gw->run(['table' => 'product_reseller_prices', 'action' => 'upsert', 'onConflict' => null,
            'values' => ['product_id' => $pid, 'reseller_price' => 320, 'suggested_selling_price' => 499]]);
        $this->assertEquals(499, DB::table('product_reseller_prices')->where('product_id', $pid)->value('suggested_selling_price'));
    }

    /**
     * The gateway only accepts columns listed in database/schema_meta.json. A migration that adds a
     * column without listing it there breaks every save of that column in production.
     * The columns below are written only by server code and are deliberately left out.
     */
    public function test_every_column_is_known_to_the_gateway_or_deliberately_left_out(): void
    {
        $serverOnly = [
            'cache' => ['value'], 'failed_jobs' => ['id'], 'job_batches' => ['options'],
            'jobs' => ['id', 'attempts', 'reserved_at', 'available_at', 'created_at'],
            'personal_access_tokens' => ['id', 'tokenable_type', 'tokenable_id'], 'users' => ['remember_token'],
            'email_settings' => ['smtp_host', 'smtp_port', 'smtp_username', 'smtp_password', 'smtp_encryption'],
            'landing_page_views' => ['variant'],
            'landing_pages' => ['deleted_at', 'theme', 'seo_title', 'seo_description', 'og_image', 'noindex'],
            'orders' => ['reseller_delivery_prepaid', 'reseller_delivery_refunded_at', 'reseller_product_prepaid',
                'reseller_product_prepaid_refunded_at', 'courier_source', 'reseller_courier_id', 'ab_variant', 'stock_released_at', 'reseller_external_id'],
            'order_items' => ['stock_taken_qty', 'stock_variant_id'],
            'resellers' => ['prepaid_balance', 'store_name', 'store_address', 'store_logo_url', 'use_own_courier', 'nid_verified_at',
                'credit_limit', 'credit_used', 'credit_due_at', 'low_balance_alert', 'default_courier_code', 'rules_accepted_version', 'rules_accepted_at'],
            'reseller_settings' => ['credit_repay_days', 'plan_grace_days', 'withdraw_processing_text', 'rules_version', 'rules_updated_at', 'rules_extra', 'rules_change_note', 'suspension_profit_text'],
        ];

        $unknown = [];
        foreach (Schema::getTableListing(schemaQualified: false) as $table) {
            if (! $meta = Meta::table($table)) {
                continue;
            }
            foreach (array_diff(Schema::getColumnListing($table), array_keys($meta['columns']), $serverOnly[$table] ?? []) as $column) {
                $unknown[] = "$table.$column";
            }
        }

        $this->assertSame([], $unknown);
    }
}
