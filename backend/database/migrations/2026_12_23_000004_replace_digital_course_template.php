<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

// Phase 7.3c: Aziz Bazar sells physical retail products only -- no courses or other digital
// products, and never will. The 'digital-course' archetype seeded in
// 2026_12_23_000002_create_landing_page_templates.php (and the "no real shipping flow for a
// course" gap flagged alongside it) is therefore not a gap to fix -- the template itself is
// out of scope for this business and is removed. Replaced with 'casual-footwear', a genuine
// physical-product retail category not covered by any of the other 24 templates, built with
// the exact same schema/helper pattern (not editing the already-deployed 000002 migration, so
// this is a forward-fixing migration rather than a rewrite of history).
return new class extends Migration
{
    public function up(): void
    {
        DB::table('landing_page_templates')->where('slug', 'digital-course')->delete();

        $now = now();
        $t = self::footwearTemplate();
        $maxSort = (int) (DB::table('landing_page_templates')->max('sort_order') ?? 0);
        DB::table('landing_page_templates')->insert([
            'id' => (string) Str::uuid(),
            'slug' => $t['slug'],
            'name' => $t['name'],
            'category' => $t['category'],
            'swatch_color' => $t['swatch'],
            'tree' => json_encode($t['tree']),
            'is_active' => true,
            'sort_order' => $maxSort + 1,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        DB::table('landing_page_templates')->where('slug', 'casual-footwear')->delete();
        // Intentionally not re-seeding 'digital-course' on rollback -- it is permanently out of
        // scope for this business, not a transient change.
    }

    // ---- block-tree builders, duplicated from 2026_12_23_000002's pattern (each migration is a
    // standalone anonymous class, so helpers are not shareable across migration files) ----

    private static function id(string $slug, int $n): string
    {
        return "tpl-{$slug}-b{$n}";
    }

    private static function block(string $slug, int &$n, string $type, array $props, array $base = [], ?array $desktop = null): array
    {
        $style = ['base' => array_merge(['textAlign' => 'center'], $base)];
        if ($desktop) { $style['desktop'] = $desktop; }
        return ['id' => self::id($slug, $n++), 'type' => $type, 'props' => $props, 'style' => $style];
    }

    private static function buildTree(string $slug, array $a): array
    {
        $n = 1;
        $tree = [];
        $tree[] = self::block($slug, $n, 'hero', [
            'eyebrow' => $a['eyebrow'], 'heading' => $a['heading'], 'subheading' => $a['subheading'],
            'imageUrl' => '', 'ctaText' => $a['ctaText'] ?? 'অর্ডার করুন', 'ctaHref' => '#order',
        ], ['background' => $a['primary'], 'color' => $a['bg'], 'paddingY' => 56], ['textAlign' => 'left']);

        $tree[] = self::block($slug, $n, 'countdown', [
            'minutes' => $a['countdown'][0], 'label' => $a['countdown'][1],
        ], ['background' => $a['bg'], 'color' => $a['primary']]);

        $cols = array_map(function ($f) use ($slug, &$n) {
            [$icon, $heading, $text] = $f;
            $inner = ['id' => self::id($slug, $n++), 'type' => 'iconbox', 'props' => ['icon' => $icon, 'heading' => $heading, 'text' => $text], 'style' => ['base' => ['textAlign' => 'center']]];
            return ['blocks' => [$inner]];
        }, $a['features']);
        $tree[] = self::block($slug, $n, 'columns', ['count' => 3, 'columns' => $cols], ['background' => $a['bg'], 'color' => $a['text']]);

        $tree[] = self::block($slug, $n, 'price', [
            'originalPrice' => $a['original'], 'salePrice' => $a['sale'], 'savingsLabel' => 'আপনি বাঁচাচ্ছেন',
        ], ['background' => $a['bg'], 'color' => $a['primary']]);

        $extra = $a['extra'] ?? null;
        if ($extra === 'gallery') {
            $tree[] = self::block($slug, $n, 'gallery', ['images' => []], ['background' => $a['bg']]);
        } elseif ($extra === 'stats') {
            $tree[] = self::block($slug, $n, 'stats', [
                'items' => [['label' => 'সন্তুষ্ট গ্রাহক', 'value' => 6000, 'suffix' => '+'], ['label' => 'পুনরায় অর্ডার', 'value' => 88, 'suffix' => '%']],
            ], ['background' => $a['primary'], 'color' => $a['bg']]);
        }

        $tree[] = self::block($slug, $n, 'testimonialcarousel', [
            'items' => array_map(fn ($t) => ['name' => $t[0], 'quote' => $t[1], 'rating' => 5], $a['testimonials']),
        ], ['background' => $a['bg'], 'color' => $a['text']]);

        $tree[] = self::block($slug, $n, 'trustbadges', ['items' => $a['badges']], ['background' => $a['bg'], 'color' => $a['text']]);

        $tree[] = self::block($slug, $n, 'faq', [
            'items' => array_map(fn ($f) => ['q' => $f[0], 'a' => $f[1]], $a['faq']),
        ], ['background' => $a['bg'], 'color' => $a['text']]);

        $tree[] = self::block($slug, $n, 'orderform', [], ['background' => $a['primary'], 'color' => $a['bg']]);

        return $tree;
    }

    private static function footwearTemplate(): array
    {
        $slug = 'casual-footwear';
        $a = [
            'eyebrow' => 'আরামদায়ক ও টেকসই', 'heading' => 'জেনুইন লেদার কমফোর্ট স্যান্ডেল', 'subheading' => 'সারাদিন হাঁটাহাঁটিতেও পায়ে আরাম, টেকসই আসল চামড়ার সোল।',
            'primary' => '#4A3220', 'bg' => '#F6F1E8', 'text' => '#4A3220',
            'features' => [
                ['👞', 'জেনুইন লেদার', '১০০% আসল চামড়ায় তৈরি, দীর্ঘস্থায়ী।'],
                ['🦶', 'আরামদায়ক সোল', 'কুশনড ফুটবেড, দীর্ঘক্ষণ পরলেও ব্যথা হয় না।'],
                ['📏', '৬টি সাইজ', 'সাইজ ৪০ থেকে ৪৫ পর্যন্ত পাওয়া যাচ্ছে।'],
            ],
            'original' => 1600, 'sale' => 1190,
            'testimonials' => [
                ['ইমরান হোসেন', 'অফিসে পরার জন্য খুবই আরামদায়ক, সোলটা অনেক ভালো।'],
                ['শফিকুল আলম', 'দাম অনুযায়ী মানটা অসাধারণ, চামড়াও আসল মনে হয়েছে।'],
            ],
            'badges' => ['জেনুইন লেদার', 'ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি'],
            'faq' => [
                ['সাইজ না মিললে পরিবর্তন করা যাবে?', 'হ্যাঁ, ৭ দিনের মধ্যে সাইজ পরিবর্তন করা যাবে।'],
                ['সোল কি পিছলে যায়?', 'না, অ্যান্টি-স্লিপ রাবার সোল ব্যবহার করা হয়েছে।'],
            ],
            'countdown' => [40, 'বিশেষ মূল্যছাড় শেষ হচ্ছে'],
            'extra' => 'stats',
        ];

        return [
            'slug' => $slug,
            'name' => 'জুতা / স্যান্ডেল',
            'category' => 'Footwear',
            'swatch' => '#4A3220',
            'tree' => self::buildTree($slug, $a),
        ];
    }
};
