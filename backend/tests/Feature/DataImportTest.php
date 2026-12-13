<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class DataImportTest extends TestCase
{
    use RefreshDatabase;

    public function test_import_maps_types_users_and_urls(): void
    {
        if (DB::getDriverName() !== 'mariadb' && DB::getDriverName() !== 'mysql') {
            $this->markTestSkipped('uses information_schema (MariaDB only)');
        }
        $d = sys_get_temp_dir() . '/imp_' . uniqid();
        mkdir($d);
        $uid = '11111111-1111-4111-8111-111111111111';
        file_put_contents("$d/auth_users.ndjson", json_encode(['id' => $uid, 'email' => 'a@b.c', 'phone' => '', 'encrypted_password' => '$2a$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234', 'email_confirmed_at' => '2026-01-02T03:04:05.123456+00:00', 'raw_app_meta_data' => ['provider' => 'email'], 'raw_user_meta_data' => new \stdClass, 'created_at' => '2026-01-02T09:04:05+06:00', 'updated_at' => '2026-01-02T03:04:05+00:00']) . "\n");
        file_put_contents("$d/customers.ndjson", json_encode(['id' => '22222222-2222-4222-8222-222222222222', 'name' => 'Rahim', 'phone' => '01711111111', 'is_blocked' => true, 'notes' => 'https://anrlqqvuxfsktjwgzisj.supabase.co/storage/v1/object/public/product-images/a.png', 'created_at' => '2026-01-02T09:04:05+06:00', 'updated_at' => '2026-01-02T03:04:05+00:00', 'unknown_col' => 1]) . "\n");
        file_put_contents("$d/_counts.json", json_encode(['counts' => ['auth_users' => 1, 'customers' => 1], 'aggregates' => ['orders_total_sum' => '0', 'order_items_qty_sum' => '0', 'products_stock_sum' => '0']]));

        $this->artisan('data:import', ['dir' => $d])->assertExitCode(0);

        $u = DB::table('users')->where('id', $uid)->first();
        $this->assertSame('$2a$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234', $u->password);
        $this->assertNull($u->phone);
        $this->assertStringStartsWith('2026-01-02 03:04:05', $u->created_at);
        $c = DB::table('customers')->first();
        $this->assertEquals(1, $c->is_blocked);
        $this->assertStringStartsWith('2026-01-02 03:04:05', $c->created_at);
        $this->assertStringNotContainsString('supabase.co', $c->notes);
        $this->assertStringEndsWith('/storage/product-images/a.png', $c->notes);
    }
}
