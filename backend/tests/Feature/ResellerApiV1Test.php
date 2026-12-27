<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\ResellerApi\Webhooks;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Reseller API v1 (/api/reseller/v1): catalogue, inventory, idempotent orders, notes, webhooks, CSV export. */
class ResellerApiV1Test extends TestCase
{
    use RefreshDatabase;

    private string $admin;
    private string $rs;
    private string $rid;
    private string $key;
    private string $shirt;
    private string $mug;
    private string $hidden;
    private string $vM;
    private string $vL;

    protected function setUp(): void
    {
        parent::setUp();
        $u = User::create(['email' => 'boss@example.com', 'password' => 'boss-pass-1']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        $this->admin = $this->token('boss@example.com', 'boss-pass-1');
        $ru = User::create(['email' => 'rs@example.com', 'password' => 'rs-pass-12']);
        $this->rid = (string) Str::uuid();
        DB::table('resellers')->insert(['id' => $this->rid, 'user_id' => $ru->id, 'full_name' => 'Rafi', 'phone' => '01822222222', 'email' => 'rs@example.com',
            'business_name' => 'Rafi Mart', 'status' => 'approved', 'wallet_balance' => 0, 'pending_balance' => 0, 'total_withdrawn' => 0, 'prepaid_balance' => 1000]);
        $this->rs = $this->token('rs@example.com', 'rs-pass-12');
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10, 'min_withdraw_amount' => 500]);

        $cat = (string) Str::uuid();
        DB::table('categories')->insert(['id' => $cat, 'name_en' => 'Men', 'slug' => 'men', 'is_active' => 1]);
        $this->shirt = (string) Str::uuid(); $this->mug = (string) Str::uuid(); $this->hidden = (string) Str::uuid();
        DB::table('products')->insert([
            ['id' => $this->shirt, 'name_en' => 'Cotton Shirt', 'slug' => 'cotton-shirt', 'price' => 800, 'compare_price' => 1000, 'is_active' => 1, 'sku' => 'SH-1', 'description_html' => '<p>Soft <b>cotton</b></p>', 'short_description' => 'Soft shirt'],
            ['id' => $this->mug, 'name_en' => 'Mug', 'slug' => 'mug', 'price' => 200, 'compare_price' => null, 'is_active' => 1, 'sku' => null, 'description_html' => null, 'short_description' => null],
            ['id' => $this->hidden, 'name_en' => 'Not for resellers', 'slug' => 'nope', 'price' => 50, 'compare_price' => null, 'is_active' => 1, 'sku' => null, 'description_html' => null, 'short_description' => null],
        ]);
        DB::table('product_categories')->insert(['id' => (string) Str::uuid(), 'product_id' => $this->shirt, 'category_id' => $cat]);
        DB::table('product_images')->insert([
            ['id' => (string) Str::uuid(), 'product_id' => $this->shirt, 'image_url' => '/storage/products/shirt-1.jpg', 'sort_order' => 0],
            ['id' => (string) Str::uuid(), 'product_id' => $this->shirt, 'image_url' => 'https://cdn.example.com/shirt-2.jpg', 'sort_order' => 1],
        ]);
        $m = (string) Str::uuid(); $l = (string) Str::uuid();
        DB::table('sizes')->insert([['id' => $m, 'name' => 'M', 'sort_order' => 1, 'is_active' => 1], ['id' => $l, 'name' => 'L', 'sort_order' => 2, 'is_active' => 1]]);
        $this->vM = (string) Str::uuid(); $this->vL = (string) Str::uuid();
        DB::table('product_variants')->insert([['id' => $this->vM, 'product_id' => $this->shirt, 'size_id' => $m, 'stock' => 5], ['id' => $this->vL, 'product_id' => $this->shirt, 'size_id' => $l, 'stock' => 0]]);
        DB::table('product_reseller_prices')->insert([
            ['product_id' => $this->shirt, 'reseller_price' => 500, 'suggested_selling_price' => 750],
            ['product_id' => $this->mug, 'reseller_price' => 120, 'suggested_selling_price' => null],
        ]);

        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'admin_assign', 'reseller_id' => $this->rid, 'plan_id' => $planId], ['Authorization' => 'Bearer ' . $this->admin])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->key = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], ['Authorization' => 'Bearer ' . $this->rs])->json('api_key');
        $this->assertStringStartsWith('rsk_', $this->key);
    }

    private function token(string $email, string $pw): string
    {
        return $this->postJson('/api/auth/login', ['email' => $email, 'password' => $pw])->json('data.session.access_token');
    }

    private function api(string $method, string $path, array $body = [], array $headers = [])
    {
        $this->app['auth']->forgetGuards();
        return $this->json($method, '/api/reseller/v1' . $path, $body, ['Authorization' => 'Bearer ' . $this->key] + $headers);
    }

    private function orderBody(array $over = []): array
    {
        return array_replace_recursive(['external_id' => 'WC-1001', 'customer' => ['name' => 'Karim', 'phone' => '+8801712345678', 'address' => 'House 5, Road 2, Mirpur, Dhaka'],
            'shipping_zone' => 'inside_dhaka', 'items' => [['product_id' => $this->shirt, 'variant_id' => $this->vM, 'quantity' => 2]], 'sale_amount' => 1500, 'notes' => 'Call first'], $over);
    }

    public function test_keys_plan_and_errors_use_one_clear_shape(): void
    {
        $this->json('GET', '/api/reseller/v1/me')->assertStatus(401)->assertJsonPath('error.code', 'missing_api_key');
        $this->json('GET', '/api/reseller/v1/me', [], ['Authorization' => 'Bearer rsk_nope'])->assertStatus(401)->assertJsonPath('error.code', 'invalid_api_key');
        $me = $this->api('GET', '/me')->assertOk()->assertHeader('X-RateLimit-Limit', '300');
        $this->assertNotEmpty($me->headers->get('X-Request-Id'));
        $me->assertJsonPath('data.business_name', 'Rafi Mart')->assertJsonPath('data.balances.prepaid', 1000.0)->assertJsonPath('data.rules.packaging_cost', 10.0);
        $this->assertNotNull(DB::table('reseller_api_keys')->where('reseller_id', $this->rid)->value('last_used_at'));

        // Premium lapses → the same key stops working with a clear code.
        DB::table('reseller_subscriptions')->where('reseller_id', $this->rid)->update(['current_period_end' => now()->subDays(30)]);
        $this->api('GET', '/products')->assertStatus(403)->assertJsonPath('error.code', 'premium_required');
    }

    public function test_products_are_complete_and_only_reseller_enabled(): void
    {
        $res = $this->api('GET', '/products')->assertOk()->json();
        $this->assertSame(2, $res['meta']['total']);
        $this->assertFalse($res['meta']['has_more']);
        $byName = array_column($res['data'], null, 'name');
        $this->assertArrayNotHasKey('Not for resellers', $byName);
        $s = $byName['Cotton Shirt'];
        $this->assertSame('SH-1', $s['sku']);
        $this->assertSame('Soft cotton', $s['description_text']);
        $this->assertSame(rtrim((string) config('app.url'), '/') . '/storage/products/shirt-1.jpg', $s['images'][0]['url']);
        $this->assertSame('https://cdn.example.com/shirt-2.jpg', $s['images'][1]['url']);
        $this->assertEquals(500, $s['your_cost']);
        $this->assertEquals(510, $s['min_selling_price']);
        $this->assertEquals(750, $s['suggested_price']);
        $this->assertSame('Men', $s['categories'][0]['name']);
        $this->assertSame(['M', 'L'], array_column($s['variants'], 'size'));
        $this->assertSame(5, $s['total_stock']);
        $this->assertStringStartsWith('SH-1-', $s['variants'][0]['sku']);
        $this->assertArrayNotHasKey('cost_price', $s);
        $mug = $byName['Mug'];
        $this->assertNull($mug['total_stock']);
        $this->assertTrue($mug['in_stock']);
        $this->assertStringStartsWith('AZB-', $mug['sku']);

        $this->assertSame(1, $this->api('GET', '/products?category=men')->json('meta.total'));
        $this->assertSame(1, $this->api('GET', '/products?search=mug')->json('meta.total'));
        $this->assertSame(1, $this->api('GET', '/products?per_page=1&page=2')->json('meta.page') === 2 ? 1 : 0);
        $this->api('GET', '/products/' . $this->hidden)->assertStatus(404)->assertJsonPath('error.code', 'not_found');
        $this->api('GET', '/products/cotton-shirt')->assertOk()->assertJsonPath('data.id', $this->shirt);
        $this->assertSame('men', $this->api('GET', '/categories')->json('data.0.slug'));
    }

    public function test_inventory_answers_every_id_and_flags_removed_products(): void
    {
        DB::table('product_variants')->where('id', $this->vM)->update(['stock' => 3]);
        $d = collect($this->api('GET', '/inventory?ids=' . implode(',', [$this->shirt, $this->hidden, 'gone-id']))->assertOk()->json('data'))->keyBy('product_id');
        $this->assertTrue($d[$this->shirt]['available']);
        $this->assertSame(3, $d[$this->shirt]['total_stock']);
        $this->assertFalse($d[$this->hidden]['available']);
        $this->assertFalse($d['gone-id']['available']);
        $this->api('GET', '/inventory')->assertStatus(422);
    }

    public function test_orders_follow_panel_money_rules_and_retries_never_duplicate(): void
    {
        $r = $this->api('POST', '/orders', $this->orderBody())->assertStatus(201);
        $o = $r->json('data');
        $this->assertStringStartsWith('RS-', $o['order_number']);
        $this->assertSame('WC-1001', $o['external_id']);
        $this->assertSame('pending_confirmation', $o['stage']);
        $this->assertSame('01712345678', $o['customer']['phone']);
        $this->assertEquals(1000, $o['money']['your_cost']);
        $this->assertEquals(490, $o['money']['your_profit']); // 1500 - 1000 - 10
        $this->assertEquals(70, $o['money']['prepaid_reserved']); // 60 delivery + 10 packaging
        $this->assertEquals(930, DB::table('resellers')->where('id', $this->rid)->value('prepaid_balance'));
        $this->assertSame(3, DB::table('product_variants')->where('id', $this->vM)->value('stock'));

        // Same external_id again → the same order, nothing charged twice.
        $this->api('POST', '/orders', $this->orderBody())->assertOk()->assertJsonPath('meta.duplicate', true)->assertJsonPath('data.id', $o['id']);
        $this->assertSame(1, DB::table('orders')->where('reseller_id', $this->rid)->count());
        // Idempotency-Key without external_id.
        $b = $this->orderBody(['external_id' => null]);
        $first = $this->api('POST', '/orders', $b, ['Idempotency-Key' => 'abc-1'])->assertStatus(201)->json('data.id');
        $this->api('POST', '/orders', $b, ['Idempotency-Key' => 'abc-1'])->assertOk()->assertJsonPath('data.id', $first);
        $this->api('POST', '/orders', $this->orderBody(['external_id' => null, 'sale_amount' => 1600]), ['Idempotency-Key' => 'abc-1'])->assertStatus(409)->assertJsonPath('error.code', 'idempotency_conflict');

        // Lookups by id, number and external id.
        $this->api('GET', '/orders/' . $o['order_number'])->assertOk()->assertJsonPath('data.id', $o['id']);
        $this->api('GET', '/orders/ext:WC-1001')->assertOk()->assertJsonPath('data.id', $o['id']);
        $this->assertSame(2, $this->api('GET', '/orders')->json('meta.total'));
        $this->assertSame(2, $this->api('GET', '/orders?stage=pending_confirmation')->json('meta.total'));
        $this->assertSame(1, $this->api('GET', '/orders?external_id=WC-1001')->json('meta.total'));
    }

    public function test_order_validation_explains_each_field(): void
    {
        $e = $this->api('POST', '/orders', ['customer' => ['name' => '', 'phone' => '123', 'address' => 'x'], 'shipping_zone' => 'mars', 'items' => [
            ['product_id' => $this->hidden, 'quantity' => 1], ['product_id' => $this->shirt, 'quantity' => 1], ['product_id' => $this->shirt, 'variant_id' => $this->vM, 'quantity' => 0],
        ], 'sale_amount' => 0])->assertStatus(422)->assertJsonPath('error.code', 'validation_failed')->json('error.details');
        foreach (['customer.name', 'customer.phone', 'customer.address', 'shipping_zone', 'sale_amount', 'items.0.product_id', 'items.1.variant_id', 'items.2.quantity'] as $f) {
            $this->assertArrayHasKey($f, $e, $f);
        }
        $this->api('POST', '/orders', $this->orderBody(['sale_amount' => 900]))->assertStatus(422)->assertJsonPath('error.code', 'price_too_low');
        $this->api('POST', '/orders', $this->orderBody(['items' => [['product_id' => $this->shirt, 'variant_id' => $this->vL, 'quantity' => 1]], 'sale_amount' => 800]))
            ->assertStatus(422)->assertJsonPath('error.code', 'out_of_stock');
        DB::table('resellers')->where('id', $this->rid)->update(['prepaid_balance' => 0]);
        $this->api('POST', '/orders', $this->orderBody())->assertStatus(422)->assertJsonPath('error.code', 'insufficient_balance');
        $this->assertSame(0, DB::table('orders')->count());
    }

    public function test_notes_and_webhooks_signed_with_retries(): void
    {
        $o = $this->api('POST', '/orders', $this->orderBody())->json('data');
        $this->api('POST', '/orders/' . $o['id'] . '/notes', ['text' => 'Leave at the gate', 'for' => 'rider'])->assertStatus(201)->assertJsonPath('meta.sent_to_courier', true)
            ->assertJsonPath('data.notes.0.from', 'you');

        $this->api('PUT', '/webhook', ['url' => 'http://insecure.example.com/hook'])->assertStatus(422);
        $this->api('PUT', '/webhook', ['url' => 'https://127.0.0.1/hook'])->assertStatus(422);
        $secret = $this->api('PUT', '/webhook', ['url' => 'https://shop.example.com/hook'])->assertCreated()->json('data.secret');
        $this->assertStringStartsWith('whsec_', $secret);
        $this->assertSame(0, Webhooks::scan()); // existing orders were baselined: no flood

        Http::fake(['shop.example.com/*' => Http::sequence()->push('fail', 500)->push('ok', 200)->push('ok', 200)]);
        DB::table('orders')->where('id', $o['id'])->update(['status' => 'confirmed', 'consignment_id' => 'CN123', 'courier_status' => 'in_review']);
        $this->assertSame(1, Webhooks::scan());
        Webhooks::deliver();
        $d = DB::table('reseller_webhook_deliveries')->where('event', 'order.updated')->first();
        $this->assertSame('pending', $d->status);
        $this->assertSame(1, (int) $d->attempts);
        DB::table('reseller_webhook_deliveries')->where('id', $d->id)->update(['next_attempt_at' => now()->subSecond()]);
        Webhooks::deliver();
        $this->assertSame('sent', DB::table('reseller_webhook_deliveries')->where('id', $d->id)->value('status'));

        Http::assertSent(function ($req) use ($secret) {
            [$t, $v1] = array_map(fn ($p) => explode('=', $p, 2)[1], explode(',', $req->header('X-AzizBazar-Signature')[0]));
            $body = json_decode($req->body(), true);
            return $req->header('X-AzizBazar-Event')[0] === 'order.updated' && hash_equals(hash_hmac('sha256', $t . '.' . $req->body(), $secret), $v1)
                && $body['data']['order']['courier']['consignment_id'] === 'CN123';
        });

        // A staff reply shown to the reseller → order.note_added.
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/rpc', ['fn' => 'add_order_courier_note', 'args' => ['_order_id' => $o['id'], '_source' => 'staff', '_note' => 'Gate noted', '_visible_to_reseller' => true]], ['Authorization' => 'Bearer ' . $this->admin])->assertOk();
        $this->assertSame(1, Webhooks::scan());
        $this->assertSame(1, DB::table('reseller_webhook_deliveries')->where('event', 'order.note_added')->count());
        $this->api('POST', '/webhook/test')->assertOk()->assertJsonPath('data.ok', true);
    }

    public function test_csv_exports_load_into_shopify_and_woocommerce_formats(): void
    {
        $shop = $this->api('GET', '/export/shopify?pricing=markup_percent&value=50')->assertOk();
        $rows = array_map('str_getcsv', explode("\n", trim(substr($shop->getContent(), 3))));
        $h = array_flip($rows[0]);
        $shirt = array_values(array_filter($rows, fn ($r) => ($r[$h['Title']] ?? '') === 'Cotton Shirt'))[0];
        $this->assertSame('Size', $shirt[$h['Option1 Name']]);
        $this->assertSame('750', $shirt[$h['Variant Price']]); // 500 × 1.5
        $this->assertSame('1000', $shirt[$h['Variant Compare At Price']]);
        $this->assertSame(rtrim((string) config('app.url'), '/') . '/storage/products/shirt-1.jpg', $shirt[$h['Image Src']]);

        $woo = $this->api('GET', '/export/woocommerce')->assertOk()->getContent();
        $this->assertStringContainsString('variable,SH-1,"Cotton Shirt"', str_replace('variable,SH-1,Cotton Shirt', 'variable,SH-1,"Cotton Shirt"', $woo));
        $this->assertStringContainsString('variation,SH-1-', $woo);

        // Panel version (session auth).
        $this->app['auth']->forgetGuards();
        $p = $this->postJson('/api/rpc', ['fn' => 'reseller_export_csv', 'args' => ['_format' => 'woocommerce']], ['Authorization' => 'Bearer ' . $this->rs])->assertOk()->json('data');
        $this->assertSame('azizbazar-woocommerce-products.csv', $p['filename']);
        $this->app['auth']->forgetGuards();
        $ov = $this->postJson('/api/rpc', ['fn' => 'reseller_api_overview', 'args' => []], ['Authorization' => 'Bearer ' . $this->rs])->assertOk()->json('data');
        $this->assertSame(2, $ov['product_count']);
        $this->assertStringEndsWith('/api/reseller/v1', $ov['base_url']);
    }

    public function test_openapi_spec_is_public_and_lists_every_route(): void
    {
        $spec = $this->getJson('/api/reseller/v1/openapi.json')->assertOk()->json();
        $this->assertSame('3.1.0', $spec['openapi']);
        foreach (['/me', '/products', '/products/{id}', '/inventory', '/categories', '/orders', '/orders/{ref}', '/orders/{ref}/notes', '/webhook', '/webhook/test', '/shipping', '/export/{format}'] as $p) {
            $this->assertArrayHasKey($p, $spec['paths'], $p);
        }
    }

    public function test_single_stock_record_is_a_simple_product_and_is_picked_automatically(): void
    {
        $v = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $v, 'product_id' => $this->mug, 'stock' => 4]);
        $mug = $this->api('GET', '/products/' . $this->mug)->assertOk()->json('data');
        $this->assertFalse($mug['has_variants']);
        $this->assertSame(4, $mug['total_stock']);
        $body = array_replace($this->orderBody(['external_id' => 'WC-2', 'sale_amount' => 400]), ['items' => [['product_id' => $this->mug, 'quantity' => 2]]]);
        $o = $this->api('POST', '/orders', $body)->assertStatus(201)->json('data');
        $this->assertSame($v, $o['items'][0]['variant_id']);
        $this->assertSame(2, DB::table('product_variants')->where('id', $v)->value('stock'));
        DB::table('orders')->where('id', $o['id'])->update(['status' => 'shipped']);
        $this->assertSame('in_transit', $this->api('GET', '/orders/' . $o['id'])->json('data.stage'));
    }

    public function test_product_changes_reach_websites_by_webhook_with_current_state(): void
    {
        $this->api('PUT', '/webhook', ['url' => 'https://shop.example.com/hook'])->assertCreated();
        $this->assertSame(0, Webhooks::scan()); // first run only records the catalogue
        $sent = [];
        Http::fake(function ($req) use (&$sent) { $sent[] = json_decode($req->body(), true) + ['_event' => $req->header('X-AzizBazar-Event')[0]]; return Http::response('ok', 200); });

        // Stock sold elsewhere + a price change → one inventory.updated with both products.
        DB::table('product_variants')->where('id', $this->vM)->update(['stock' => 1]);
        DB::table('product_reseller_prices')->where('product_id', $this->mug)->update(['reseller_price' => 130]);
        // A new reseller product, and one removed from the reseller list.
        $new = (string) Str::uuid();
        DB::table('products')->insert(['id' => $new, 'name_en' => 'New Bottle', 'slug' => 'new-bottle', 'price' => 300, 'is_active' => 1]);
        DB::table('product_reseller_prices')->insert(['product_id' => $new, 'reseller_price' => 150, 'suggested_selling_price' => 250]);
        DB::table('products')->where('id', $this->shirt)->update(['name_en' => 'Cotton Shirt (new fit)']);
        $this->assertGreaterThanOrEqual(3, Webhooks::scan());
        // Nothing changed → nothing new; a second scan does not duplicate pending events.
        DB::table('product_variants')->where('id', $this->vM)->update(['stock' => 0]); // changes again before sending
        Webhooks::scan();
        $this->assertSame(1, DB::table('reseller_webhook_deliveries')->where('event', 'inventory.updated')->where('status', 'pending')->count());
        Webhooks::deliver();

        $by = collect($sent)->groupBy('_event');
        $inv = collect($by['inventory.updated'][0]['data']['items'])->keyBy('product_id');
        $this->assertSame(0, $inv[$this->shirt]['total_stock']);            // the latest stock, not the value at detection time
        $this->assertFalse($inv[$this->shirt]['in_stock']);
        $this->assertEquals(130, $inv[$this->mug]['your_cost']);
        $this->assertTrue($inv[$new]['available']);
        $this->assertSame('New Bottle', $by['product.created'][0]['data']['product']['name']);
        $this->assertSame('Cotton Shirt (new fit)', $by['product.updated'][0]['data']['product']['name']);

        DB::table('product_reseller_prices')->where('product_id', $this->mug)->delete();
        Webhooks::scan(); Webhooks::deliver();
        $this->assertSame($this->mug, collect($sent)->firstWhere('_event', 'product.removed')['data']['product_id']);

        // Polling integrations see the same changes through updated_since.
        $since = now()->subMinutes(5)->toIso8601String();
        $d = collect($this->api('GET', '/inventory?updated_since=' . urlencode($since))->json('data'))->keyBy('product_id');
        $this->assertFalse($d[$this->mug]['available']);
        $this->assertSame(0, $d[$this->shirt]['total_stock']);
    }

    public function test_two_websites_get_their_own_keys_and_webhooks(): void
    {
        $this->app['auth']->forgetGuards();
        $k2 = $this->postJson('/api/rpc', ['fn' => 'reseller_api_key_create', 'args' => ['_label' => 'Mobile app']], ['Authorization' => 'Bearer ' . $this->rs])->assertOk()->json('data.api_key');
        // Both keys work; usage is counted per key.
        $this->api('GET', '/me')->assertOk();
        $this->app['auth']->forgetGuards();
        $this->json('GET', '/api/reseller/v1/me', [], ['Authorization' => 'Bearer ' . $k2])->assertOk()->assertJsonPath('data.api_key.label', 'Mobile app');
        $this->api('GET', '/products/nope')->assertStatus(404);

        $a = $this->api('PUT', '/webhook', ['url' => 'https://one.example.com/hook'])->assertCreated()->json('data');
        $b = $this->api('PUT', '/webhook', ['url' => 'https://two.example.com/hook'])->assertCreated()->json('data');
        // Re-registering site one (e.g. the plugin reconnecting) rotates only its own secret.
        $a2 = $this->api('PUT', '/webhook', ['url' => 'https://one.example.com/hook', 'rotate_secret' => true])->assertOk()->json('data');
        $this->assertNotSame($a['secret'], $a2['secret']);
        $this->assertSame($b['secret'], DB::table('reseller_webhooks')->where('id', $b['id'])->value('secret'));
        $this->assertCount(2, $this->api('GET', '/webhooks')->json('data'));

        Http::fake(['*' => Http::response('ok', 200)]);
        Webhooks::scan();
        $this->api('POST', '/orders', $this->orderBody())->assertCreated();
        Webhooks::scan();
        $this->assertSame(2, DB::table('reseller_webhook_deliveries')->where('event', 'order.created')->distinct()->count('webhook_id')); // one per site
        Webhooks::deliver();
        Http::assertSent(fn ($r) => str_contains($r->url(), 'one.example.com') && $r->header('X-AzizBazar-Event')[0] === 'order.created');
        Http::assertSent(fn ($r) => str_contains($r->url(), 'two.example.com') && $r->header('X-AzizBazar-Event')[0] === 'order.created');

        $this->api('DELETE', '/webhook?url=' . urlencode('https://two.example.com/hook'))->assertOk();
        $this->assertCount(1, $this->api('GET', '/webhooks')->json('data'));

        $this->app['auth']->forgetGuards();
        $ov = $this->postJson('/api/rpc', ['fn' => 'reseller_api_overview', 'args' => []], ['Authorization' => 'Bearer ' . $this->rs])->assertOk()->json('data');
        $this->assertCount(2, $ov['keys']);
        $first = collect($ov['keys'])->firstWhere('label', 'API key');
        $this->assertGreaterThanOrEqual(3, $first['today']['requests']);
        $this->assertSame(1, $first['today']['errors']);

        // Admin sees it and can revoke a key.
        $this->app['auth']->forgetGuards();
        $adm = $this->postJson('/api/rpc', ['fn' => 'admin_reseller_api', 'args' => ['_id' => $this->rid]], ['Authorization' => 'Bearer ' . $this->admin])->assertOk()->json('data');
        $this->assertCount(2, $adm['keys']);
        $this->assertArrayNotHasKey('secret', $adm['webhooks'][0]);
        $this->assertSame('WC-1001', $adm['recent_api_orders'][0]['reseller_external_id']);
        $mobile = collect($adm['keys'])->firstWhere('label', 'Mobile app');
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/rpc', ['fn' => 'admin_reseller_api_revoke', 'args' => ['_id' => $this->rid, '_key_id' => $mobile['id']]], ['Authorization' => 'Bearer ' . $this->admin])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->json('GET', '/api/reseller/v1/me', [], ['Authorization' => 'Bearer ' . $k2])->assertStatus(401);
    }

    public function test_preview_matches_the_real_order_and_cancel_gives_prepaid_back(): void
    {
        $p = $this->api('POST', '/orders/preview', $this->orderBody())->assertOk()->json('data');
        $this->assertTrue($p['can_place']);
        $this->assertSame(0, DB::table('orders')->count());
        $o = $this->api('POST', '/orders', $this->orderBody())->json('data');
        foreach (['customer_pays', 'items', 'delivery', 'your_cost', 'packaging', 'your_profit', 'prepaid_reserved'] as $f) {
            $this->assertEquals($o['money'][$f], $p['money'][$f], $f);
        }
        $bad = $this->api('POST', '/orders/preview', $this->orderBody(['sale_amount' => 900, 'items' => [['product_id' => $this->shirt, 'variant_id' => $this->vM, 'quantity' => 9]]]))->json('data');
        $this->assertFalse($bad['can_place']);
        $this->assertEqualsCanonicalizing(['out_of_stock', 'price_too_low'], array_column($bad['problems'], 'code'));

        // Not confirmed yet → cancelled at once, reservation and stock back.
        $this->assertEquals(930, DB::table('resellers')->where('id', $this->rid)->value('prepaid_balance'));
        $this->api('POST', '/orders/ext:WC-1001/cancel', ['reason' => 'Customer changed mind'])->assertOk()->assertJsonPath('meta.result', 'cancelled')->assertJsonPath('data.stage', 'cancelled');
        $this->assertEquals(1000, DB::table('resellers')->where('id', $this->rid)->value('prepaid_balance'));
        $this->assertSame(5, DB::table('product_variants')->where('id', $this->vM)->value('stock'));
        $this->api('POST', '/orders/ext:WC-1001/cancel')->assertOk()->assertJsonPath('meta.result', 'already_cancelled');

        // Confirmed → only a request to the team.
        $o2 = $this->api('POST', '/orders', $this->orderBody(['external_id' => 'WC-1002']))->json('data');
        DB::table('orders')->where('id', $o2['id'])->update(['status' => 'confirmed']);
        $this->api('POST', '/orders/' . $o2['id'] . '/cancel', ['reason' => 'Wrong size'])->assertStatus(202)->assertJsonPath('meta.result', 'requested');
        $this->assertSame('confirmed', DB::table('orders')->where('id', $o2['id'])->value('status'));
        $this->assertSame(1, DB::table('order_courier_notes')->where('order_id', $o2['id'])->where('requires_follow_up', 1)->where('note', 'like', 'CANCELLATION REQUESTED%')->count());
    }

    public function test_website_order_total_advance_and_source(): void
    {
        // customer_total includes delivery; the customer already paid ৳200 → courier collects the rest, profit less the advance on delivery
        $body = $this->orderBody(['external_id' => 'shop.example.com#77', 'source_site' => 'https://Shop.Example.com/', 'external_number' => '77', 'customer_total' => 1560, 'customer_paid' => 200]);
        unset($body['sale_amount']);
        $p = $this->api('POST', '/orders/preview', $body)->assertOk()->json('data.money');
        $this->assertEquals([1500, 60, 200, 1360, 490, 290, 0, 70], [$p['items'], $p['delivery'], $p['customer_paid'], $p['courier_collects'], $p['your_profit'], $p['paid_to_you_on_delivery'], $p['advance_reserved'], $p['prepaid_reserved']]);
        $o = $this->api('POST', '/orders', $body)->assertCreated()->json('data');
        $this->assertSame(['type' => 'api', 'site' => 'shop.example.com', 'number' => '77'], $o['source']);
        $this->assertEquals([1360, 490, 290], [$o['money']['courier_collects'], $o['money']['your_profit'], $o['money']['paid_to_you_on_delivery']]);
        $row = (array) DB::table('orders')->where('id', $o['id'])->first();
        $this->assertEquals(1360, \App\Functions\Courier::collectAmount($row));
        $this->assertEquals(290, $row['reseller_profit']);
        $this->api('GET', '/orders/' . rawurlencode('ext:shop.example.com#77'))->assertOk()->assertJsonPath('data.id', $o['id']);
        // Staff add an item (the screen recalculates the plain profit): the advance is still taken off, never paid twice
        $pendingBefore = (float) DB::table('resellers')->where('id', $this->rid)->value('pending_balance');
        \App\Domain\Ctx::begin(new \App\Gateway\Access(null));
        \App\Domain\Writer::update('orders', ['id' => $o['id']], ['reseller_sale_amount' => 1600, 'reseller_profit' => 590]);
        $this->assertEquals(390, DB::table('orders')->where('id', $o['id'])->value('reseller_profit'));
        $this->assertEquals($pendingBefore + 100, DB::table('resellers')->where('id', $this->rid)->value('pending_balance'));

        // Paid in full online: nothing to collect; the advance beyond the profit is held from prepaid and comes back on cancel
        DB::table('resellers')->where('id', $this->rid)->update(['prepaid_balance' => 2000]);
        $full = $this->orderBody(['external_id' => 'shop.example.com#78', 'customer_paid' => 1560]);
        $q = $this->api('POST', '/orders/preview', $full)->json('data.money');
        $this->assertEquals([0, 490, 0, 1070, 1140], [$q['courier_collects'], $q['your_profit'], $q['paid_to_you_on_delivery'], $q['advance_reserved'], $q['prepaid_reserved']]);
        $o2 = $this->api('POST', '/orders', $full)->assertCreated()->json('data');
        $this->assertEquals(860, DB::table('resellers')->where('id', $this->rid)->value('prepaid_balance'));
        $this->assertEquals(0, $o2['money']['courier_collects']);
        $this->assertEquals(490, $o2['money']['your_profit']);
        $this->api('POST', '/orders/' . $o2['id'] . '/cancel')->assertOk();
        $this->assertEquals(2000, DB::table('resellers')->where('id', $this->rid)->value('prepaid_balance'));

        // Finance: Aziz Bazar's money on a fully prepaid website order = held advance (cost + packaging + delivery), minus courier
        $o3 = $this->api('POST', '/orders', $this->orderBody(['external_id' => 'shop.example.com#79', 'customer_paid' => 1560]))->json('data');
        DB::table('orders')->where('id', $o3['id'])->update(['status' => 'delivered', 'courier_delivery_charge' => 60]);
        $f = \App\Services\FinanceReport::rows(fn ($qq) => $qq->where('o.id', $o3['id']))[0];
        $this->assertEquals(1070 - 60, $f['profit']);
        $this->assertEquals(0, $f['reseller_share']);

        // More than the total can't have been paid
        DB::table('product_variants')->where('id', $this->vM)->update(['stock' => 20]);
        $this->api('POST', '/orders', $this->orderBody(['external_id' => 'x-1', 'customer_paid' => 5000]))->assertStatus(422)->assertJsonPath('error.code', 'paid_too_much');
        $this->api('POST', '/orders/preview', $this->orderBody(['customer_paid' => -1]))->assertStatus(422)->assertJsonPath('error.details.customer_paid', fn ($v) => is_string($v));
    }

    public function test_customer_risk_counts_only(): void
    {
        $this->api('GET', '/customers/risk?phone=123')->assertStatus(422);
        $this->api('GET', '/customers/risk?phone=01799999999')->assertOk()->assertJsonPath('data.level', 'new')->assertJsonPath('data.aziz_bazar.orders', 0);
        $o = $this->api('POST', '/orders', $this->orderBody())->json('data');
        DB::table('orders')->where('id', $o['id'])->update(['status' => 'returned']);
        $r = $this->api('GET', '/customers/risk?phone=%2B8801712345678')->assertOk()->json('data');
        $this->assertSame(['orders' => 1, 'delivered' => 0, 'returned' => 1, 'cancelled' => 0], $r['aziz_bazar']);
        $this->assertSame('medium', $r['level']);
        $this->assertArrayNotHasKey('customer_name', $r);
    }
}
