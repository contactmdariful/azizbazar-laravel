<?php
/** Test data for the app's emulator run only (a throw-away SQLite database in CI). Never run on a real server. */
$backend = $argv[1] ?? __DIR__ . '/../../backend';
require $backend . '/vendor/autoload.php';
$app = require $backend . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

if (!app()->environment('local', 'testing')) exit("Refusing to seed outside a test environment\n");

$user = App\Models\User::create(['email' => 'app-e2e@example.test', 'password' => 'app-e2e-pass']);
DB::table('resellers')->insert(['id' => (string) Str::uuid(), 'user_id' => $user->id, 'full_name' => 'E2E Reseller', 'phone' => '01800000000', 'email' => 'app-e2e@example.test',
    'business_name' => 'E2E Test Shop', 'status' => 'approved', 'wallet_balance' => 1500, 'pending_balance' => 0, 'total_withdrawn' => 0, 'prepaid_balance' => 5000]);
foreach ([['Boys Kurta Set', 650, 390, 750], ['Glass Water Bottle', 350, 220, 400], ['Premium Cotton Shirt', 900, 600, 990]] as [$name, $price, $cost, $suggested]) {
    $id = (string) Str::uuid();
    DB::table('products')->insert(['id' => $id, 'name_en' => $name, 'slug' => Str::slug($name), 'price' => $price, 'is_active' => 1]);
    DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'stock' => 20]);
    DB::table('product_reseller_prices')->insert(['product_id' => $id, 'reseller_price' => $cost, 'suggested_selling_price' => $suggested]);
}
DB::table('site_settings')->where('key', 'payment_gateway')->delete();
DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'payment_gateway', 'value' => json_encode(['is_enabled' => true, 'uddoktapay_api_key' => 'e2e-fake-key', 'uddoktapay_api_url' => 'http://127.0.0.1:8001/api'])]);
echo "seeded\n";
