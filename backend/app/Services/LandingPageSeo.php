<?php

namespace App\Services;

/**
 * Phase 4 (landing-page spec completion): turns the SPA's built `index.html` shell into a
 * crawler-visible, page-specific document for `/lp/{slug}` — real server-side `<title>`,
 * description, OG/Twitter tags, canonical URL and (optionally) a `robots` noindex tag, plus an
 * embedded `window.__LP_BOOTSTRAP__` payload so the client can skip its first API round-trip.
 *
 * Pure and stateless by design (a plain string in, string out) so it's testable against a fixture
 * shell string without needing the real built frontend/dist/index.html on disk.
 */
final class LandingPageSeo
{
    /**
     * @param array{title:string,description:string,image:string,canonical:string,noindex:bool,bootstrap?:array} $opts
     */
    public static function injectTags(string $shellHtml, array $opts): string
    {
        $title = self::esc($opts['title'] ?? 'Aziz Bazar – Online Shopping');
        $description = self::esc($opts['description'] ?? '');
        $image = self::esc($opts['image'] ?? '');
        $canonical = self::esc($opts['canonical'] ?? '');
        $robots = ! empty($opts['noindex']) ? "\n  <meta name=\"robots\" content=\"noindex\">" : '';

        $html = $shellHtml;

        // <title> — always exactly one in the built shell.
        $html = preg_replace('#<title>.*?</title>#s', '<title>' . $title . '</title>', $html, 1);

        // The plain <meta name="description"> a few lines above the "<!-- OG Tags -->" block.
        $html = preg_replace(
            '#<meta name="description" content="[^"]*"\s*/?>#',
            '<meta name="description" content="' . $description . '">',
            $html,
            1
        );

        // Everything from the "<!-- OG Tags -->" marker comment to "</head>" is replaced wholesale —
        // simpler and more robust than patching each og:*/twitter:* tag in place one at a time, and
        // the marker comment is a stable, deliberate anchor placed in frontend/index.html for exactly
        // this purpose.
        $ogBlock = '<!-- OG Tags -->' . "\n"
            . '  <meta property="og:type" content="website" />' . "\n"
            . '  <meta name="twitter:card" content="summary_large_image" />' . "\n"
            . '  <meta property="og:title" content="' . $title . '">' . "\n"
            . '  <meta name="twitter:title" content="' . $title . '">' . "\n"
            . '  <meta property="og:description" content="' . $description . '">' . "\n"
            . '  <meta name="twitter:description" content="' . $description . '">' . "\n"
            . '  <meta property="og:image" content="' . $image . '">' . "\n"
            . '  <meta name="twitter:image" content="' . $image . '">' . "\n"
            . '  <meta property="og:url" content="' . $canonical . '">' . "\n"
            . '  <link rel="canonical" href="' . $canonical . '" />' . $robots . "\n"
            . '</head>';
        // Vite appends the app's own <script>, modulepreload and stylesheet tags at the END of
        // <head>, i.e. inside the range being replaced. Dropping them leaves the page stuck on the
        // boot skeleton, so carry them over. (Callbacks, so `$` or `\\` in page text stays literal.)
        $html = preg_replace_callback('#<!-- OG Tags -->(.*?)</head>#s', function (array $m) use ($ogBlock) {
            preg_match_all('#<script\b[^>]*>.*?</script>|<link\b[^>]*\brel="(?:modulepreload|stylesheet|preload|preconnect)"[^>]*>#s', $m[1], $assets);
            return str_replace('</head>', ($assets[0] ? '  '.implode("\n  ", $assets[0])."\n" : '').'</head>', $ogBlock);
        }, $html, 1);

        if (isset($opts['bootstrap'])) {
            // JSON_UNESCAPED_SLASHES/UNICODE keep URLs and Bangla text readable; the explicit
            // "</script>"-breakup guards against a title/description containing that literal
            // substring from prematurely closing the inline <script> tag.
            $json = json_encode($opts['bootstrap'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $json = str_replace('</script>', '<\\/script>', (string) $json);
            $script = '<script>window.__LP_BOOTSTRAP__=' . $json . ';</script>';
            $html = preg_replace_callback('#<body>#', fn () => '<body>' . "\n    " . $script, $html, 1);
        }

        return $html;
    }

    /** The shell's own default `<meta name="description">` — used when a page has no seo_description of its own, so the tag is never left blank. */
    public static function extractDefaultDescription(string $shellHtml): string
    {
        if (preg_match('#<meta name="description" content="([^"]*)"#', $shellHtml, $m)) {
            return html_entity_decode($m[1], ENT_QUOTES, 'UTF-8');
        }
        return 'Aziz Bazar';
    }

    /** The shell's own default `og:image` — used when a page has no og_image and the "default_share_image" global setting is also empty. */
    public static function extractDefaultImage(string $shellHtml): string
    {
        if (preg_match('#<meta property="og:image" content="([^"]*)"#', $shellHtml, $m)) {
            return html_entity_decode($m[1], ENT_QUOTES, 'UTF-8');
        }
        return '';
    }

    private static function esc(string $v): string
    {
        return htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
    }
}
