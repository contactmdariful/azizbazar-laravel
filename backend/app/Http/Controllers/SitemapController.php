<?php

namespace App\Http\Controllers;

use Illuminate\Support\Facades\DB;

/** Port of generate-sitemap (also reachable as /sitemap.xml). */
class SitemapController extends Controller
{
    public function __invoke()
    {
        $site = 'https://azizbazar.com';
        $now = gmdate('Y-m-d');
        $d = fn ($v) => $v ? substr(str_replace(' ', 'T', (string) $v), 0, 10) : $now;
        $e = fn ($s) => htmlspecialchars((string) $s, ENT_XML1);
        $u = fn ($loc, $last, $freq, $pri) => "\n  <url>\n    <loc>" . $e($loc) . "</loc>\n    <lastmod>$last</lastmod>\n    <changefreq>$freq</changefreq>\n    <priority>$pri</priority>\n  </url>";
        $xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . $u("$site/", $now, 'daily', '1.0') . $u("$site/shop", $now, 'daily', '0.9');
        foreach (DB::table('products')->where('is_active', 1)->get(['slug', 'updated_at']) as $p) { $xml .= $u("$site/product/{$p->slug}", $d($p->updated_at), 'weekly', '0.8'); }
        foreach (DB::table('categories')->where('is_active', 1)->get(['slug', 'updated_at']) as $p) { $xml .= $u("$site/shop?category={$p->slug}", $d($p->updated_at), 'weekly', '0.7'); }
        foreach (DB::table('static_pages')->where('is_published', 1)->get(['slug', 'updated_at']) as $p) { $xml .= $u("$site/page/{$p->slug}", $d($p->updated_at), 'monthly', '0.5'); }
        return response($xml . "\n</urlset>", 200, ['Content-Type' => 'application/xml', 'Cache-Control' => 'public, max-age=3600']);
    }
}
