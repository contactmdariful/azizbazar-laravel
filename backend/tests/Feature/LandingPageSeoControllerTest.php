<?php

namespace Tests\Feature;

use App\Http\Controllers\LandingPageSeoController;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Feature tests for GET /lp/{slug} (LandingPageSeoController) — the real server-rendered page a
 * Facebook/WhatsApp crawler (or anyone curling the link) receives, as opposed to the
 * `/api/functions/landing-pages?action=public_get` JSON endpoint the SPA itself calls after load.
 *
 * Route resolution: in the test environment requests go straight through Laravel (no htaccess
 * rewrite layer to emulate), so `GET /lp/{slug}` exercises routes/web.php's route directly — the
 * same controller the production rewrite rule points at.
 */
class LandingPageSeoControllerTest extends TestCase
{
    use RefreshDatabase;

    private ?array $cachedAdmin = null;

    private function admin(): array
    {
        if ($this->cachedAdmin) { return $this->cachedAdmin; }
        $email = 'lpseo-' . Str::random(8) . '@example.com';
        $u = User::create(['email' => $email, 'password' => 'adminpass']);
        DB::table('user_roles')->insert(['id' => Str::uuid(), 'user_id' => $u->id, 'role' => 'super_admin']);
        return $this->cachedAdmin = ['Authorization' => 'Bearer ' . $this->postJson('/api/auth/login', ['email' => $email, 'password' => 'adminpass'])->json('data.session.access_token')];
    }

    private function product(string $name, float $price): string
    {
        $id = (string) Str::uuid();
        DB::table('products')->insert(['id' => $id, 'name_en' => $name, 'slug' => Str::slug($name) . '-' . substr($id, 0, 6), 'price' => $price, 'is_active' => 1]);
        return $id;
    }

    /** Creates, attaches a product to, sets SEO fields on, and publishes a page; returns its slug. */
    private function publishedSeoPage(array $ah, string $title, array $seo = []): string
    {
        $pid = $this->product($title . ' product', 300);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => $title], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $pid, 'quantity' => 1]]], $ah)->assertOk();
        if ($seo) {
            $this->postJson('/api/functions/landing-pages', ['action' => 'update', 'id' => $id] + $seo, $ah)->assertOk();
        }
        $this->postJson('/api/functions/landing-pages', ['action' => 'publish', 'id' => $id], $ah)->assertOk();
        return DB::table('landing_pages')->where('id', $id)->value('slug');
    }

    /** Ensures the real shell file is absent during tests, forcing the controller's inline-fallback shell path (keeps these tests independent of frontend/dist ever being built). */
    private function ensureNoShellFile(): void
    {
        $path = resource_path(LandingPageSeoController::SHELL_PATH);
        if (File::exists($path)) {
            File::delete($path);
        }
    }

    public function test_a_published_pages_route_returns_html_with_its_own_title_canonical_og_tags_and_bootstrap(): void
    {
        $this->ensureNoShellFile();
        $ah = $this->admin();
        $slug = $this->publishedSeoPage($ah, 'Pure Honey Combo', [
            'seo_title' => 'Pure Honey Combo — 20% Off Today',
            'seo_description' => 'Raw forest honey, limited batch, home delivery across Bangladesh.',
            'og_image' => 'https://azizbazar.com/img/honey-combo.png',
        ]);

        $resp = $this->get('/lp/' . $slug);
        $resp->assertOk();
        $resp->assertHeader('Content-Type', 'text/html; charset=UTF-8');
        $html = $resp->getContent();

        $this->assertStringContainsString('<title>Pure Honey Combo — 20% Off Today</title>', $html);
        $this->assertStringContainsString('Raw forest honey, limited batch, home delivery across Bangladesh.', $html);
        $this->assertStringContainsString('og:image" content="https://azizbazar.com/img/honey-combo.png"', $html);
        $this->assertStringContainsString('rel="canonical" href="https://azizbazar.com/lp/' . $slug . '"', $html);
        $this->assertStringContainsString('window.__LP_BOOTSTRAP__=', $html);
        $this->assertStringContainsString('"slug":"' . $slug . '"', $html);
        // The bootstrap JSON always embeds a "noindex":false field, so check for the actual robots
        // meta tag rather than the bare substring "noindex".
        $this->assertStringNotContainsString('<meta name="robots"', $html);
    }

    public function test_falls_back_to_the_pages_own_title_when_no_seo_title_was_set(): void
    {
        $this->ensureNoShellFile();
        $ah = $this->admin();
        $slug = $this->publishedSeoPage($ah, 'Plain Kitchen Gadget');

        $html = $this->get('/lp/' . $slug)->assertOk()->getContent();
        $this->assertStringContainsString('<title>Plain Kitchen Gadget</title>', $html);
    }

    public function test_a_nonexistent_slug_returns_the_unmodified_generic_shell_with_no_leaked_data(): void
    {
        $this->ensureNoShellFile();
        // Lowercase random suffix: real slugs are always lowercase (Str::slug convention), and the
        // route's `[a-z0-9-]+` constraint (matching the production htaccess rewrite pattern) only
        // matches lowercase — an uppercase slug would never reach this controller in production either.
        $html = $this->get('/lp/this-slug-does-not-exist-' . Str::lower(Str::random(8)))->assertOk()->getContent();

        $this->assertStringContainsString('<title>Aziz Bazar – Online Shopping</title>', $html);
        $this->assertStringNotContainsString('__LP_BOOTSTRAP__', $html);
    }

    public function test_a_draft_pages_slug_returns_the_unmodified_generic_shell_not_the_drafts_content(): void
    {
        $this->ensureNoShellFile();
        $ah = $this->admin();
        $pid = $this->product('Secret Draft Product', 999);
        $create = $this->postJson('/api/functions/landing-pages', ['action' => 'create', 'title' => 'Top Secret Unreleased Deal'], $ah)->assertOk();
        $id = $create->json('page.id');
        $this->postJson('/api/functions/landing-pages', ['action' => 'set_products', 'id' => $id, 'products' => [['product_id' => $pid, 'quantity' => 1]]], $ah)->assertOk();
        $slug = DB::table('landing_pages')->where('id', $id)->value('slug');
        // Deliberately never published.

        $html = $this->get('/lp/' . $slug)->assertOk()->getContent();
        $this->assertStringNotContainsString('Top Secret Unreleased Deal', $html);
        $this->assertStringNotContainsString('__LP_BOOTSTRAP__', $html);
        $this->assertStringContainsString('<title>Aziz Bazar – Online Shopping</title>', $html);
    }

    public function test_visiting_the_ssr_route_counts_a_view_the_same_as_the_api_endpoint(): void
    {
        $this->ensureNoShellFile();
        $ah = $this->admin();
        $slug = $this->publishedSeoPage($ah, 'View Counted Page');
        $id = DB::table('landing_pages')->where('slug', $slug)->value('id');
        $before = (int) DB::table('landing_pages')->where('id', $id)->value('views');

        $this->get('/lp/' . $slug)->assertOk();

        $after = (int) DB::table('landing_pages')->where('id', $id)->value('views');
        $this->assertSame($before + 1, $after);
    }

    /** The built shell has the app's script and stylesheet tags right before </head>; they must survive tag injection. */
    public function test_injecting_tags_keeps_the_apps_script_and_stylesheet(): void
    {
        $shell = '<html><head><title>x</title><!-- OG Tags -->'
            . '<meta property="og:title" content="old">'
            . '<script type="module" crossorigin src="/assets/index-abc.js"></script>'
            . '<link rel="modulepreload" crossorigin href="/assets/router-abc.js">'
            . '<link rel="stylesheet" crossorigin href="/assets/index-abc.css">'
            . '</head><body><div id="root"></div></body></html>';

        $html = \App\Services\LandingPageSeo::injectTags($shell, [
            'title' => 'New', 'description' => 'd', 'image' => '', 'canonical' => 'https://azizbazar.com/lp/a',
            'noindex' => false, 'bootstrap' => ['text' => 'save $1 \\ today'],
        ]);

        $this->assertStringContainsString('src="/assets/index-abc.js"></script>', $html);
        $this->assertStringContainsString('href="/assets/router-abc.js"', $html);
        $this->assertStringContainsString('href="/assets/index-abc.css"', $html);
        $this->assertStringNotContainsString('content="old"', $html);
        $this->assertStringContainsString('save $1 \\\\ today', $html);
    }
}
