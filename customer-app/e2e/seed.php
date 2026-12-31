<?php
/** Test data for the shop app's emulator run only (a throw-away SQLite database in CI). Never run on a real server. */
$backend = $argv[1] ?? __DIR__ . '/../../backend';
require $backend . '/vendor/autoload.php';
$app = require $backend . '/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

if (!app()->environment('local', 'testing')) exit("Refusing to seed outside a test environment\n");

@mkdir($backend . '/public/e2e');
foreach (['pwa-512x512.png' => 'a.png', 'default-hero.jpg' => 'hero.jpg', 'reseller-icon.png' => 'b.png'] as $from => $to) {
    copy($backend . '/../frontend/public/' . $from, $backend . '/public/e2e/' . $to);
}
$id = fn () => (string) Str::uuid();

$cats = [];
foreach (['Clothing', 'Home', 'Gadgets'] as $i => $name) {
    $cats[$name] = $id();
    DB::table('categories')->insert(['id' => $cats[$name], 'name_en' => $name, 'slug' => Str::slug($name), 'type' => 'product_type', 'sort_order' => $i, 'is_active' => 1]);
}
foreach ([['Boys Kurta Set', 650, 850, 'Clothing', 'a.png'], ['Glass Water Bottle', 350, 450, 'Home', 'b.png'], ['Premium Cotton Shirt', 900, 1100, 'Clothing', 'a.png'], ['Mini Table Fan', 750, null, 'Gadgets', 'b.png']] as $n => [$name, $price, $compare, $cat, $image]) {
    $p = $id();
    DB::table('products')->insert(['id' => $p, 'name_en' => $name, 'slug' => Str::slug($name), 'price' => $price, 'compare_price' => $compare, 'is_active' => 1, 'is_featured' => $n < 3 ? 1 : 0,
        'description_en' => "আরামদায়ক ও টেকসই।\n\nপ্রতিদিনের ব্যবহারের জন্য ভালো।", 'created_at' => now()->subMinutes($n)->format('Y-m-d H:i:s')]);
    DB::table('product_variants')->insert(['id' => $id(), 'product_id' => $p, 'stock' => 20]);
    DB::table('product_images')->insert(['id' => $id(), 'product_id' => $p, 'image_url' => "/e2e/$image", 'sort_order' => 0]);
    DB::table('product_categories')->insert(['id' => $id(), 'product_id' => $p, 'category_id' => $cats[$cat]]);
}
DB::table('banners')->insert(['id' => $id(), 'image_url' => '/e2e/hero.jpg', 'is_active' => 1, 'sort_order' => 0]);
DB::table('footer_settings')->delete();
DB::table('footer_settings')->insert(['id' => $id(), 'contact_phone' => '01700000000', 'whatsapp_number' => '01700000000']);
// The extras an admin can fill in, so the emulator run shows them.
$kurta = DB::table('products')->where('slug', 'boys-kurta-set')->value('id');
$bottle = DB::table('products')->where('slug', 'glass-water-bottle')->value('id');
DB::table('products')->where('id', $kurta)->update([
    'highlights' => json_encode(['নরম সুতি কাপড়', 'ধোয়ার পর রং ঠিক থাকে']), 'warranty_text' => '৭ দিনের রিপ্লেসমেন্ট',
    'offer_ends_at' => now()->addDays(2)->utc()->format('Y-m-d H:i:s'), 'cross_sell_ids' => json_encode([$bottle]),
    'faqs' => json_encode([['q' => 'সাইজ কীভাবে বুঝব?', 'a' => 'বয়স অনুযায়ী সাইজ বেছে নিন।']]),
]);
foreach (['announcement_bar' => ['text' => 'পণ্য হাতে পেয়ে টাকা দিন', 'is_active' => true], 'purchase_info' => ['cash_on_delivery' => true, 'delivery_days_dhaka' => '১-২ দিন', 'delivery_days_outside' => '৩-৪ দিন']] as $key => $value) {
    DB::table('site_settings')->where('key', $key)->delete();
    DB::table('site_settings')->insert(['id' => $id(), 'key' => $key, 'value' => json_encode($value)]);
}
echo "seeded\n";
