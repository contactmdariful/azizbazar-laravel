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
}
