<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Phase 9 -- reseller product-sync API: a reseller generates an API key from the dashboard
 * (premium-gated), and their own external website calls GET /api/reseller-products/v1 with
 * that key to pull the reseller-enabled product catalog.
 */
class ResellerApiTest extends TestCase
{
    use RefreshDatabase;

    private ?array $cachedAdmin = null;

    private function admin(): array
    {
        if ($this->cachedAdmin) { return $this->cachedAdmin; }
        $email = 'apiadmin-' . Str::random(8) . '@example.com';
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

    private function makePremium(string $resellerId): void
    {
        $planId = DB::table('reseller_subscription_plans')->where('slug', 'premium_monthly')->value('id');
        $this->postJson('/api/functions/manage-subscriptions', ['action' => 'admin_assign', 'reseller_id' => $resellerId, 'plan_id' => $planId], $this->admin())->assertOk();
    }

    private function makeResellerProduct(string $name = 'API Test Product'): string
    {
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => $name, 'slug' => Str::slug($name) . '-' . substr($id, 0, 6), 'price' => 500, 'is_active' => 1]);
        DB::table('product_reseller_prices')->insert(['product_id' => $id, 'reseller_price' => 350, 'suggested_selling_price' => 450, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('product_images')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'image_url' => '/img/a.jpg', 'sort_order' => 1]);
        DB::table('product_variants')->insert(['id' => (string) Str::uuid(), 'product_id' => $id, 'stock' => 20]);
        return $id;
    }

    public function test_api_key_actions_are_denied_without_an_active_premium_subscription(): void
    {
        [, $rh] = $this->approvedReseller('apikey1@example.com', '01711112201');
        $r = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], $rh)->assertOk();
        $this->assertFalse($r->json('success'));
        $this->assertStringContainsString('Premium', $r->json('error'));
    }

    public function test_premium_reseller_can_generate_view_and_revoke_an_api_key(): void
    {
        [$rid, $rh] = $this->approvedReseller('apikey2@example.com', '01711112202');
        $this->makePremium($rid);

        $status0 = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_status'], $rh)->assertOk();
        $this->assertFalse($status0->json('has_key'));

        $gen = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], $rh)->assertOk();
        $this->assertTrue(str_starts_with($gen->json('api_key'), 'rsk_'));

        $status1 = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_status'], $rh)->assertOk();
        $this->assertTrue($status1->json('has_key'));
        $this->assertSame($gen->json('key_prefix'), $status1->json('key_prefix'));

        // Generating again retires the old key silently (one active key at a time).
        $gen2 = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], $rh)->assertOk();
        $this->assertNotSame($gen->json('api_key'), $gen2->json('api_key'));
        $this->getJson('/api/reseller-products/v1', ['Authorization' => 'Bearer ' . $gen->json('api_key')])->assertStatus(401);

        $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_revoke'], $rh)->assertOk();
        $status2 = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_status'], $rh)->assertOk();
        $this->assertFalse($status2->json('has_key'));
    }

    public function test_external_products_endpoint_requires_a_valid_key(): void
    {
        $this->getJson('/api/reseller-products/v1')->assertStatus(401);
        $this->getJson('/api/reseller-products/v1', ['Authorization' => 'Bearer rsk_doesnotexist'])->assertStatus(401);
    }

    public function test_external_products_endpoint_returns_reseller_enabled_products_for_a_premium_key(): void
    {
        [$rid, $rh] = $this->approvedReseller('apikey3@example.com', '01711112203');
        $this->makePremium($rid);
        $this->makeResellerProduct('Kitchen Gadget');
        // A product with no product_reseller_prices row must never appear -- it isn't enabled for resellers.
        DB::table('products')->insert(['id' => (string) Str::uuid(), 'name_en' => 'Not for resellers', 'slug' => 'not-for-resellers', 'price' => 100, 'is_active' => 1]);

        $gen = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], $rh)->assertOk();
        $key = $gen->json('api_key');

        $r = $this->getJson('/api/reseller-products/v1', ['Authorization' => 'Bearer ' . $key])->assertOk();
        $this->assertCount(1, $r->json('products'));
        $p = $r->json('products.0');
        $this->assertSame('Kitchen Gadget', $p['name']);
        $this->assertEquals(350, $p['your_cost']);
        $this->assertEquals(450, $p['suggested_selling_price']);
        $this->assertEquals(500, $p['retail_price']);
        $this->assertSame(['/img/a.jpg'], $p['images']);
        $this->assertSame(20, $p['total_stock']);
        $this->assertSame(1, $r->json('total'));
    }

    public function test_external_products_endpoint_rejects_a_key_once_subscription_lapses(): void
    {
        [$rid, $rh] = $this->approvedReseller('apikey4@example.com', '01711112204');
        $this->makePremium($rid);
        $gen = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], $rh)->assertOk();
        $key = $gen->json('api_key');
        $this->getJson('/api/reseller-products/v1', ['Authorization' => 'Bearer ' . $key])->assertOk();

        // Subscription lapses past the grace days (expired), but the key itself is untouched -- access must still be refused.
        DB::table('reseller_subscriptions')->where('reseller_id', $rid)->update(['current_period_end' => now()->subDays(4)]);
        $this->getJson('/api/reseller-products/v1', ['Authorization' => 'Bearer ' . $key])->assertStatus(403);
    }

    public function test_external_products_endpoint_accepts_the_x_reseller_api_key_header_too(): void
    {
        [$rid, $rh] = $this->approvedReseller('apikey5@example.com', '01711112205');
        $this->makePremium($rid);
        $this->makeResellerProduct();
        $gen = $this->postJson('/api/functions/manage-resellers', ['action' => 'api_key_generate'], $rh)->assertOk();
        $this->getJson('/api/reseller-products/v1', ['X-Reseller-Api-Key' => $gen->json('api_key')])->assertOk()->assertJsonCount(1, 'products');
    }
}
