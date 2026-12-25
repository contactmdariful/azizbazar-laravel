<?php

namespace App\Http\Controllers;

use App\Functions\FunctionContext;
use App\Functions\LandingPages;
use App\Services\LandingPageSeo;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;

/**
 * Phase 4 (landing-page spec completion): `GET /lp/{slug}` — a genuine Laravel route (see
 * routes/web.php + deploy/web/htaccess), not the SPA catch-all, so a real HTTP response with
 * server-rendered SEO tags goes out before any JS runs. Facebook/WhatsApp link-preview crawlers
 * never execute JS, so without this, every shared landing-page link previously showed Aziz
 * Bazar's generic storefront title/image (frontend/index.html's static defaults) no matter which
 * product the page was actually for.
 *
 * Reuses LandingPages::publicGet() for the entire "is this page actually live" + A/B-variant +
 * public-field-only product projection — so the live-page definition can never drift between this
 * route and the existing `/api/functions/landing-pages?action=public_get` API call the client also
 * makes. If the page isn't live (draft, trashed, not found, lapsed-reseller-gated), the untouched
 * generic shell is served as-is: no title, no bootstrap script, nothing page-specific — the
 * security property under test in LandingPageSeoTest.
 */
class LandingPageSeoController extends Controller
{
    /** Deploy.yml copies the just-built frontend/dist/index.html here (see "Assemble package" step) — always the exact shell for the bundle currently live on the server. */
    public const SHELL_PATH = 'landing-seo/shell.html';

    public function __invoke(Request $request, string $slug)
    {
        $shell = $this->shellHtml();

        $context = new FunctionContext($request, null, false);
        $result = LandingPages::publicGet(['slug' => $slug, 'ab' => $request->query('ab')], $context);

        $response = null;
        if (($result['status'] ?? 500) === 200) {
            $page = $result['body']['page'];
            $global = $result['body']['global'] ?? [];
            $site = 'https://azizbazar.com';
            $canonical = $site . '/lp/' . $page['slug'];
            $html = LandingPageSeo::injectTags($shell, [
                'title' => $page['seo_title'] ?: $page['title'],
                'description' => $page['seo_description'] ?: LandingPageSeo::extractDefaultDescription($shell),
                'image' => $page['og_image'] ?: ($global['default_share_image'] ?: LandingPageSeo::extractDefaultImage($shell)),
                'canonical' => $canonical,
                'noindex' => (bool) ($page['noindex'] ?? false),
                'bootstrap' => [
                    'slug' => $page['slug'],
                    'page' => $page,
                    'products' => $result['body']['products'] ?? [],
                    'global' => $global,
                ],
            ]);
            $response = response($html, 200);
            foreach (($result['cookies'] ?? []) as $ck) {
                $response->cookie($ck['name'], $ck['value'], $ck['minutes'] ?? 0, '/', null, true, true, false, 'Lax');
            }
        } else {
            // Not live (draft/trashed/not found/gated) — serve the generic shell completely
            // unmodified. No title, no bootstrap, no page content: the client-side SPA shows its own
            // "page not found" state exactly as it already does today.
            $response = response($shell, 200);
        }

        return $response->header('Content-Type', 'text/html; charset=UTF-8')->header('Cache-Control', 'no-store');
    }

    private function shellHtml(): string
    {
        $path = resource_path(self::SHELL_PATH);
        if (File::exists($path)) {
            return File::get($path);
        }
        // Local dev / a deploy that somehow skipped the copy step: a minimal but well-formed shell
        // carrying the same marker comment injectTags() anchors on, so the route still degrades
        // gracefully instead of 500ing.
        return "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"UTF-8\"><title>Aziz Bazar – Online Shopping</title>\n"
            . "<meta name=\"description\" content=\"Aziz Bazar\">\n<!-- OG Tags -->\n</head><body><div id=\"root\"></div></body></html>";
    }
}
