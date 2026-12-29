<?php

namespace App\Support;

/**
 * Makes a product description safe to show on any shop: removes this store's name, phone numbers,
 * addresses, links, social handles and ordering/delivery lines, strips emoji icons, and rewrites the
 * markup as plain headings, paragraphs, lists, tables and images. Running it twice changes nothing.
 */
final class DescriptionCleaner
{
    private const BRAND = '(?:aziz[\s\-]*bazaa?r(?:[\s\-]*bd)?|আজিজ\s*বাজার(?:\s*বিডি)?)';
    /** A line holding any of these is contact or shop information, not product information. */
    private const CONTACT = '~(?:(?:\+?88)?0\s*1[\s\-]*[3-9](?:[\s\-]*\d){8}|(?:\+?৮৮)?০১[\s\-]*[৩-৯](?:[\s\-]*[০-৯]){8}|whats\s*app|হোয়া?য়?টস\s*অ্যাপ|হোয়াটসঅ্যাপ|telegram|টেলিগ্রাম|wa\.me|https?://|www\.|[a-z0-9\-]+\.\s?com\b|@[a-z][a-z0-9_.]{3,}|হটলাইন|reselling|reseller|dropshipping|রিসেলিং|রিসেলার|ড্রপশিপিং|পাইকারি|(?:facebook|youtube|tiktok|instagram|ফেসবুক)\s*(?:page|পেজ|:\s*aziz)|follow\s+করে|ফলো\s+কর|দোকানের\s+ঠিকানা|সম্পূর্ণ\s+ঠিকানা|আমাদের\s+শোরুম)~iu';
    /** A sentence holding any of these is about ordering, delivery or payment with this shop. */
    private const ORDERING = '~(?:অর্ডার\s*(?:করুন|করতে|করার|নিশ্চিত|দিতে|দিন)|অর্ডারের\s*আগে|যোগাযোগ\s*(?:করুন|করতে)|ইনবক্স|inbox|হোম\s*ডেলিভারি|ডেলিভারি\s*চার্জ|ক্যাশ\s*অন\s*ডেলিভারি|cash\s*on\s*delivery|রিটার্ন\s*কর|আগে\s*(?:প্রোডাক্ট|পণ্য)?\s*হাতে|হাতে\s*পেয়ে.{0,40}(?:পেমেন্ট|মূল্য|টাকা)|(?:এক\s*)?টাকাও\s*আগে|অগ্রিম|ধামাকা\s*অফার|welcome\s+to|টাকা\s*ও\s*আগে|স্টক\s*সীমিত|৳\s*[\d০-৯]|^(?:মূল্য|দাম|অফার\s*(?:প্রাইস|মূল্য)|(?:offer\s*|regular\s*)?price)\s*[:：=\-–]|মাত্র\s*[\d০-৯,]+\s*টাকা|[\d০-৯]+\s*%\s*(?:ডিসকাউন্ট|ছাড়|off\b|discount)|delivery\s*(?:duration|charge|time)|^in\s*stock$|^code\s*:?$|^\d{5,}$)~iu';
    /** With the store name, these make the whole sentence store promotion. */
    private const PROMO = '~(?:অর্ডার|থেকে|welcome|বিশ্বস্ত|কেনাকাটা|marketplace|সাপোর্ট|সম্পর্কে|সরবরাহ|ডেলিভারি|হাতের\s*নাগালে)~iu';
    /** Emoji and tick/arrow icons (keeps © ® ™ and normal punctuation). Joiners are removed only inside an emoji, never in Bangla letters. */
    private const ICON = '(?:(?![©®™])\p{Extended_Pictographic}|[\x{2713}\x{2714}\x{2717}\x{2718}\x{25A0}-\x{25FF}\x{2794}\x{27A4}\x{2023}\x{2043}])(?:[\x{FE0F}\x{20E3}\x{1F3FB}-\x{1F3FF}]|\x{200D}(?:(?![©®™])\p{Extended_Pictographic}))*';

    /** Bangla য় ড় ঢ় can be stored two ways; the patterns above use the two-part form. */
    private const NUKTA = ["\u{09DF}" => "\u{09AF}\u{09BC}", "\u{09DC}" => "\u{09A1}\u{09BC}", "\u{09DD}" => "\u{09A2}\u{09BC}"];

    private const DROP = ['script', 'style', 'button', 'input', 'select', 'textarea', 'label', 'svg', 'noscript', 'iframe', 'video', 'audio', 'object'];
    private const BLOCK = ['form', 'p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'blockquote', 'figure', 'figcaption', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'pre', 'table', 'body'];

    public static function clean(?string $html): string
    {
        $html = trim(strtr((string) $html, self::NUKTA));
        if ($html === '') { return ''; }
        if (! preg_match('~<[a-z!/]~i', $html)) { $html = nl2br(htmlspecialchars($html, ENT_NOQUOTES, 'UTF-8'), false); }

        $doc = new \DOMDocument();
        $prev = libxml_use_internal_errors(true);
        $doc->loadHTML('<?xml encoding="UTF-8"><html><body>' . $html . '</body></html>', LIBXML_NONET | LIBXML_COMPACT);
        libxml_clear_errors();
        libxml_use_internal_errors($prev);
        $body = $doc->getElementsByTagName('body')->item(0);
        if (! $body) { return ''; }

        $blocks = [];
        $line = [];
        self::walk($body, $blocks, $line, [], 'p');
        self::flush($blocks, $line, 'p');

        return self::render($blocks);
    }

    /** Store name or number inside a product title. */
    public static function cleanName(string $name): string
    {
        $name = strtr($name, self::NUKTA);
        $n = preg_replace('~\s*[|\-–—:,]?\s*\(?' . self::BRAND . '\)?\s*~iu', ' ', $name);
        $n = self::trimEnds((string) preg_replace('~\s+~u', ' ', (string) $n));

        return $n !== '' ? $n : $name;
    }

    /** $line is a list of [text, bold] runs (or ['img', src, alt]). */
    private static function walk(\DOMNode $node, array &$blocks, array &$line, array $state, string $kind): void
    {
        foreach ($node->childNodes as $child) {
            if ($child instanceof \DOMText) {
                // Icons written one after another on one line separate the points, so each starts a new line.
                $parts = preg_split('~(\n|(?=' . self::ICON . '))~u', $child->nodeValue, -1) ?: [$child->nodeValue];
                foreach ($parts as $i => $part) {
                    if ($i > 0) { self::flush($blocks, $line, $kind); }
                    $bullet = (bool) preg_match('~^\s*(?:' . self::ICON . ')~u', $part);
                    $line[] = [preg_replace('~' . self::ICON . '~u', '', $part), ! empty($state['bold']), $bullet];
                }
                continue;
            }
            if (! $child instanceof \DOMElement) { continue; }
            $tag = strtolower($child->tagName);
            if (in_array($tag, self::DROP, true)) { continue; }
            if ($tag === 'br') { self::flush($blocks, $line, $kind); continue; }
            if ($tag === 'img') {
                $src = trim($child->getAttribute('src'));
                // Emoji copied from Facebook arrive as tiny pictures: they are icons too.
                if (preg_match('~^(?:https?:)?//|^/~i', $src) && ! str_contains($src, '/emoji.php/') && ! preg_match('~^\s*(?:' . self::ICON . ')~u', $child->getAttribute('alt'))) {
                    self::flush($blocks, $line, $kind);
                    $alt = self::cleanName(trim($child->getAttribute('alt')));
                    $blocks[] = ['img', $src, preg_match('~' . self::BRAND . '~iu', $alt) || preg_match(self::CONTACT, $alt) ? '' : $alt];
                }
                continue;
            }
            if ($tag === 'table') {
                self::flush($blocks, $line, $kind);
                self::table($child, $blocks);
                continue;
            }
            if (in_array($tag, self::BLOCK, true)) {
                self::flush($blocks, $line, $kind);
                $next = match (true) { $tag === 'li' => 'li', (bool) preg_match('~^h[1-6]$~', $tag) => 'h', $tag === 'ul' || $tag === 'ol' => $kind, default => $kind === 'li' ? 'li' : 'p' };
                $sub = $state;
                if ($tag === 'ol') { $sub['ol'] = true; }
                self::walk($child, $blocks, $line, $sub, $next);
                self::flush($blocks, $line, $next);
                continue;
            }
            $sub = $state;
            if ($tag === 'strong' || $tag === 'b') { $sub['bold'] = true; }
            self::walk($child, $blocks, $line, $sub, $kind);
        }
    }

    /** Trims punctuation from both ends (PHP's trim() works on bytes and would break Bangla). */
    private static function trimEnds(string $s): string
    {
        return (string) preg_replace('~^[\s.।!?:：|,\-–—]+|[\s.।!?:：|,\-–—]+$~u', '', $s);
    }

    private static function squash(string $s): string
    {
        return trim((string) preg_replace('~[\s\x{00A0}\x{200B}\x{FEFF}]+~u', ' ', $s));
    }

    private static function flush(array &$blocks, array &$line, string $kind): void
    {
        if (! $line) { return; }
        $runs = $line;
        $line = [];
        $text = self::squash(implode('', array_column($runs, 0)));
        $bullet = false;
        foreach ($runs as $r) {
            if (self::squash($r[0]) !== '' || $r[2]) { $bullet = $r[2]; break; }
        }
        if (preg_match('~^(?:[•●▪◦*»>]|[-–—]\s)\s*~u', $text, $m)) { $text = substr($text, strlen($m[0])); $bullet = true; }
        if (! preg_match('~[\p{L}\p{N}]~u', $text)) { return; }

        $scrubbed = self::scrub($text);
        if ($scrubbed === '') { $blocks[] = ['gone']; return; }

        $type = $kind;
        if ($type === 'p' && $bullet) { $type = 'b'; }
        if (mb_strlen($scrubbed) <= 70 && preg_match('~[:：]\s*[-–—]?$~u', $scrubbed)) { $type = 'h'; }
        if ($type === 'h') { $scrubbed = self::trimEnds($scrubbed); }

        if ($scrubbed !== self::trimEnds($text) && $scrubbed !== $text) {
            $html = self::e($scrubbed);
        } elseif ($type === 'h') {
            $html = self::e($scrubbed);
        } else {
            $html = self::inline($runs, $scrubbed);
        }
        $blocks[] = [$type, $html];
    }

    /** Keeps bold words when the text of the line did not change. */
    private static function inline(array $runs, string $text): string
    {
        $merged = [];
        foreach ($runs as [$t, $bold]) {
            $i = count($merged) - 1;
            if ($i >= 0 && $merged[$i][1] === $bold) { $merged[$i][0] .= $t; } else { $merged[] = [$t, $bold]; }
        }
        $out = '';
        foreach ($merged as [$t, $bold]) {
            $t = (string) preg_replace('~[\s\x{00A0}\x{200B}\x{FEFF}]+~u', ' ', $t);
            if ($t === '') { continue; }
            if ($bold && trim($t) !== '') {
                $out .= (str_starts_with($t, ' ') ? ' ' : '') . '<strong>' . self::e(trim($t)) . '</strong>' . (str_ends_with($t, ' ') ? ' ' : '');
            } else {
                $out .= self::e($t);
            }
        }
        $out = self::squash($out);

        return self::squash(html_entity_decode(strip_tags($out), ENT_QUOTES | ENT_HTML5, 'UTF-8')) === $text ? $out : self::e($text);
    }

    /** Returns the product part of a line: '' when nothing is left. */
    private static function scrub(string $text): string
    {
        if (preg_match('~^#\S~u', $text)) { return ''; }
        $brand = '~' . self::BRAND . '~iu';
        if (! preg_match($brand, $text) && ! preg_match(self::CONTACT, $text) && ! preg_match(self::ORDERING, $text)) { return $text; }

        $sentences = preg_split('~(?<=[।!?])\s+|(?<=\.)\s+(?=[A-Z\x{0980}-\x{09FF}])~u', $text) ?: [$text];
        $keep = [];
        foreach ($sentences as $s) {
            if (preg_match(self::CONTACT, $s) || preg_match(self::ORDERING, $s)) { continue; }
            if (preg_match($brand, $s)) {
                if (preg_match(self::PROMO, (string) preg_replace($brand, '', $s))) { continue; }
                $s = preg_replace('~' . self::BRAND . '(?:\s*[-–]?\s*এর)?\s*(?:নিয়ে\s*এসেছে\s*)?~iu', '', $s);
                $s = self::squash((string) $s);
                $words = preg_split('~\s+~u', self::trimEnds($s)) ?: [];
                if (count(array_filter($words)) < 3) { continue; }
            }
            $keep[] = $s;
        }

        return self::squash(implode(' ', $keep));
    }

    private static function table(\DOMElement $table, array &$blocks): void
    {
        $rows = [];
        foreach ($table->getElementsByTagName('tr') as $tr) {
            $cells = [];
            foreach ($tr->childNodes as $cell) {
                if ($cell instanceof \DOMElement && in_array(strtolower($cell->tagName), ['td', 'th'], true)) {
                    $span = '';
                    foreach (['colspan', 'rowspan'] as $a) {
                        if ((int) $cell->getAttribute($a) > 1) { $span .= " $a=\"" . (int) $cell->getAttribute($a) . '"'; }
                    }
                    $cells[] = [strtolower($cell->tagName), self::squash((string) preg_replace('~' . self::ICON . '~u', '', $cell->textContent)), $span];
                }
            }
            $all = implode(' ', array_column($cells, 1));
            if (trim($all) === '' || preg_match(self::CONTACT, $all) || preg_match(self::ORDERING, $all) || preg_match('~' . self::BRAND . '~iu', $all)) { continue; }
            $rows[] = '<tr>' . implode('', array_map(fn ($c) => "<{$c[0]}{$c[2]}>" . self::e($c[1]) . "</{$c[0]}>", $cells)) . '</tr>';
        }
        if ($rows) { $blocks[] = ['table', '<table><tbody>' . implode('', $rows) . '</tbody></table>']; }
    }

    private static function e(string $s): string
    {
        return htmlspecialchars($s, ENT_NOQUOTES, 'UTF-8');
    }

    private static function render(array $blocks): string
    {
        // A heading whose whole section was removed goes with it.
        $kept = [];
        $n = count($blocks);
        for ($i = 0; $i < $n; $i++) {
            if ($blocks[$i][0] === 'h') {
                $j = $i + 1;
                $lost = false;
                while ($j < $n && $blocks[$j][0] === 'gone') { $lost = true; $j++; }
                if ($j >= $n || ($lost && $blocks[$j][0] === 'h')) { continue; }
            }
            if ($blocks[$i][0] !== 'gone') { $kept[] = $blocks[$i]; }
        }

        $out = [];
        $list = [];
        $close = function () use (&$out, &$list) {
            if (! $list) { return; }
            $lone = count($list) === 1 && $list[0][0] === 'b';
            $out[] = $lone ? '<p>' . $list[0][1] . '</p>' : '<ul>' . implode('', array_map(fn ($b) => '<li>' . $b[1] . '</li>', $list)) . '</ul>';
            $list = [];
        };
        $last = null;
        foreach ($kept as $b) {
            $key = $b[0] . '|' . ($b[1] ?? '');
            if ($key === $last) { continue; }
            $last = $key;
            if ($b[0] === 'li' || $b[0] === 'b') { $list[] = $b; continue; }
            $close();
            $out[] = match ($b[0]) {
                'h' => '<h3>' . $b[1] . '</h3>',
                'img' => '<p><img src="' . htmlspecialchars($b[1], ENT_QUOTES, 'UTF-8') . '" alt="' . htmlspecialchars($b[2], ENT_QUOTES, 'UTF-8') . '" loading="lazy"></p>',
                'table' => $b[1],
                default => '<p>' . $b[1] . '</p>',
            };
        }
        $close();

        return implode("\n", $out);
    }
}
