<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class LandingScheduleAndAssistTest extends TestCase
{
    use RefreshDatabase;

    private ?array $cachedAdmin = null;

    private function admin(): array
    {
        if ($this->cachedAdmin) { return $this->cachedAdmin; }
        $email = 'lps-'.Str::random(8).'@example.com';
        $u = User::create(['email' => $email, 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);

        return $this->cachedAdmin = ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $email, 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    private function lp(array $body, array $headers = [])
    {
        // Each call is its own visitor: forget the previous request's signed-in user.
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();

        return $this->postJson('/api/functions/landing-pages', $body, $headers);
    }

    private function product(): string
    {
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => 'Test Product', 'slug' => 'test-'.Str::random(6), 'price' => 500, 'is_active' => 1]);

        return $id;
    }

    private function page(array $extra = []): array
    {
        $page = $this->lp(['action' => 'create', 'title' => 'Offer', 'mode' => 'builder2', 'tree' => ['v' => 2, 'sections' => []]] + $extra, $this->admin())->assertOk()->json('page');
        $this->lp(['action' => 'set_products', 'id' => $page['id'], 'products' => [['product_id' => $this->product(), 'quantity' => 1]]], $this->admin())->assertOk();

        return $page;
    }

    public function test_a_url_can_be_chosen_and_later_changed_but_not_taken(): void
    {
        $a = $this->page(['slug' => 'Eid Offer!']);
        $this->assertSame('eid-offer', $a['slug']);
        $b = $this->page(['slug' => 'eid-offer']);
        $this->assertSame('eid-offer-1', $b['slug']);

        $this->lp(['action' => 'update', 'id' => $b['id'], 'slug' => 'eid-offer'], $this->admin())->assertStatus(400);
        $this->lp(['action' => 'update', 'id' => $b['id'], 'slug' => 'admin'], $this->admin())->assertStatus(400);
        $this->lp(['action' => 'update', 'id' => $b['id'], 'slug' => '***'], $this->admin())->assertStatus(400);
        $this->lp(['action' => 'update', 'id' => $b['id'], 'slug' => 'Winter Sale'], $this->admin())->assertOk()->assertJsonPath('page.slug', 'winter-sale');
    }

    public function test_a_draft_is_visible_to_staff_only_and_views_are_not_counted(): void
    {
        $p = $this->page();
        $this->lp(['action' => 'public_get', 'slug' => $p['slug']])->assertStatus(404);
        $this->lp(['action' => 'public_get', 'slug' => $p['slug']], $this->admin())->assertOk()->assertJsonPath('page.live', false);
        $this->assertSame(0, (int) DB::table('landing_pages')->where('id', $p['id'])->value('views'));
        $this->lp(['action' => 'checkout', 'slug' => $p['slug'], 'customer_name' => 'A', 'customer_address' => 'B', 'customer_phone' => '01700000000', 'shipping_zone' => 'inside_dhaka'])->assertStatus(404);
    }

    public function test_publish_later_goes_live_by_itself_at_the_chosen_time(): void
    {
        $p = $this->page();
        $this->lp(['action' => 'publish', 'id' => $p['id'], 'publish_at' => now()->subHour()->toIso8601String()], $this->admin())->assertStatus(400);
        $this->lp(['action' => 'publish', 'id' => $p['id'], 'publish_at' => now()->addHours(2)->toIso8601String()], $this->admin())
            ->assertOk()->assertJsonPath('page.status', 'scheduled');
        $this->lp(['action' => 'public_get', 'slug' => $p['slug']])->assertStatus(404);

        $this->travel(3)->hours();
        $this->cachedAdmin = null;
        $this->lp(['action' => 'public_get', 'slug' => $p['slug']])->assertOk()->assertJsonPath('page.live', true);
        $this->lp(['action' => 'get', 'id' => $p['id']], $this->admin())->assertOk()->assertJsonPath('page.status', 'published');

        $this->lp(['action' => 'unpublish', 'id' => $p['id']], $this->admin())->assertOk()->assertJsonPath('page.status', 'draft');
        $this->lp(['action' => 'public_get', 'slug' => $p['slug']])->assertStatus(404);
    }

    private function enableAi(): void
    {
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['api_key' => 'sk-ant-'.str_repeat('c', 40), 'enabled' => true]], $this->admin())->assertOk();
    }

    public function test_page_copy_keeps_only_known_fields_and_allowed_icons(): void
    {
        $this->enableAi();
        Http::fake(['api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => json_encode([
            'headline' => '<b>নতুন অফার</b>', 'benefits' => [['icon' => 'Truck', 'title' => 'ডেলিভারি', 'text' => 'সারা দেশে'], ['icon' => 'Nope', 'title' => 'x', 'text' => 'y']], 'trust' => ['ক্যাশ অন ডেলিভারি'], 'evil' => 'x',
        ])]], 'usage' => ['input_tokens' => 10, 'output_tokens' => 10]])]);

        $r = $this->postJson('/api/functions/landing-ai', ['action' => 'copy', 'part' => 'a', 'brief' => 'offer'], $this->admin())->assertOk();
        $r->assertJsonPath('copy.headline', 'নতুন অফার')->assertJsonPath('copy.benefits.1.icon', 'Sparkles')->assertJsonPath('copy.trust.0', 'ক্যাশ অন ডেলিভারি');
        $this->assertArrayNotHasKey('evil', $r->json('copy'));
    }

    public function test_the_assistant_returns_only_safe_editing_steps(): void
    {
        $this->enableAi();
        Http::fake(['api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => json_encode(['summary' => 'ok', 'ops' => [
            ['op' => 'style', 'id' => 'w1', 'patch' => ['color' => '#ff0000', 'position' => 'fixed']],
            ['op' => 'props', 'id' => 'w1', 'patch' => ['text' => '<script>x</script>']],
            ['op' => 'run', 'id' => 'w1'],
        ]])]], 'usage' => ['input_tokens' => 10, 'output_tokens' => 10]])]);

        $r = $this->postJson('/api/functions/landing-ai', ['action' => 'assist', 'instruction' => 'লাল করো', 'outline' => [['id' => 'w1']]], $this->admin())->assertOk();
        $this->assertSame([['op' => 'style', 'id' => 'w1', 'device' => 'desktop', 'patch' => ['color' => '#ff0000']]], $r->json('ops'));
    }

    public function test_copy_and_assist_need_the_ai_to_be_switched_on(): void
    {
        foreach (['copy', 'assist'] as $action) {
            $this->postJson('/api/functions/landing-ai', ['action' => $action], $this->admin())->assertStatus(429);
        }
    }
}
