<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class LandingPagesTest extends TestCase
{
    use RefreshDatabase;

    private ?array $cachedAdmin = null;

    private function admin(): array
    {
        if ($this->cachedAdmin) { return $this->cachedAdmin; }
        $email = 'lpadmin-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        return $this->cachedAdmin = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    /** A plain staff member (not super_admin, so NOT auto-granted every permission) — for testing the landing.view/landing.manage gate itself. */
    private function managerUser(): array
    {
        $email = 'lpmanager-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'mgrpass12']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'manager']);
        $headers = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'mgrpass12'])->json('data.session.access_token')];
        return [$u->id, $headers];
    }

    private function approvedReseller(string $email, string $phone): array
    {
        $this->postJson('/api/functions/manage-resellers', ['action' => 'register', 'email' => $email, 'password' => 'rpass12', 'full_name' => 'R', 'phone' => $phone, 'business_name' => 'B'])->assertOk();
        $rid = DB::table('resellers')->where('email', $email)->value('id');
        $this->postJson('/api/functions/manage-resellers', ['action' => 'update', 'reseller_id' => $rid, 'full_name' => 'R', 'phone' => $phone, 'business_name' => 'B', 'status' => 'approved'], $this->admin())->assertOk();
        $rh = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'rpass12'])->json('data.session.access_token')];
        return [$rid, $rh];
    }

    private function makePremium(string $rid): void
    {
        $plan = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->first();
        DB::table('reseller_subscriptions')->insert(['id' => (string) Str::uuid(), 'reseller_id' => $rid, 'plan_id' => $plan->id, 'status' => 'active',
            'current_period_end' => now()->addDays(30), 'created_at' => now(), 'updated_at' => now()]);
    }

    private function product(string $name, float $price): string
    {
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => $name, 'slug' => Str::slug($name) . '-' . substr($id, 0, 6), 'price' => $price, 'is_active' => 1]);
        return $id;
    }

    public function test_admin_can_create_attach_products_and_publish_a_page_with_no_reseller_attribution(): void
    {
        $ah = $this->admin();
        $p1 = $this->product('Honey Jar', 450);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Pure Honey Offer'], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->assertSame('admin', $create->json('page.owner_type'));
        $this->assertSame('draft', $create->json('page.status'));

        // cannot publish with no products attached
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertStatus(400);

        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $p1, 'quantity' => 1, 'display_price' => 399]]], $ah)->assertOk();
        $pub = $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();
        $this->assertSame('published', $pub->json('page.status'));

        $slug = DB::table('landing_pages')->where('id', $id)->value('slug');
        $public = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame(399.0, (float) $public->json('products.0.effective_price'));

        $checkout = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slug, 'customer_name' => 'Cust', 'customer_phone' => '01811111001',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
        ])->assertOk();
        $order = DB::table('orders')->where('order_number', $checkout->json('order_number'))->first();
        $this->assertNull($order->reseller_id);
        $this->assertSame($id, $order->landing_page_id);
        $this->assertEquals(399, $order->subtotal);
        $this->assertEquals(459, $order->total); // 399 + 60 shipping
        $this->assertNull($order->reseller_profit);
    }

    public function test_free_tier_reseller_cannot_create_landing_pages(): void
    {
        [, $rh] = $this->approvedReseller('lpfree@example.com', '01711112201');
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'My Page'], $rh)
            ->assertStatus(403)->assertJsonFragment(['error' => 'Building landing pages requires an active Premium subscription. Please upgrade your plan.']);
    }

    public function test_premium_reseller_can_create_up_to_plan_limit_and_checkout_reuses_prepaid_balance_logic(): void
    {
        [$rid, $rh] = $this->approvedReseller('lppremium@example.com', '01711112202');
        $this->makePremium($rid);
        // enforce a finite limit for this test via a custom plan assignment
        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        DB::table('reseller_subscription_plans')->where('id', $planId)->update(['landing_page_limit' => 1]);

        $p1 = $this->product('Smart Watch', 1500);
        DB::table('product_reseller_prices')->insert(['product_id' => $p1, 'reseller_price' => 1000]);
        DB::table('reseller_settings')->insert(['id' => (string) Str::uuid(), 'packaging_cost' => 10]);
        DB::table('resellers')->where('id', $rid)->update(['prepaid_balance' => 500]);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Watch Deal'], $rh)->assertOk();
        $id = $create->json('page.id');
        $this->assertSame('reseller', $create->json('page.owner_type'));

        // limit = 1, already have 1 page -> next create is refused
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Second Page'], $rh)->assertStatus(403);

        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $p1, 'quantity' => 1, 'display_price' => 1800]]], $rh)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $rh)->assertOk();
        $slug = DB::table('landing_pages')->where('id', $id)->value('slug');

        // insufficient prepaid balance (needs shipping+packaging = 70, has 500 -> should pass actually)
        $checkout = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slug, 'customer_name' => 'Cust', 'customer_phone' => '01811111002',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
        ])->assertOk();
        $order = DB::table('orders')->where('order_number', $checkout->json('order_number'))->first();
        $this->assertSame($rid, $order->reseller_id);
        $this->assertEquals(1800 - 1000 - 10, $order->reseller_profit); // sale - base - packaging
        $this->assertEquals(70, $order->reseller_delivery_prepaid);
        $this->assertEquals(430, DB::table('resellers')->where('id', $rid)->value('prepaid_balance')); // 500 - 70
    }

    public function test_a_reseller_cannot_edit_another_resellers_page(): void
    {
        [$rid1, $rh1] = $this->approvedReseller('lpowner@example.com', '01711112203');
        $this->makePremium($rid1);
        [, $rh2] = $this->approvedReseller('lpintruder@example.com', '01711112204');
        $this->makePremium(DB::table('resellers')->where('email', 'lpintruder@example.com')->value('id'));

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Owner Page'], $rh1)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $rh2)->assertStatus(404);
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'title' => 'Hijacked'], $rh2)->assertStatus(404);
    }

    public function test_combo_price_overrides_sum_of_product_prices_at_checkout(): void
    {
        $ah = $this->admin();
        $p1 = $this->product('Perfume', 600);
        $p2 = $this->product('Soap', 150);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Combo Deal', 'combo_price' => 650], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [
            ['product_id' => $p1, 'quantity' => 1], ['product_id' => $p2, 'quantity' => 1],
        ]], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();
        $slug = DB::table('landing_pages')->where('id', $id)->value('slug');

        $checkout = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slug, 'customer_name' => 'Cust', 'customer_phone' => '01811111003',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'outside_dhaka',
        ])->assertOk();
        $order = DB::table('orders')->where('order_number', $checkout->json('order_number'))->first();
        $this->assertEquals(650, $order->subtotal); // combo price, not 750 (sum)
        $this->assertSame(2, DB::table('order_items')->where('order_id', $order->id)->count());
    }

    public function test_a_lapsed_premium_resellers_published_page_is_paused_publicly(): void
    {
        [$rid, $rh] = $this->approvedReseller('lplapsed@example.com', '01711112205');
        $this->makePremium($rid);
        $p1 = $this->product('Fan', 2000);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Fan Deal'], $rh)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $rh)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $rh)->assertOk();
        $slug = DB::table('landing_pages')->where('id', $id)->value('slug');
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();

        // subscription lapses
        DB::table('reseller_subscriptions')->where('reseller_id', $rid)->update(['status' => 'expired']);
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertStatus(404);
        $this->postJson('/api/functions/landing-pages', ['action' => 'checkout', 'slug' => $slug, 'customer_name' => 'C', 'customer_phone' => '01811111004', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka'])->assertStatus(404);
    }

    // ---- Phase 7.3: template library ----

    public function test_get_action_returns_tree_as_a_decoded_array_not_a_json_string(): void
    {
        // Regression test for a bug found while wiring the template library: `tree` is a JSON
        // column, so the raw DB row carries it as a JSON-encoded *string*. The `get` action must
        // decode it before returning, the same way `public_get` already does, or the builder UI's
        // `data.page.tree.map(...)` breaks (it would receive a string, not Block[]).
        $ah = $this->admin();
        $tree = [['id' => 'b1', 'type' => 'hero', 'props' => ['heading' => 'Hi'], 'style' => ['base' => []]]];
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Tree Test'], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'tree' => $tree], $ah)->assertOk();

        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertIsArray($get->json('page.tree'));
        $this->assertSame('hero', $get->json('page.tree.0.type'));
        $this->assertSame('Hi', $get->json('page.tree.0.props.heading'));
    }

    public function test_templates_list_returns_the_seeded_archetype_templates(): void
    {
        $ah = $this->admin();
        $list = $this->postJson('/api/functions/landing-pages', ['action' => 'templates_list'], $ah)->assertOk();
        $templates = $list->json('templates');
        $this->assertGreaterThanOrEqual(25, count($templates));
        $this->assertArrayHasKey('swatch_color', $templates[0]);
        $this->assertArrayHasKey('category', $templates[0]);

        // Each template's grid-card preview is derived from its own real hero block (heading/
        // subheading/colors), not a generic placeholder — picker shows genuine distinct content.
        $this->assertArrayHasKey('preview', $templates[0]);
        $this->assertArrayHasKey('heading', $templates[0]['preview']);
        $this->assertNotSame('', $templates[0]['preview']['heading']);
        $honey = collect($templates)->firstWhere('slug', 'grocery-honey');
        $this->assertStringContainsString('মধু', $honey['preview']['heading']);

        // Template browsing needs no auth at all for staff/resellers to see the catalog, but a
        // genuinely unauthenticated caller should still be rejected like any other non-public action.
        $this->postJson('/api/functions/landing-pages', ['action' => 'templates_list'])->assertStatus(401);
    }

    public function test_create_from_template_deep_copies_the_tree_and_never_mutates_the_template(): void
    {
        $ah = $this->admin();
        $templateId = DB::table('landing_page_templates')->where('slug', 'grocery-honey')->value('id');
        $originalTreeJson = DB::table('landing_page_templates')->where('id', $templateId)->value('tree');

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId, 'title' => 'My Honey Page'], $ah)->assertOk();
        $pageId = $create->json('page.id');
        $this->assertSame('draft', $create->json('page.status'));

        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $pageId], $ah)->assertOk();
        $tree = $get->json('page.tree');
        $this->assertNotEmpty($tree);
        $this->assertSame('hero', $tree[0]['type']);
        $this->assertTrue(collect($tree)->contains(fn ($b) => $b['type'] === 'orderform'));

        // Now edit the new page's tree and confirm the template row is untouched (copy, not reference).
        $edited = $tree; $edited[0]['props']['heading'] = 'EDITED HEADING';
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $pageId, 'tree' => $edited], $ah)->assertOk();
        $this->assertSame($originalTreeJson, DB::table('landing_page_templates')->where('id', $templateId)->value('tree'));

        $reGet = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $pageId], $ah)->assertOk();
        $this->assertSame('EDITED HEADING', $reGet->json('page.tree.0.props.heading'));
    }

    public function test_free_tier_reseller_cannot_create_from_template_either(): void
    {
        [, $rh] = $this->approvedReseller('lptplfree@example.com', '01711112206');
        $templateId = DB::table('landing_page_templates')->value('id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId], $rh)
            ->assertStatus(403)->assertJsonFragment(['error' => 'Building landing pages requires an active Premium subscription. Please upgrade your plan.']);
    }

    public function test_create_from_template_rejects_an_unknown_or_inactive_template(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => (string) Str::uuid()], $ah)->assertStatus(404);

        $templateId = DB::table('landing_page_templates')->value('id');
        DB::table('landing_page_templates')->where('id', $templateId)->update(['is_active' => false]);
        $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId], $ah)->assertStatus(404);
    }

    public function test_at_least_three_distinct_templates_are_end_to_end_editable_and_checkout_capable(): void
    {
        // Sample-verify editability across visually distinct archetypes (not just one): every
        // converted template's tree must contain a renderable hero + a working orderform block,
        // and instantiating a page from it must support the full publish -> public_get -> checkout
        // pipeline exactly like a hand-built page does.
        $ah = $this->admin();
        $phoneSuffix = 400;
        foreach (['grocery-honey', 'tech-headphone', 'casual-footwear', 'festive-gift-hamper'] as $slug) {
            $phoneSuffix++;
            $templateId = DB::table('landing_page_templates')->where('slug', $slug)->value('id');
            $this->assertNotNull($templateId, "template {$slug} should exist");

            $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId], $ah)->assertOk();
            $pageId = $create->json('page.id');
            $tree = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $pageId], $ah)->json('page.tree');
            $types = collect($tree)->pluck('type')->all();
            $this->assertContains('hero', $types, "{$slug}: missing hero block");
            $this->assertContains('orderform', $types, "{$slug}: missing orderform block");

            $p1 = $this->product("Prod for {$slug}", 500);
            $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $pageId, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $ah)->assertOk();
            $pub = $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $pageId], $ah)->assertOk();
            $this->assertSame('published', $pub->json('page.status'));
            $publicSlug = DB::table('landing_pages')->where('id', $pageId)->value('slug');
            $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $publicSlug])->assertOk();
            $checkout = $this->postJson('/api/functions/landing-pages', [
                'action' => 'checkout', 'slug' => $publicSlug, 'customer_name' => 'C', 'customer_phone' => '01911100' . $phoneSuffix,
                'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            ])->assertOk();
            $this->assertNotNull($checkout->json('order_number'));
        }
    }

    public function test_batch_two_templates_bring_the_library_to_all_twenty_five_plus_blank_and_are_editable(): void
    {
        // Phase 7.3b: the remaining 15 mockups were converted in a second migration. Sample-verify
        // a structurally distinct subset: a size/variant-style page (nida-khimar), two dark-theme
        // pages (cordless-trimmer, amoled-smartwatch), a multi-item bundle (family-bulk-pack), and
        // a spec/stats-style page (wifi-security-camera) -- plus confirm the full count is now 26
        // (the 25 named archetypes plus the seeded 'blank' template, 2026_12_24_000007).
        $ah = $this->admin();
        $list = $this->postJson('/api/functions/landing-pages', ['action' => 'templates_list'], $ah)->assertOk();
        $this->assertCount(26, $list->json('templates'));

        $phoneSuffix = 500;
        foreach (['nida-khimar', 'cordless-trimmer', 'amoled-smartwatch', 'family-bulk-pack', 'wifi-security-camera'] as $slug) {
            $phoneSuffix++;
            $templateId = DB::table('landing_page_templates')->where('slug', $slug)->value('id');
            $this->assertNotNull($templateId, "template {$slug} should exist");

            $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId], $ah)->assertOk();
            $pageId = $create->json('page.id');
            $tree = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $pageId], $ah)->json('page.tree');
            $types = collect($tree)->pluck('type')->all();
            $this->assertContains('hero', $types, "{$slug}: missing hero block");
            $this->assertContains('orderform', $types, "{$slug}: missing orderform block");

            $p1 = $this->product("Prod for {$slug}", 500);
            $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $pageId, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $ah)->assertOk();
            $pub = $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $pageId], $ah)->assertOk();
            $this->assertSame('published', $pub->json('page.status'));
            $publicSlug = DB::table('landing_pages')->where('id', $pageId)->value('slug');
            $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $publicSlug])->assertOk();
            $checkout = $this->postJson('/api/functions/landing-pages', [
                'action' => 'checkout', 'slug' => $publicSlug, 'customer_name' => 'C', 'customer_phone' => '01911100' . $phoneSuffix,
                'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
            ])->assertOk();
            $this->assertNotNull($checkout->json('order_number'));
        }

        // Deep-copy guarantee must hold for a batch-2 template too, not just the batch-1 sample
        // already covered above.
        $originalTreeJson = DB::table('landing_page_templates')->where('slug', 'organic-green-tea')->value('tree');
        $templateId = DB::table('landing_page_templates')->where('slug', 'organic-green-tea')->value('id');
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId], $ah)->assertOk();
        $pageId = $create->json('page.id');
        $tree = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $pageId], $ah)->json('page.tree');
        $tree[0]['props']['heading'] = 'EDITED';
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $pageId, 'tree' => $tree], $ah)->assertOk();
        $this->assertSame($originalTreeJson, DB::table('landing_page_templates')->where('id', $templateId)->value('tree'));
    }

    public function test_idempotent_reseed_migration_fills_gaps_without_duplicating_existing_rows(): void
    {
        // Regression guard for the live bug where the admin reported seeing no templates at all
        // despite every seeding migration showing as "Ran" in the deploy log -- whatever actually
        // caused that on the live database, this migration is meant to make the end state
        // unconditional. Simulate both the "nothing missing" case (must be a safe no-op) and the
        // "some rows are missing" case (must refill exactly the gap, by slug, with no duplicates).
        // 26 = the 25 named archetypes + the seeded 'blank' template (2026_12_24_000007); this
        // migration only ever touches the 25 named ones, so 'blank' rides along unaffected throughout.
        $this->assertCount(26, DB::table('landing_page_templates')->get());

        $migration = require base_path('database/migrations/2026_12_24_000003_reseed_landing_page_templates_idempotent.php');

        // Case 1: table already complete -- running it again must change nothing.
        $migration->up();
        $this->assertCount(26, DB::table('landing_page_templates')->get());
        $this->assertSame(1, DB::table('landing_page_templates')->where('slug', 'grocery-honey')->count());

        // Case 2: simulate the live symptom -- delete a few rows (as if they'd never made it in),
        // then confirm the migration refills exactly those slugs, with the exact original content,
        // and touches nothing else.
        $untouchedTree = DB::table('landing_page_templates')->where('slug', 'ethnic-saree')->value('tree');
        DB::table('landing_page_templates')->whereIn('slug', ['grocery-honey', 'casual-footwear'])->delete();
        $this->assertCount(24, DB::table('landing_page_templates')->get());

        $migration->up();

        $this->assertCount(26, DB::table('landing_page_templates')->get());
        $this->assertSame(1, DB::table('landing_page_templates')->where('slug', 'grocery-honey')->count());
        $this->assertSame(1, DB::table('landing_page_templates')->where('slug', 'casual-footwear')->count());
        // A slug that was never missing must be completely untouched by the refill.
        $this->assertSame($untouchedTree, DB::table('landing_page_templates')->where('slug', 'ethnic-saree')->value('tree'));
        // 'digital-course' must never come back -- Aziz Bazar sells no digital products, ever.
        $this->assertSame(0, DB::table('landing_page_templates')->where('slug', 'digital-course')->count());

        // Refilled rows must be genuinely usable, not placeholder/empty trees.
        $ah = $this->admin();
        $list = $this->postJson('/api/functions/landing-pages', ['action' => 'templates_list'], $ah)->assertOk();
        $this->assertCount(26, $list->json('templates'));
        $templateId = DB::table('landing_page_templates')->where('slug', 'grocery-honey')->value('id');
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId], $ah)->assertOk();
        $tree = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $create->json('page.id')], $ah)->json('page.tree');
        $this->assertContains('hero', collect($tree)->pluck('type')->all());
    }

    public function test_performance_stats_tracks_views_orders_and_per_template_breakdown(): void
    {
        $ah = $this->admin();
        $p1 = $this->product('Fan', 1200);
        $templateId = DB::table('landing_page_templates')->where('slug', 'grocery-honey')->value('id');

        $fromTemplate = $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $templateId, 'title' => 'Fan Offer'], $ah)->assertOk();
        $tid = $fromTemplate->json('page.id');
        $this->assertSame($templateId, $fromTemplate->json('page.template_id'));
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $tid, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $tid], $ah)->assertOk();

        $blank = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Blank Page'], $ah)->assertOk();
        $bid = $blank->json('page.id');

        // A reseller (even super_admin-approved) cannot see cross-store performance data.
        [$rid, $rh] = $this->approvedReseller('lpperf@example.com', '01711110000');
        $this->postJson('/api/functions/landing-pages', ['action' => 'stats'], $rh)->assertStatus(403);

        $slug = DB::table('landing_pages')->where('id', $tid)->value('slug');
        // Two visits to the published, template-sourced page.
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame(2, DB::table('landing_pages')->where('id', $tid)->value('views'));
        $this->assertSame(1, DB::table('landing_page_views')->where('page_id', $tid)->count());

        $checkout = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slug, 'customer_name' => 'Rafi', 'customer_address' => 'Mirpur, Dhaka',
            'customer_phone' => '01711112222', 'shipping_zone' => 'inside_dhaka',
        ])->assertOk();
        $this->assertNotNull($checkout->json('order_number'));

        $stats = $this->postJson('/api/functions/landing-pages', ['action' => 'stats', 'days' => 30], $ah)->assertOk();
        $pages = collect($stats->json('pages'));
        $tRow = $pages->firstWhere('id', $tid);
        $bRow = $pages->firstWhere('id', $bid);
        $this->assertSame(2, $tRow['views']);
        $this->assertSame(1, $tRow['orders']);
        $this->assertEqualsWithDelta(50.0, $tRow['conversion'], 0.01);
        $this->assertNotNull($tRow['template']); // template name present
        $this->assertSame(0, $bRow['views']);
        $this->assertNull($bRow['template']);

        $byTemplate = collect($stats->json('by_template'));
        $custom = $byTemplate->firstWhere('template_id', null);
        $this->assertSame(1, $custom['pages']); // the blank page
        $templateRow = $byTemplate->firstWhere('template_id', $templateId);
        $this->assertSame(1, $templateRow['pages']);
        $this->assertSame(2, $templateRow['views']);
        $this->assertSame(1, $templateRow['orders']);
    }

    /**
     * Phase 4 (landing-page spec completion): the frontend passes count_view:false on a same-session
     * re-fetch (e.g. a React Query refocus refetch) so a visitor who never left the page isn't
     * counted twice. The very first load of a session always omits it (defaults true).
     */
    public function test_public_get_with_count_view_false_does_not_increment_the_view_counters(): void
    {
        $ah = $this->admin();
        [$id, $slug] = $this->publishedPage($ah, 'No Double Count Page', 250);

        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame(1, DB::table('landing_pages')->where('id', $id)->value('views'));
        $this->assertSame(1, DB::table('landing_page_views')->where('page_id', $id)->count());

        // Same-session refetch: explicitly asks not to be counted again.
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug, 'count_view' => false])->assertOk();
        $this->assertSame(1, DB::table('landing_pages')->where('id', $id)->value('views'));
        $this->assertSame(1, DB::table('landing_page_views')->where('page_id', $id)->count());

        // A later call with count_view back to its default (true) counts normally again.
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame(2, DB::table('landing_pages')->where('id', $id)->value('views'));
    }

    /**
     * Phase 6 (ধাপ ৬ "page-list polish"): `views` was already tracked (incremented by public_get
     * above) but the admin `list` action's SELECT never included it, so the lifetime view count
     * was computed but unreachable from the list screen. Guards the one-line fix.
     */
    public function test_list_action_includes_the_lifetime_view_count_for_each_page(): void
    {
        $ah = $this->admin();
        [$id, $slug] = $this->publishedPage($ah, 'Views In List Page', 199);

        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();

        $list = $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $ah)->assertOk();
        $row = collect($list->json('pages'))->firstWhere('id', $id);
        $this->assertNotNull($row);
        $this->assertArrayHasKey('views', $row);
        $this->assertSame(2, $row['views']);
    }

    /**
     * Zabely parity (2026_12_24_000007): a genuinely blank starting point -- "Start from an empty
     * page with just the order form" -- must exist as a real, last-sorted template card in the
     * same grid as every other template, go through the identical create_from_template deep-copy
     * path (no special-casing), and its tree must contain nothing but a single orderform block.
     */
    public function test_blank_template_is_a_real_last_sorted_template_seeding_just_an_orderform_block(): void
    {
        $ah = $this->admin();
        $list = $this->postJson('/api/functions/landing-pages', ['action' => 'templates_list'], $ah)->assertOk();
        $templates = $list->json('templates');
        $this->assertSame('blank', end($templates)['slug'], 'Blank must sort last, matching Zabely\'s grid');

        $blank = collect($templates)->firstWhere('slug', 'blank');
        $this->assertSame('Blank', $blank['name']);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create_from_template', 'template_id' => $blank['id'], 'title' => 'My Blank Page'], $ah)->assertOk();
        $pageId = $create->json('page.id');

        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $pageId], $ah)->assertOk();
        $tree = $get->json('page.tree');
        $this->assertCount(1, $tree, 'blank-sourced page must contain nothing but the order form');
        $this->assertSame('orderform', $tree[0]['type']);

        // Fully usable end-to-end, same as any template-sourced page: attach a product, publish,
        // and complete a real checkout against it.
        $p1 = $this->product('Prod for blank', 500);
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $pageId, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $pageId], $ah)->assertOk();
        $publicSlug = DB::table('landing_pages')->where('id', $pageId)->value('slug');
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $publicSlug])->assertOk();
        $checkout = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $publicSlug, 'customer_name' => 'C', 'customer_phone' => '01911100777',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
        ])->assertOk();
        $this->assertNotNull($checkout->json('order_number'));

        // A page can still freely add every other block type on top of the blank start -- the
        // palette must not restrict what's reachable just because the page started empty.
        $allBlockTypes = ['hero', 'text', 'image', 'button', 'countdown', 'price', 'testimonial', 'faq', 'trustbadges', 'productcard', 'orderform', 'spacer', 'columns', 'divider', 'gallery', 'video', 'iconbox', 'stats', 'tabs', 'testimonialcarousel', 'socialproofbar', 'sharebar', 'pricingtable', 'stickycta', 'badge', 'beforeafter', 'statgauge', 'problemsolution', 'numberedfeatures', 'comparisontable'];
        $extended = array_merge($tree, array_map(fn ($t) => ['id' => "x-{$t}", 'type' => $t, 'props' => [], 'style' => ['base' => []]], $allBlockTypes));
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $pageId, 'tree' => $extended], $ah)->assertOk();
        $reGet = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $pageId], $ah)->assertOk();
        $this->assertCount(1 + count($allBlockTypes), $reGet->json('page.tree'));
    }

    /**
     * A legacy page whose saved tree is an empty array (e.g. created before 2026_12_24_000007, or
     * via the raw `create` action with no tree/template at all) must open to just the order form in
     * the builder -- never the old 6-block starter kit. This is a frontend-only concern
     * (LandingPageBuilder's `tree.length ? tree : defaultTree()` fallback in types.ts), verified
     * here at the API boundary: a bare `create` call still persists a truly empty tree server-side,
     * exactly as before -- the "never actually blank" bug was in the frontend fallback, not here.
     */
    public function test_bare_create_with_no_tree_persists_a_genuinely_empty_tree(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Bare Page'], $ah)->assertOk();
        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $create->json('page.id')], $ah)->assertOk();
        $this->assertSame([], $get->json('page.tree'));
    }

    private function staff(string $role = 'support'): array
    {
        $email = 'lpstaff-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'staffpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => $role]);
        return ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'staffpass'])->json('data.session.access_token')];
    }

    public function test_global_settings_can_be_read_by_any_staff_but_saved_only_by_an_admin(): void
    {
        $ah = $this->admin();
        $support = $this->staff('support');

        // Defaults before any save.
        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'global_settings_get'], $support)->assertOk();
        $this->assertFalse($get->json('settings.sticky_bar_enabled'));

        // A non-admin staff member (support) cannot change the shared settings.
        $this->postJson('/api/functions/landing-pages', [
            'action' => 'global_settings_save', 'settings' => ['sticky_bar_enabled' => true, 'sticky_bar_text' => 'Order now'],
        ], $support)->assertStatus(403);

        // An admin can.
        $save = $this->postJson('/api/functions/landing-pages', [
            'action' => 'global_settings_save',
            'settings' => [
                'sticky_bar_enabled' => true,
                'sticky_bar_text' => 'Order now',
                'auto_pixel_events' => true,
                'whatsapp_number' => '8801712345678',
                'whatsapp_message' => 'Hi, I am interested',
                'call_number' => '+8801712345678',
                'show_contact_phone' => true,
                'show_contact_desktop' => false,
                'default_button_text' => 'অর্ডার করুন',
            ],
        ], $ah)->assertOk();
        $this->assertTrue($save->json('settings.sticky_bar_enabled'));
        $this->assertSame('Order now', $save->json('settings.sticky_bar_text'));
        $this->assertSame('8801712345678', $save->json('settings.whatsapp_number'));

        // Every staff member (and the public renderer) now sees the saved values.
        $get2 = $this->postJson('/api/functions/landing-pages', ['action' => 'global_settings_get'], $support)->assertOk();
        $this->assertTrue($get2->json('settings.sticky_bar_enabled'));
        $this->assertSame('Order now', $get2->json('settings.sticky_bar_text'));
    }

    public function test_duplicate_trash_restore_flow_for_a_reseller_page_and_its_effect_on_the_plan_limit(): void
    {
        [$rid, $rh] = $this->approvedReseller('lptrash@example.com', '01711113001');
        $this->makePremium($rid);
        $p1 = $this->product('Lamp', 300);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Lamp Offer'], $rh)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $rh)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $rh)->assertOk();

        // Duplicate makes a draft copy carrying the same products, owned by the same reseller.
        $dup = $this->postJson('/api/functions/landing-pages', ['action' => 'duplicate', 'id' => $id], $rh)->assertOk();
        $dupId = $dup->json('page.id');
        $this->assertNotSame($id, $dupId);
        $this->assertSame('draft', $dup->json('page.status'));
        $this->assertStringContainsString('Lamp Offer', $dup->json('page.title'));
        $dupProducts = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $dupId], $rh)->assertOk()->json('products');
        $this->assertCount(1, $dupProducts);

        $listBefore = $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $rh)->assertOk();
        $this->assertSame(2, $listBefore->json('count'));

        // Trash the original: it disappears from the normal list, is unpublished, and no longer serves publicly.
        $slug = DB::table('landing_pages')->where('id', $id)->value('slug');
        $this->postJson('/api/functions/landing-pages', ['action' => 'trash', 'id' => $id], $rh)->assertOk();
        $this->assertSame('draft', DB::table('landing_pages')->where('id', $id)->value('status'));
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertStatus(404);

        $listAfter = $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $rh)->assertOk();
        $this->assertSame(1, $listAfter->json('count'));
        $this->assertFalse(collect($listAfter->json('pages'))->contains('id', $id));

        // A trashed page does not count against the reseller's plan limit: 2 pages were ever
        // created (the original, now trashed, and its duplicate) but only 1 is active, so a cap
        // of 2 still allows one more to be created.
        $plan = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->first();
        DB::table('reseller_subscription_plans')->where('id', $plan->id)->update(['landing_page_limit' => 2]);
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Another Page'], $rh)->assertOk();

        // The Trash view surfaces only the trashed page.
        $trashView = $this->postJson('/api/functions/landing-pages', ['action' => 'list', 'trash' => true], $rh)->assertOk();
        $this->assertCount(1, $trashView->json('pages'));
        $this->assertSame($id, $trashView->json('pages.0.id'));

        // Restore brings it back into the normal list (still a draft; publishing is a separate step).
        $this->postJson('/api/functions/landing-pages', ['action' => 'restore', 'id' => $id], $rh)->assertOk();
        $this->assertNull(DB::table('landing_pages')->where('id', $id)->value('deleted_at'));
        $listRestored = $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $rh)->assertOk();
        $this->assertTrue(collect($listRestored->json('pages'))->contains('id', $id));
    }

    public function test_duplicate_and_trash_are_ownership_scoped(): void
    {
        [$ridA, $rhA] = $this->approvedReseller('lpownera@example.com', '01711113002');
        [, $rhB] = $this->approvedReseller('lpownerb@example.com', '01711113003');
        $this->makePremium($ridA);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'A Page'], $rhA)->assertOk();
        $id = $create->json('page.id');

        $this->postJson('/api/functions/landing-pages', ['action' => 'duplicate', 'id' => $id], $rhB)->assertStatus(404);
        $this->postJson('/api/functions/landing-pages', ['action' => 'trash', 'id' => $id], $rhB)->assertStatus(404);
        $this->postJson('/api/functions/landing-pages', ['action' => 'restore', 'id' => $id], $rhB)->assertStatus(404);
    }

    public function test_template_get_returns_the_full_tree_for_the_preview_modal(): void
    {
        $ah = $this->admin();
        $templateId = DB::table('landing_page_templates')->where('slug', 'grocery-honey')->value('id');
        $resp = $this->postJson('/api/functions/landing-pages', ['action' => 'template_get', 'id' => $templateId], $ah)->assertOk();
        $this->assertIsArray($resp->json('template.tree'));
        $this->assertNotEmpty($resp->json('template.tree'));
    }

    // ---------------------------------------------------------------- A/B testing

    /** Creates, attaches one product to, and publishes a page; returns [id, slug]. */
    private function publishedPage(array $ah, string $title, float $price): array
    {
        $pid = $this->product($title . ' product', $price);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => $title], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $pid, 'quantity' => 1]]], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();
        return [$id, DB::table('landing_pages')->where('id', $id)->value('slug')];
    }

    public function test_a_page_with_no_ab_test_behaves_exactly_as_before(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Plain Page', 200);

        $resp = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk();
        $this->assertSame('Plain Page', $resp->json('page.title'));
        $resp->assertCookieMissing('ab_vid');

        $stats = $this->postJson('/api/functions/landing-pages', ['action' => 'stats', 'days' => 0], $ah)->assertOk();
        $row = collect($stats->json('pages'))->firstWhere('id', $idA);
        $this->assertNull($row['ab_test']);
    }

    public function test_configuring_a_test_without_starting_it_does_not_change_public_rendering(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Draft Test A', 200);
        [$idB] = $this->publishedPage($ah, 'Draft Test B', 300);

        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 100], $ah)->assertOk();

        $resp = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk();
        $this->assertSame('Draft Test A', $resp->json('page.title')); // still 'draft' status — not yet running
    }

    public function test_running_test_serves_variant_b_content_at_page_as_url_and_tags_the_order(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Running A', 200);
        [$idB] = $this->publishedPage($ah, 'Running B', 300);

        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 100], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_start', 'page_a_id' => $idA], $ah)->assertOk();

        $resp = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk();
        // Content comes from B (title/price), but identity (id/slug) stays A's own — no redirect.
        $this->assertSame('Running B', $resp->json('page.title'));
        $this->assertSame($idA, $resp->json('page.id'));
        $this->assertSame($slugA, $resp->json('page.slug'));
        $this->assertEquals(300.0, (float) $resp->json('products.0.effective_price'));
        $resp->assertCookie('ab_vid');

        $checkout = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slugA, 'customer_name' => 'Cust', 'customer_phone' => '01811112002',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
        ])->assertOk();
        $order = DB::table('orders')->where('order_number', $checkout->json('order_number'))->first();
        $this->assertSame($idA, $order->landing_page_id); // order always rolls up under page A's identity
        $this->assertSame('b', $order->ab_variant);
        $this->assertEquals(300, $order->subtotal); // priced from B's product, not A's
    }

    public function test_ab_off_query_override_always_forces_variant_a(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Override A', 200);
        [$idB] = $this->publishedPage($ah, 'Override B', 300);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 100], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_start', 'page_a_id' => $idA], $ah)->assertOk();

        $resp = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA, 'ab' => 'off'])->assertOk();
        $this->assertSame('Override A', $resp->json('page.title'));

        $checkout = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slugA, 'ab' => 'off', 'customer_name' => 'Cust', 'customer_phone' => '01811112003',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
        ])->assertOk();
        $order = DB::table('orders')->where('order_number', $checkout->json('order_number'))->first();
        $this->assertNull($order->ab_variant);
        $this->assertEquals(200, $order->subtotal); // priced from A's own product
    }

    public function test_same_visitor_sees_the_same_variant_on_repeat_visits(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Sticky A', 200);
        [$idB] = $this->publishedPage($ah, 'Sticky B', 300);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 50], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_start', 'page_a_id' => $idA], $ah)->assertOk();

        // API routes carry no EncryptCookies middleware (Laravel 11's default api group), so the
        // ab_vid cookie set in FunctionsController travels — and is read back by Request::cookie()
        // — as plain text; withUnencryptedCookie() matches that real request/response shape. JSON
        // test requests only attach cookies at all once withCredentials() is set.
        $vid = bin2hex(random_bytes(16));
        $first = $this->withCredentials()->withUnencryptedCookie('ab_vid', $vid)->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk();
        $firstTitle = $first->json('page.title');
        $first->assertCookieMissing('ab_vid'); // already had a valid vid — no new cookie set

        $second = $this->withCredentials()->withUnencryptedCookie('ab_vid', $vid)->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk();
        $this->assertSame($firstTitle, $second->json('page.title')); // same visitor id => same variant, every time
    }

    public function test_stopping_a_test_reverts_public_rendering_to_page_a_only(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Stop A', 200);
        [$idB] = $this->publishedPage($ah, 'Stop B', 300);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 100], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_start', 'page_a_id' => $idA], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk()->assertJsonPath('page.title', 'Stop B');

        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_stop', 'page_a_id' => $idA], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk()->assertJsonPath('page.title', 'Stop A');
    }

    public function test_performance_page_reports_per_variant_breakdown_once_a_test_has_traffic(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Stats A', 200);
        [$idB] = $this->publishedPage($ah, 'Stats B', 300);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 100], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_start', 'page_a_id' => $idA], $ah)->assertOk();

        $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slugA])->assertOk();
        $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slugA, 'customer_name' => 'Cust', 'customer_phone' => '01811112004',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka',
        ])->assertOk();

        $stats = $this->postJson('/api/functions/landing-pages', ['action' => 'stats', 'days' => 0], $ah)->assertOk();
        $row = collect($stats->json('pages'))->firstWhere('id', $idA);
        $this->assertNotNull($row['ab_test']);
        $this->assertSame('running', $row['ab_test']['status']);
        $this->assertSame(100, $row['ab_test']['split_percent']);
        $this->assertSame('Stats B', $row['ab_test']['page_b']['title']);
        $this->assertSame(1, $row['ab_test']['b']['views']);
        $this->assertSame(1, $row['ab_test']['b']['orders']);
        $this->assertSame(0, $row['ab_test']['a']['views']);
        // Page-level totals (unaffected by the variant split) still include this traffic.
        $this->assertSame(1, $row['views']);
        $this->assertSame(1, $row['orders']);
    }

    public function test_only_staff_can_manage_ab_tests(): void
    {
        [$ridA, $rhA] = $this->approvedReseller('lpabreseller@example.com', '01711114001');
        $this->makePremium($ridA);
        $ah = $this->admin();
        [$idA] = $this->publishedPage($ah, 'Guarded A', 200);
        [$idB] = $this->publishedPage($ah, 'Guarded B', 300);

        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 50], $rhA)->assertStatus(403);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_start', 'page_a_id' => $idA], $rhA)->assertStatus(403);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_stop', 'page_a_id' => $idA], $rhA)->assertStatus(403);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_delete', 'page_a_id' => $idA], $rhA)->assertStatus(403);
    }

    public function test_deleting_an_ab_test_clears_it_from_performance(): void
    {
        $ah = $this->admin();
        [$idA, $slugA] = $this->publishedPage($ah, 'Delete A', 200);
        [$idB] = $this->publishedPage($ah, 'Delete B', 300);
        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_save', 'page_a_id' => $idA, 'page_b_id' => $idB, 'split_percent' => 100], $ah)->assertOk();

        $this->postJson('/api/functions/landing-pages', ['action' => 'ab_test_delete', 'page_a_id' => $idA], $ah)->assertOk();

        $stats = $this->postJson('/api/functions/landing-pages', ['action' => 'stats', 'days' => 0], $ah)->assertOk();
        $row = collect($stats->json('pages'))->firstWhere('id', $idA);
        $this->assertNull($row['ab_test']);
    }

    // Elementor-style customization audit (ধাপ ২১): page-level reusable "theme colours" tokens —
    // stored on landing_pages.theme (2026_12_24_000008 migration), decoded back to an object (not a
    // JSON string) by `get`, round-tripped by `update`, and clearable by sending theme: null.
    public function test_theme_colours_round_trip_through_create_get_and_update(): void
    {
        $ah = $this->admin();

        $create = $this->postJson('/api/functions/landing-pages', [
            'action' => 'create', 'title' => 'Themed Page', 'theme' => ['primary' => '#16a34a', 'background' => '#ffffff'],
        ], $ah)->assertOk();
        $id = $create->json('page.id');

        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame(['primary' => '#16a34a', 'background' => '#ffffff'], $get->json('page.theme'));

        $this->postJson('/api/functions/landing-pages', [
            'action' => 'update', 'id' => $id, 'theme' => ['primary' => '#111827', 'text' => '#111827', 'muted' => '#6b7280'],
        ], $ah)->assertOk();
        $get2 = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame(['primary' => '#111827', 'text' => '#111827', 'muted' => '#6b7280'], $get2->json('page.theme'));

        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'theme' => null], $ah)->assertOk();
        $get3 = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertNull($get3->json('page.theme'));
    }

    public function test_a_page_created_without_a_theme_has_a_null_theme(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'No Theme Page'], $ah)->assertOk();
        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $create->json('page.id')], $ah)->assertOk();
        $this->assertNull($get->json('page.theme'));
    }

    // Advanced-builder pass: a block's colour can store a `token:<name>` reference instead of a
    // literal hex (see frontend ColorField/styleToCss) so the public renderer must receive the
    // page's theme alongside its tree in order to resolve those references at render time.
    public function test_public_get_includes_the_page_theme_so_token_bound_colours_resolve(): void
    {
        $ah = $this->admin();
        $p1 = $this->product('Token Theme Product', 500);
        $create = $this->postJson('/api/functions/landing-pages', [
            'action' => 'create', 'title' => 'Token Themed Page', 'theme' => ['primary' => '#16a34a', 'background' => '#ffffff', 'text' => '#111827', 'muted' => '#6b7280'],
        ], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();

        $slug = DB::table('landing_pages')->where('id', $id)->value('slug');
        $public = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame(['primary' => '#16a34a', 'background' => '#ffffff', 'text' => '#111827', 'muted' => '#6b7280'], $public->json('page.theme'));
    }

    // ---------------------------------------------------------------- Phase 1 (spec-driven completion): permissions

    // The migration grants landing.view/landing.manage to every Access::STAFF_ROLES role by default
    // (so no currently-staff account is locked out live) — so to exercise the gate meaningfully, a
    // team admin's "tighten this one person's access" tool is an explicit revoke override, same
    // precedence Access::hasPermission() already applies for every other module.

    public function test_a_staff_member_with_manage_explicitly_revoked_can_still_read_but_not_manage(): void
    {
        [$uid, $mh] = $this->managerUser();
        DB::table('user_permissions')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'permission' => 'landing.manage', 'permission_key' => 'landing.manage', 'override_type' => 'revoke', 'created_at' => now()]);

        $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $mh)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Blocked'], $mh)
            ->assertStatus(403)->assertJsonFragment(['error' => 'You do not have permission to do this']);
    }

    public function test_a_staff_member_with_both_landing_permissions_explicitly_revoked_is_blocked_from_both(): void
    {
        [$uid, $mh] = $this->managerUser();
        DB::table('user_permissions')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'permission' => 'landing.view', 'permission_key' => 'landing.view', 'override_type' => 'revoke', 'created_at' => now()]);
        DB::table('user_permissions')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'permission' => 'landing.manage', 'permission_key' => 'landing.manage', 'override_type' => 'revoke', 'created_at' => now()]);
        $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $mh)->assertStatus(403);
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Blocked'], $mh)->assertStatus(403);
    }

    public function test_a_staff_role_granted_landing_manage_can_create_and_edit_pages(): void
    {
        [$uid, $mh] = $this->managerUser();
        DB::table('user_permissions')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'permission' => 'landing.manage', 'permission_key' => 'landing.manage', 'override_type' => 'grant', 'created_at' => now()]);
        DB::table('user_permissions')->insert(['id' => Str::uuid(), 'user_id' => $uid, 'permission' => 'landing.view', 'permission_key' => 'landing.view', 'override_type' => 'grant', 'created_at' => now()]);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Manager Made Page'], $mh)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $create->json('page.id'), 'title' => 'Renamed'], $mh)->assertOk();
    }

    public function test_an_explicit_revoke_overrides_a_role_grant_for_landing_manage(): void
    {
        $email = 'lprevoked-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'revokedpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'manager']);
        DB::table('user_permissions')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'permission' => 'landing.manage', 'permission_key' => 'landing.manage', 'override_type' => 'revoke', 'created_at' => now()]);
        $h = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'revokedpass'])->json('data.session.access_token')];

        // 'manager' is role-granted landing.manage by the Phase-1 migration, but this user's explicit
        // revoke must win (same precedence Access::hasPermission() already uses for every other module).
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Should Be Blocked'], $h)->assertStatus(403);
    }

    public function test_every_current_staff_role_keeps_full_landing_access_after_the_permission_gate_was_added(): void
    {
        // The migration grants landing.view/landing.manage to every Access::STAFF_ROLES role so no
        // currently-staff account is locked out live. Verify for a role other than super_admin too.
        $email = 'lpsupport-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'supportpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'support']);
        $h = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'supportpass'])->json('data.session.access_token')];

        $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $h)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Support Page'], $h)->assertOk();
    }

    // ---------------------------------------------------------------- Phase 1: "My blocks" library

    public function test_staff_can_save_list_and_delete_a_reusable_block(): void
    {
        $ah = $this->admin();
        $blocks = [['id' => 'b1', 'type' => 'heading', 'props' => ['text' => 'Hi'], 'style' => ['base' => []]]];
        $save = $this->postJson('/api/functions/landing-pages', ['action' => 'block_save', 'name' => 'Intro header', 'blocks' => $blocks], $ah)->assertOk();
        $id = $save->json('block.id');
        $this->assertSame($blocks, $save->json('block.blocks'));

        $list = $this->postJson('/api/functions/landing-pages', ['action' => 'blocks_list'], $ah)->assertOk();
        $this->assertTrue(collect($list->json('blocks'))->contains(fn ($b) => $b['id'] === $id));

        $this->postJson('/api/functions/landing-pages', ['action' => 'block_delete', 'id' => $id], $ah)->assertOk();
        $list2 = $this->postJson('/api/functions/landing-pages', ['action' => 'blocks_list'], $ah)->assertOk();
        $this->assertFalse(collect($list2->json('blocks'))->contains(fn ($b) => $b['id'] === $id));
    }

    public function test_block_save_rejects_an_empty_name_or_empty_blocks(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/landing-pages', ['action' => 'block_save', 'name' => '', 'blocks' => [['id' => 'x']]], $ah)->assertStatus(400);
        $this->postJson('/api/functions/landing-pages', ['action' => 'block_save', 'name' => 'Empty', 'blocks' => []], $ah)->assertStatus(400);
    }

    public function test_a_reseller_cannot_reach_the_shared_blocks_library(): void
    {
        [, $rh] = $this->approvedReseller('lpblocksreseller@example.com', '01711113301');
        $this->postJson('/api/functions/landing-pages', ['action' => 'blocks_list'], $rh)->assertStatus(403);
        $this->postJson('/api/functions/landing-pages', ['action' => 'block_save', 'name' => 'X', 'blocks' => [['id' => 'x']]], $rh)->assertStatus(403);
    }

    // ---------------------------------------------------------------- Phase 1: revision history

    public function test_creating_and_editing_a_page_builds_revision_history_without_duplicating_unchanged_saves(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Rev Page', 'tree' => [['id' => 'b1', 'type' => 'heading']]], $ah)->assertOk();
        $id = $create->json('page.id');

        $revs1 = $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $ah)->assertOk();
        $this->assertCount(1, $revs1->json('revisions')); // the initial create already snapshots one revision

        // Saving the exact same tree again must NOT add a second revision.
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'tree' => [['id' => 'b1', 'type' => 'heading']]], $ah)->assertOk();
        $revs2 = $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $ah)->assertOk();
        $this->assertCount(1, $revs2->json('revisions'));

        // A genuinely different tree adds a new revision.
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'tree' => [['id' => 'b1', 'type' => 'heading'], ['id' => 'b2', 'type' => 'text']]], $ah)->assertOk();
        $revs3 = $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $ah)->assertOk();
        $this->assertCount(2, $revs3->json('revisions'));

        $revisionId = $revs3->json('revisions.0.id');
        $one = $this->postJson('/api/functions/landing-pages', ['action' => 'revision', 'id' => $revisionId], $ah)->assertOk();
        $this->assertIsArray($one->json('revision.content.tree'));
    }

    public function test_revision_history_is_capped_at_the_most_recent_thirty_per_page(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Capped Page'], $ah)->assertOk();
        $id = $create->json('page.id');

        for ($i = 0; $i < 35; $i++) {
            $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'tree' => [['id' => "b{$i}", 'type' => 'text']]], $ah)->assertOk();
        }
        $revs = $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $ah)->assertOk();
        $this->assertCount(30, $revs->json('revisions'));
    }

    public function test_restoring_a_revision_brings_back_its_tree_and_itself_becomes_a_new_current_revision(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Restore Page', 'tree' => [['id' => 'v1', 'type' => 'heading']]], $ah)->assertOk();
        $id = $create->json('page.id');
        $firstRevisionId = $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $ah)->json('revisions.0.id');

        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'tree' => [['id' => 'v2', 'type' => 'heading']]], $ah)->assertOk();

        $this->postJson('/api/functions/landing-pages', ['action' => 'revision_restore', 'id' => $firstRevisionId], $ah)->assertOk();
        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame([['id' => 'v1', 'type' => 'heading']], $get->json('page.tree'));

        // Phase 5 fix: a restore itself snapshots as a new, current revision (was previously a no-op
        // on the revisions table despite this behavior being documented) -- create (v1) + update (v2)
        // + restore-to-v1 = 3 revisions, and the newest one matches the restored tree.
        $revsAfter = $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $ah)->assertOk();
        $this->assertCount(3, $revsAfter->json('revisions'));
        $newest = $this->postJson('/api/functions/landing-pages', ['action' => 'revision', 'id' => $revsAfter->json('revisions.0.id')], $ah)->assertOk();
        $this->assertSame([['id' => 'v1', 'type' => 'heading']], $newest->json('revision.content.tree'));
    }

    public function test_a_reseller_can_only_see_revisions_for_their_own_page(): void
    {
        [$rid, $rh] = $this->approvedReseller('lprevreseller@example.com', '01711113302');
        $this->makePremium($rid);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Reseller Rev Page'], $rh)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $rh)->assertOk();

        [, $rh2] = $this->approvedReseller('lprevreseller2@example.com', '01711113303');
        $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $rh2)->assertStatus(404);
    }

    // ---------------------------------------------------------------- Phase 1: slug + size validation

    public function test_a_title_that_would_slugify_to_a_reserved_word_gets_a_numeric_suffix_instead(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Admin'], $ah)->assertOk();
        $slug = DB::table('landing_pages')->where('id', $create->json('page.id'))->value('slug');
        $this->assertNotSame('admin', $slug);
        $this->assertStringStartsWith('admin-', $slug);
    }

    public function test_an_oversized_tree_is_rejected_on_create_and_update(): void
    {
        $ah = $this->admin();
        $huge = [];
        for ($i = 0; $i < 20000; $i++) { $huge[] = ['id' => "b{$i}", 'type' => 'text', 'props' => ['text' => str_repeat('x', 50)]]; }
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Huge Page', 'tree' => $huge], $ah)
            ->assertStatus(400)->assertJsonFragment(['error' => 'Page content is too large']);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Normal Then Huge'], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $create->json('page.id'), 'tree' => $huge], $ah)
            ->assertStatus(400)->assertJsonFragment(['error' => 'Page content is too large']);
    }

    // ------------------------------------------------- ধাপ ৩২+: custom-HTML mode + page Custom CSS

    public function test_a_page_defaults_to_builder_mode_with_no_custom_html_or_css(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Default Mode Page'], $ah)->assertOk();
        $this->assertSame('builder', $create->json('page.mode'));
        $this->assertNull($create->json('page.custom_html'));
        $this->assertNull($create->json('page.custom_css'));
    }

    public function test_create_accepts_html_mode_with_custom_html_and_css_and_strips_scripts_and_imports(): void
    {
        $ah = $this->admin();
        $html = '<section><h1>Headline</h1><script>alert(1)</script><a href="#order" data-order>Order</a></section>';
        $css = '@import url("evil.css"); .lp h1 { color: red } <script>alert(2)</script>';
        $create = $this->postJson('/api/functions/landing-pages', [
            'action' => 'create', 'title' => 'Custom HTML Page', 'mode' => 'html', 'custom_html' => $html, 'custom_css' => $css,
        ], $ah)->assertOk();

        $this->assertSame('html', $create->json('page.mode'));
        $this->assertStringNotContainsString('<script>', $create->json('page.custom_html'));
        $this->assertStringContainsString('data-order', $create->json('page.custom_html'));
        $this->assertStringNotContainsString('@import', $create->json('page.custom_css'));
        $this->assertStringNotContainsString('<script>', $create->json('page.custom_css'));
        $this->assertStringContainsString('color: red', $create->json('page.custom_css'));

        // An unrecognized mode value silently falls back to 'builder' rather than being stored verbatim.
        $create2 = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Bad Mode', 'mode' => 'weird'], $ah)->assertOk();
        $this->assertSame('builder', $create2->json('page.mode'));
    }

    public function test_update_can_switch_a_page_into_html_mode_and_back_and_public_get_reflects_it(): void
    {
        $ah = $this->admin();
        $p1 = $this->product('HTML Mode Product', 500);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Switchable Page'], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $p1, 'quantity' => 1]]], $ah)->assertOk();

        $this->postJson('/api/functions/landing-pages', [
            'action' => 'update', 'id' => $id, 'mode' => 'html', 'custom_html' => '<h1>Hi</h1>', 'custom_css' => '.lp{color:blue}',
        ], $ah)->assertOk();

        $pub = $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();
        $slug = $pub->json('page.slug');
        $public = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame('html', $public->json('page.mode'));
        $this->assertSame('<h1>Hi</h1>', $public->json('page.custom_html'));
        $this->assertSame('.lp{color:blue}', $public->json('page.custom_css'));

        // Switching a single field (custom_css only) must not clobber custom_html that wasn't sent.
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'custom_css' => '.lp{color:green}'], $ah)->assertOk();
        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame('<h1>Hi</h1>', $get->json('page.custom_html'));
        $this->assertSame('.lp{color:green}', $get->json('page.custom_css'));

        // Switching back to builder mode keeps the stored custom_html/css around (so toggling the
        // checkbox off and back on in the builder doesn't lose what was pasted).
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'mode' => 'builder'], $ah)->assertOk();
        $get2 = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame('builder', $get2->json('page.mode'));
        $this->assertSame('<h1>Hi</h1>', $get2->json('page.custom_html'));
    }

    public function test_an_oversized_custom_html_or_css_is_rejected(): void
    {
        $ah = $this->admin();
        $hugeHtml = str_repeat('x', 500 * 1024);
        $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Huge HTML', 'mode' => 'html', 'custom_html' => $hugeHtml], $ah)
            ->assertStatus(400);

        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Then Huge CSS'], $ah)->assertOk();
        $hugeCss = str_repeat('y', 200 * 1024);
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $create->json('page.id'), 'custom_css' => $hugeCss], $ah)
            ->assertStatus(400);
    }

    public function test_duplicating_an_html_mode_page_copies_mode_and_custom_html_css(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', [
            'action' => 'create', 'title' => 'Original HTML Page', 'mode' => 'html', 'custom_html' => '<p>Original</p>', 'custom_css' => '.x{}',
        ], $ah)->assertOk();
        $dup = $this->postJson('/api/functions/landing-pages', ['action' => 'duplicate', 'id' => $create->json('page.id')], $ah)->assertOk();
        $this->assertSame('html', $dup->json('page.mode'));
        $this->assertSame('<p>Original</p>', $dup->json('page.custom_html'));
        $this->assertSame('.x{}', $dup->json('page.custom_css'));
    }

    public function test_restoring_a_revision_also_restores_mode_and_custom_html_css(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Revision Mode Page'], $ah)->assertOk();
        $id = $create->json('page.id');
        $firstRevisionId = $this->postJson('/api/functions/landing-pages', ['action' => 'revisions', 'id' => $id], $ah)->json('revisions.0.id');

        $this->postJson('/api/functions/landing-pages', [
            'action' => 'update', 'id' => $id, 'mode' => 'html', 'custom_html' => '<h1>v2</h1>', 'custom_css' => '.v2{}',
        ], $ah)->assertOk();

        $this->postJson('/api/functions/landing-pages', ['action' => 'revision_restore', 'id' => $firstRevisionId], $ah)->assertOk();
        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame('builder', $get->json('page.mode'));
        $this->assertNull($get->json('page.custom_html'));
        $this->assertNull($get->json('page.custom_css'));
    }

    /** The new Section-model editor (SectionPageBuilder/SectionPageRenderer) stores its content as
     *  a `{ v: 2, theme, sections }` object in the SAME `tree` column a v1 page's Block[] tree uses
     *  -- `mode: 'builder2'` is what tells every reader (the frontend, and nothing in this backend)
     *  which shape to expect. The backend itself only needs to: accept 'builder2' as a valid mode,
     *  round-trip whatever JSON shape `tree` holds without caring about it, and include `mode` in
     *  `list` so the admin UI knows which editor to open without a second request. */
    public function test_builder2_mode_round_trips_the_section_model_content_shape_through_create_update_get_and_list(): void
    {
        $ah = $this->admin();
        $content = ['v' => 2, 'theme' => ['bg' => '#fff', 'surface' => '#f5f5f5', 'text' => '#111', 'muted' => '#666', 'accent' => '#f97316', 'accentText' => '#fff', 'deep' => '#c2410c', 'font' => 'hind', 'radius' => 12],
            'sections' => [['id' => 's1', 'columns' => [['id' => 'c1', 'span' => 12, 'widgets' => [['id' => 'w1', 'type' => 'heading', 'props' => ['text' => 'Hi'], 'style' => []]], 'style' => []]], 'style' => []]]];

        $p1 = $this->product('V2 Honey Jar', 450);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'V2 Page', 'mode' => 'builder2', 'tree' => $content], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->assertSame('builder2', $create->json('page.mode'));
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $p1, 'quantity' => 1, 'display_price' => null]]], $ah)->assertOk();

        $get = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame('builder2', $get->json('page.mode'));
        $this->assertSame(2, $get->json('page.tree.v'));
        $this->assertSame('heading', $get->json('page.tree.sections.0.columns.0.widgets.0.type'));

        // A later `update` can replace the whole content object, same as a v1 page replaces its tree.
        $content['sections'][0]['columns'][0]['widgets'][0]['props']['text'] = 'Updated';
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id, 'tree' => $content], $ah)->assertOk();
        $get2 = $this->postJson('/api/functions/landing-pages', ['action' => 'get', 'id' => $id], $ah)->assertOk();
        $this->assertSame('Updated', $get2->json('page.tree.sections.0.columns.0.widgets.0.props.text'));

        // `list` must expose `mode` so the admin page list can route "Edit" to the right editor
        // without a second round-trip.
        $list = $this->postJson('/api/functions/landing-pages', ['action' => 'list'], $ah)->assertOk();
        $row = collect($list->json('pages'))->firstWhere('id', $id);
        $this->assertSame('builder2', $row['mode']);

        // Publishing and public_get work exactly as for a v1 page -- the backend never inspects
        // `tree`'s shape, just passes it through.
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();
        $slug = $get2->json('page.slug');
        $pub = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame('builder2', $pub->json('page.mode'));
        $this->assertSame('Updated', $pub->json('page.tree.sections.0.columns.0.widgets.0.props.text'));
    }

    public function test_an_invalid_mode_value_silently_falls_back_to_builder_not_builder2(): void
    {
        $ah = $this->admin();
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Bad Mode', 'mode' => 'not-a-real-mode'], $ah)->assertOk();
        $this->assertSame('builder', $create->json('page.mode'));
    }

    private function orderFormPage(array $ah, array $links, ?float $combo = null): string
    {
        $id = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Order Form ' . Str::random(5), 'combo_price' => $combo], $ah)->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => $links], $ah)->assertOk();
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();
        return DB::table('landing_pages')->where('id', $id)->value('slug');
    }

    public function test_public_get_returns_images_variants_and_the_real_delivery_charges(): void
    {
        $ah = $this->admin();
        $pid = $this->product('Rack', 900);
        DB::table('product_images')->insert([
            ['id' => (string) Str::uuid(), 'product_id' => $pid, 'image_url' => 'https://x.test/a.jpg', 'sort_order' => 0],
            ['id' => (string) Str::uuid(), 'product_id' => $pid, 'image_url' => 'https://x.test/b.jpg', 'sort_order' => 1],
        ]);
        $color = (string) Str::uuid();
        DB::table('colors')->insert(['id' => $color, 'name' => 'Black', 'hex_code' => '#000000']);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $pid, 'color_id' => $color, 'stock' => 4]);
        DB::table('site_settings')->insert(['id' => (string) Str::uuid(), 'key' => 'shipping_rates', 'value' => json_encode(['inside_dhaka' => 70, 'outside_dhaka' => 130])]);
        $slug = $this->orderFormPage($ah, [['product_id' => $pid, 'quantity' => 1]]);

        $r = $this->postJson('/api/functions/landing-pages', ['action' => 'public_get', 'slug' => $slug])->assertOk();
        $this->assertSame(['https://x.test/a.jpg', 'https://x.test/b.jpg'], $r->json('products.0.images'));
        $this->assertSame('Black', $r->json('products.0.variants.0.color'));
        $this->assertSame(4, $r->json('products.0.variants.0.stock'));
        $this->assertEquals(70, $r->json('global.shipping_rates.inside_dhaka'));
        $this->assertEquals(130, $r->json('global.shipping_rates.outside_dhaka'));
    }

    public function test_checkout_orders_the_chosen_quantity_and_variant(): void
    {
        $ah = $this->admin();
        $pid = $this->product('Rack', 900);
        $color = (string) Str::uuid();
        DB::table('colors')->insert(['id' => $color, 'name' => 'Silver', 'hex_code' => '#cccccc']);
        $vid = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $vid, 'product_id' => $pid, 'color_id' => $color, 'stock' => 5]);
        $slug = $this->orderFormPage($ah, [['product_id' => $pid, 'quantity' => 1]]);

        $r = $this->postJson('/api/functions/landing-pages', [
            'action' => 'checkout', 'slug' => $slug, 'customer_name' => 'Cust', 'customer_phone' => '01811111093',
            'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka', 'qty' => 3, 'variants' => [$pid => $vid],
        ])->assertOk();
        $order = DB::table('orders')->where('order_number', $r->json('order_number'))->first();
        $this->assertEquals(2700, $order->subtotal);
        $item = DB::table('order_items')->where('order_id', $order->id)->first();
        $this->assertSame(3, (int) $item->quantity);
        $this->assertSame('Silver', $item->color);
    }

    public function test_checkout_quantity_is_capped_and_a_foreign_variant_is_refused(): void
    {
        $ah = $this->admin();
        $pid = $this->product('Rack', 100);
        $other = $this->product('Other', 100);
        $vid = (string) Str::uuid();
        DB::table('product_variants')->insert(['id' => $vid, 'product_id' => $other, 'stock' => 5]);
        $slug = $this->orderFormPage($ah, [['product_id' => $pid, 'quantity' => 1]], 150);
        $base = ['action' => 'checkout', 'slug' => $slug, 'customer_name' => 'Cust', 'customer_address' => 'Dhaka', 'shipping_zone' => 'inside_dhaka'];

        $r = $this->postJson('/api/functions/landing-pages', $base + ['customer_phone' => '01811111094', 'qty' => 50])->assertOk();
        $this->assertEquals(1500, DB::table('orders')->where('order_number', $r->json('order_number'))->value('subtotal')); // combo 150 x 10

        $bad = $this->postJson('/api/functions/landing-pages', $base + ['customer_phone' => '01811111095', 'variants' => [$pid => $vid]]);
        $this->assertNotEquals(200, $bad->status());
    }

    public function test_list_marks_pages_made_in_the_section_editor_even_in_html_mode(): void
    {
        $ah = $this->admin();
        $v2 = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'New editor page', 'mode' => 'builder2', 'tree' => ['v' => 2, 'theme' => ['bg' => '#fff'], 'sections' => []]], $ah)->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $v2, 'mode' => 'html', 'custom_html' => '<h1>x</h1>'], $ah)->assertOk();
        $old = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Old editor page', 'tree' => [['id' => 'b1', 'type' => 'heading']]], $ah)->json('page.id');

        $pages = collect($this->postJson('/api/functions/landing-pages', ['action' => 'list'], $ah)->assertOk()->json('pages'))->keyBy('id');
        $this->assertTrue($pages[$v2]['v2']);
        $this->assertSame('html', $pages[$v2]['mode']);
        $this->assertFalse($pages[$old]['v2']);
        $this->assertArrayNotHasKey('tree', $pages[$v2]);
    }
}
