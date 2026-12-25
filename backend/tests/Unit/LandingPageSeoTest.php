<?php

namespace Tests\Unit;

use App\Services\LandingPageSeo;
use Tests\TestCase;

/**
 * Pure-function unit tests for LandingPageSeo::injectTags() and its two fallback helpers — no
 * database, no HTTP, just string-in/string-out against a small fixture shell.
 */
class LandingPageSeoTest extends TestCase
{
    private function shell(): string
    {
        return <<<'HTML'
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Aziz Bazar – Online Shopping</title>
  <meta name="description" content="Default Aziz Bazar description">
  <!-- OG Tags -->
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta property="og:title" content="Aziz Bazar – Online Shopping">
  <meta name="twitter:title" content="Aziz Bazar – Online Shopping">
  <meta property="og:description" content="Default Aziz Bazar description">
  <meta name="twitter:description" content="Default Aziz Bazar description">
  <meta property="og:image" content="https://azizbazar.com/default-og.png">
  <meta name="twitter:image" content="https://azizbazar.com/default-og.png">
</head>
<body>
  <div id="root"></div>
</body>
</html>
HTML;
    }

    public function test_injects_title_description_and_og_tags_for_a_live_page(): void
    {
        $html = LandingPageSeo::injectTags($this->shell(), [
            'title' => 'Pure Honey Combo Offer',
            'description' => 'Fresh honey straight from the hive, limited stock.',
            'image' => 'https://azizbazar.com/honey.png',
            'canonical' => 'https://azizbazar.com/lp/pure-honey-combo',
            'noindex' => false,
        ]);

        $this->assertStringContainsString('<title>Pure Honey Combo Offer</title>', $html);
        $this->assertStringContainsString('content="Fresh honey straight from the hive, limited stock."', $html);
        $this->assertStringContainsString('og:title" content="Pure Honey Combo Offer"', $html);
        $this->assertStringContainsString('og:image" content="https://azizbazar.com/honey.png"', $html);
        $this->assertStringContainsString('rel="canonical" href="https://azizbazar.com/lp/pure-honey-combo"', $html);
        $this->assertStringNotContainsString('noindex', $html);
        // The default shell content it replaced must be gone, not just appended alongside.
        $this->assertStringNotContainsString('Default Aziz Bazar description', $html);
    }

    public function test_adds_noindex_meta_when_requested(): void
    {
        $html = LandingPageSeo::injectTags($this->shell(), [
            'title' => 'Draft-ish Page', 'description' => 'x', 'image' => '', 'canonical' => 'https://azizbazar.com/lp/x',
            'noindex' => true,
        ]);
        $this->assertStringContainsString('<meta name="robots" content="noindex">', $html);
    }

    public function test_escapes_html_special_characters_in_title_and_description(): void
    {
        $html = LandingPageSeo::injectTags($this->shell(), [
            'title' => 'Buy "2 for 1" <Deal> & Save', 'description' => 'Save 50% & get a free gift <today>',
            'image' => '', 'canonical' => 'https://azizbazar.com/lp/y', 'noindex' => false,
        ]);
        $this->assertStringNotContainsString('<Deal>', $html);
        $this->assertStringNotContainsString('<today>', $html);
        $this->assertStringContainsString('&quot;2 for 1&quot;', $html);
        $this->assertStringContainsString('&amp;', $html);
    }

    public function test_embeds_bootstrap_json_right_after_body_tag(): void
    {
        $html = LandingPageSeo::injectTags($this->shell(), [
            'title' => 'T', 'description' => 'D', 'image' => '', 'canonical' => 'https://azizbazar.com/lp/z', 'noindex' => false,
            'bootstrap' => ['slug' => 'z', 'page' => ['title' => 'T'], 'products' => [], 'global' => []],
        ]);
        $this->assertStringContainsString('window.__LP_BOOTSTRAP__=', $html);
        $this->assertStringContainsString('"slug":"z"', $html);
        // Appears after <body>, before the rest of the body content.
        $bodyPos = strpos($html, '<body>');
        $scriptPos = strpos($html, 'window.__LP_BOOTSTRAP__');
        $this->assertIsInt($bodyPos);
        $this->assertIsInt($scriptPos);
        $this->assertGreaterThan($bodyPos, $scriptPos);
    }

    public function test_bootstrap_json_escapes_literal_closing_script_tag_to_prevent_early_termination(): void
    {
        $html = LandingPageSeo::injectTags($this->shell(), [
            'title' => 'T', 'description' => 'D', 'image' => '', 'canonical' => 'https://azizbazar.com/lp/z', 'noindex' => false,
            'bootstrap' => ['page' => ['title' => '</script><script>alert(1)</script>']],
        ]);
        $this->assertStringNotContainsString('</script><script>alert(1)</script>', $html);
        $this->assertStringContainsString('<\\/script>', $html);
    }

    public function test_omits_bootstrap_script_entirely_when_not_requested(): void
    {
        $html = LandingPageSeo::injectTags($this->shell(), [
            'title' => 'T', 'description' => 'D', 'image' => '', 'canonical' => 'https://azizbazar.com/lp/z', 'noindex' => false,
        ]);
        $this->assertStringNotContainsString('__LP_BOOTSTRAP__', $html);
    }

    public function test_extract_default_description_reads_the_shells_own_meta_tag(): void
    {
        $this->assertSame('Default Aziz Bazar description', LandingPageSeo::extractDefaultDescription($this->shell()));
    }

    public function test_extract_default_description_falls_back_when_shell_has_no_meta_tag(): void
    {
        $this->assertSame('Aziz Bazar', LandingPageSeo::extractDefaultDescription('<html><head></head><body></body></html>'));
    }

    public function test_extract_default_image_reads_the_shells_own_og_image(): void
    {
        $this->assertSame('https://azizbazar.com/default-og.png', LandingPageSeo::extractDefaultImage($this->shell()));
    }

    public function test_extract_default_image_falls_back_to_empty_string_when_absent(): void
    {
        $this->assertSame('', LandingPageSeo::extractDefaultImage('<html><head></head><body></body></html>'));
    }
}
