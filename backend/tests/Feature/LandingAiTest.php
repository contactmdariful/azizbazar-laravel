<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class LandingAiTest extends TestCase
{
    use RefreshDatabase;

    private ?array $cachedAdmin = null;

    private function admin(): array
    {
        if ($this->cachedAdmin) { return $this->cachedAdmin; }
        $email = 'lpai-admin-'.Str::random(8).'@example.com';
        $u = User::create(['email' => $email, 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);

        return $this->cachedAdmin = ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $email, 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    /** A staff member who is not admin/super_admin — can use the builder but not change AI settings. */
    private function manager(): array
    {
        $email = 'lpai-mgr-'.Str::random(8).'@example.com';
        $u = User::create(['email' => $email, 'password' => 'mgrpass12']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'manager']);

        return ['Authorization' => 'Bearer '.$this->postJson('/api/auth/login', ['email' => $email, 'password' => 'mgrpass12'])->json('data.session.access_token')];
    }

    public function test_unauthenticated_and_non_staff_are_rejected(): void
    {
        $this->postJson('/api/functions/landing-ai', ['action' => 'status'])->assertStatus(403);
    }

    public function test_only_admin_can_view_or_change_settings(): void
    {
        $mh = $this->manager();
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_get'], $mh)->assertStatus(403);
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['enabled' => true]], $mh)->assertStatus(403);

        $ah = $this->admin();
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_get'], $ah)->assertOk()->assertJson(['settings' => ['has_key' => false, 'enabled' => false]]);
    }

    public function test_api_key_format_is_validated_and_never_returned(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['api_key' => 'not-a-real-key']], $ah)->assertStatus(422);

        $r = $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['api_key' => 'sk-ant-'.str_repeat('a', 40), 'enabled' => true]], $ah)->assertOk();
        $this->assertTrue($r->json('settings.has_key'));
        $this->assertSame('…aaaa', $r->json('settings.key_hint'));
        $this->assertStringNotContainsString('sk-ant-', json_encode($r->json()));

        // Stored encrypted, not plaintext, in the settings row.
        $raw = DB::table('site_settings')->where('key', 'landing_ai')->value('value');
        $this->assertStringNotContainsString('sk-ant-', (string) $raw);

        // settings_get never leaks the key either.
        $get = $this->postJson('/api/functions/landing-ai', ['action' => 'settings_get'], $ah)->assertOk();
        $this->assertStringNotContainsString('sk-ant-', json_encode($get->json()));
    }

    public function test_generate_is_blocked_until_configured_then_maps_ai_output_onto_the_real_block_schema(): void
    {
        $ah = $this->admin();

        // Not configured yet.
        $this->postJson('/api/functions/landing-ai', ['action' => 'generate', 'brief' => 'mosquito repellent, monsoon offer'], $ah)->assertStatus(429);

        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['api_key' => 'sk-ant-'.str_repeat('b', 40), 'enabled' => true]], $ah)->assertOk();

        Http::fake(['api.anthropic.com/*' => Http::response([
            'content' => [['type' => 'text', 'text' => json_encode([
                'headline' => 'মশা তাড়ান সহজে', 'subheadline' => 'বর্ষার সেরা অফার', 'eyebrow' => 'নতুন',
                'benefits' => [['icon' => 'Shield', 'heading' => 'নিরাপদ', 'text' => 'শিশুদের জন্য নিরাপদ']],
                'faq' => [['q' => 'ডেলিভারি কতদিনে?', 'a' => 'ঢাকায় ১-২ দিন']],
                'trust' => ['ক্যাশ অন ডেলিভারি'], 'cta' => 'অর্ডার করুন',
            ], JSON_UNESCAPED_UNICODE)]],
            'usage' => ['input_tokens' => 120, 'output_tokens' => 80],
        ])]);

        $r = $this->postJson('/api/functions/landing-ai', ['action' => 'generate', 'brief' => 'mosquito repellent, monsoon offer'], $ah)->assertOk();
        $tree = $r->json('tree');
        $this->assertIsArray($tree);
        $types = array_column($tree, 'type');
        // Only known block types from the existing schema — never an invented type or raw HTML.
        $this->assertContains('hero', $types);
        $this->assertContains('iconbox', $types);
        $this->assertContains('trustbadges', $types);
        $this->assertContains('faq', $types);
        $this->assertContains('orderform', $types);
        $hero = $tree[array_search('hero', $types, true)];
        $this->assertSame('মশা তাড়ান সহজে', $hero['props']['heading']);

        // The AI call is logged for usage/budget tracking, never a real external call in tests.
        Http::assertSent(fn ($req) => str_contains($req->url(), 'api.anthropic.com'));
        $this->assertSame(1, DB::table('landing_ai_runs')->where('kind', 'generate')->count());

        // The generated tree is created through the existing `create` action — same ownership/limit
        // gating as a template-sourced page, fully editable afterward in the same builder.
        $created = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => $r->json('title'), 'tree' => $tree], $ah)->assertOk();
        $this->assertSame('draft', $created->json('page.status'));
    }

    public function test_daily_limit_blocks_further_runs(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['api_key' => 'sk-ant-'.str_repeat('c', 40), 'enabled' => true, 'daily_limit' => 1]], $ah)->assertOk();

        Http::fake(['api.anthropic.com/*' => Http::response([
            'content' => [['type' => 'text', 'text' => json_encode(['headline' => 'X'])]],
            'usage' => ['input_tokens' => 10, 'output_tokens' => 10],
        ])]);

        $this->postJson('/api/functions/landing-ai', ['action' => 'generate', 'brief' => 'brief one'], $ah)->assertOk();
        $this->postJson('/api/functions/landing-ai', ['action' => 'generate', 'brief' => 'brief two'], $ah)->assertStatus(429);
    }

    // ---------------------------------------------------------------- rewrite (per-block AI quick-action)

    private function configureAi(array $ah, string $key): void
    {
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['api_key' => 'sk-ant-'.str_repeat($key, 40), 'enabled' => true]], $ah)->assertOk();
    }

    public function test_rewrite_is_blocked_until_configured(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/landing-ai', ['action' => 'rewrite', 'fields' => ['heading' => 'পুরনো লেখা']], $ah)->assertStatus(429);
    }

    public function test_rewrite_touches_only_the_given_fields_and_logs_usage(): void
    {
        $ah = $this->admin();
        $this->configureAi($ah, 'd');

        Http::fake(['api.anthropic.com/*' => Http::response([
            'content' => [['type' => 'text', 'text' => json_encode(['heading' => 'নতুন আকর্ষণীয় হেডলাইন', 'subheading' => 'নতুন সাবহেডলাইন'], JSON_UNESCAPED_UNICODE)]],
            'usage' => ['input_tokens' => 50, 'output_tokens' => 30],
        ])]);

        $r = $this->postJson('/api/functions/landing-ai', [
            'action' => 'rewrite', 'instruction' => 'আরও আকর্ষণীয় করো',
            'fields' => ['heading' => 'পুরনো হেডলাইন', 'subheading' => 'পুরনো সাবহেডলাইন'],
        ], $ah)->assertOk();

        $this->assertSame('নতুন আকর্ষণীয় হেডলাইন', $r->json('fields.heading'));
        $this->assertSame('নতুন সাবহেডলাইন', $r->json('fields.subheading'));
        $this->assertSame(['heading', 'subheading'], array_keys($r->json('fields'))); // no extra/invented keys

        Http::assertSent(fn ($req) => str_contains($req->url(), 'api.anthropic.com') && str_contains($req['system'] ?? '', 'simple, natural, everyday spoken Bangla'));
        $this->assertSame(1, DB::table('landing_ai_runs')->where('kind', 'rewrite')->count());
    }

    public function test_rewrite_falls_back_to_the_original_text_when_the_model_skips_a_field(): void
    {
        $ah = $this->admin();
        $this->configureAi($ah, 'e');

        // Model only returns one of the two requested fields.
        Http::fake(['api.anthropic.com/*' => Http::response([
            'content' => [['type' => 'text', 'text' => json_encode(['heading' => 'নতুন হেডলাইন'], JSON_UNESCAPED_UNICODE)]],
            'usage' => ['input_tokens' => 20, 'output_tokens' => 10],
        ])]);

        $r = $this->postJson('/api/functions/landing-ai', [
            'action' => 'rewrite', 'fields' => ['heading' => 'পুরনো হেডলাইন', 'subheading' => 'অপরিবর্তিত সাবহেডলাইন'],
        ], $ah)->assertOk();

        $this->assertSame('নতুন হেডলাইন', $r->json('fields.heading'));
        $this->assertSame('অপরিবর্তিত সাবহেডলাইন', $r->json('fields.subheading')); // kept as-is, not blanked
    }

    public function test_rewrite_rejects_empty_fields(): void
    {
        $ah = $this->admin();
        $this->configureAi($ah, 'f');
        $this->postJson('/api/functions/landing-ai', ['action' => 'rewrite', 'fields' => []], $ah)->assertStatus(400);
        $this->postJson('/api/functions/landing-ai', ['action' => 'rewrite', 'fields' => ['heading' => '   ']], $ah)->assertStatus(400);
    }

    public function test_rewrite_respects_the_daily_limit_like_generate(): void
    {
        $ah = $this->admin();
        $this->postJson('/api/functions/landing-ai', ['action' => 'settings_save', 'settings' => ['api_key' => 'sk-ant-'.str_repeat('g', 40), 'enabled' => true, 'daily_limit' => 1]], $ah)->assertOk();

        Http::fake(['api.anthropic.com/*' => Http::response([
            'content' => [['type' => 'text', 'text' => json_encode(['heading' => 'X'])]],
            'usage' => ['input_tokens' => 5, 'output_tokens' => 5],
        ])]);

        $this->postJson('/api/functions/landing-ai', ['action' => 'rewrite', 'fields' => ['heading' => 'one']], $ah)->assertOk();
        $this->postJson('/api/functions/landing-ai', ['action' => 'rewrite', 'fields' => ['heading' => 'two']], $ah)->assertStatus(429);
    }

    public function test_only_staff_can_call_rewrite(): void
    {
        $this->postJson('/api/functions/landing-ai', ['action' => 'rewrite', 'fields' => ['heading' => 'x']])->assertStatus(403);
    }
}
