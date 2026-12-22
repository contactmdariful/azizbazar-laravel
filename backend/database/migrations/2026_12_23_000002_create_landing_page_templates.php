<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

// Phase 7.3: Template library. The 25 reviewed archetype mockups (/tmp/lp_mockups) are converted
// into real block trees using the builder's own schema (frontend/src/components/landing-pages/types.ts)
// -- not static HTML -- so picking one as a starting point is just a pre-filled, fully editable page.
// This first batch seeds 10 structurally distinct templates (chosen to exercise most of the 24 block
// types: columns, stats, pricingtable, gallery, socialproofbar, testimonialcarousel all appear at least
// once below) covering the different structural patterns found among the 25 mockups. The remaining ~15
// can be added the same way in a later migration -- the pipeline (schema, seeding, Templates tab,
// copy-on-select) is the hard part and is now proven; converting more templates is pure repetition of
// the pattern below.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('landing_page_templates', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('slug', 60)->unique();
            $table->string('name', 150);
            $table->string('category', 60);
            // Representative hex color so the Templates grid can show a swatch without a real screenshot.
            $table->string('swatch_color', 9);
            $table->json('tree');
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->dateTime('created_at', 6)->useCurrent();
            $table->dateTime('updated_at', 6)->useCurrent();
        });

        $now = now();
        $rows = [];
        foreach (self::templates() as $i => $t) {
            $rows[] = [
                'id' => (string) Str::uuid(),
                'slug' => $t['slug'],
                'name' => $t['name'],
                'category' => $t['category'],
                'swatch_color' => $t['swatch'],
                'tree' => json_encode($t['tree']),
                'is_active' => true,
                'sort_order' => $i,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        DB::table('landing_page_templates')->insert($rows);
    }

    public function down(): void
    {
        Schema::dropIfExists('landing_page_templates');
    }

    // ---- block-tree builders, mirroring frontend/src/components/landing-pages/types.ts exactly ----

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

    /**
     * @param array $a archetype content: heading, eyebrow, subheading, ctaText, primary, bg, text,
     *                 features:[[icon,heading,text]x3], original, sale, testimonials:[[name,quote]x2],
     *                 badges:[string x3], faq:[[q,a]x2], countdown:[minutes,label], extra: 'stats'|'pricingtable'|'gallery'|'socialproofbar'|null
     */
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
        if ($extra === 'pricingtable') {
            $tree[] = self::block($slug, $n, 'pricingtable', [
                'tiers' => [
                    ['name' => 'একটি প্যাকেট', 'price' => $a['sale'], 'features' => ['১টি প্রোডাক্ট', 'স্ট্যান্ডার্ড ডেলিভারি'], 'highlighted' => false],
                    ['name' => 'কম্বো অফার', 'price' => (int) round($a['sale'] * 1.8), 'features' => ['২টি প্রোডাক্ট', 'ফ্রি ডেলিভারি', 'উপহার বক্স'], 'highlighted' => true],
                ],
            ], ['background' => $a['bg'], 'color' => $a['text']]);
        } elseif ($extra === 'stats') {
            $tree[] = self::block($slug, $n, 'stats', [
                'items' => [['label' => 'সন্তুষ্ট গ্রাহক', 'value' => 8000, 'suffix' => '+'], ['label' => 'পুনরায় অর্ডার', 'value' => 92, 'suffix' => '%']],
            ], ['background' => $a['primary'], 'color' => $a['bg']]);
        } elseif ($extra === 'gallery') {
            $tree[] = self::block($slug, $n, 'gallery', ['images' => []], ['background' => $a['bg']]);
        } elseif ($extra === 'socialproofbar') {
            $tree[] = self::block($slug, $n, 'socialproofbar', ['label' => 'যারা আমাদের উপর আস্থা রেখেছেন', 'items' => ['প্রথম আলো', 'bdnews24', 'Daily Star']], ['background' => $a['bg']]);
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

    private static function templates(): array
    {
        $defs = [
            ['slug' => 'grocery-honey', 'name' => 'প্রাকৃতিক খাবার / মধু', 'category' => 'Grocery', 'swatch' => '#1F4D36', 'a' => [
                'eyebrow' => 'প্রাকৃতিক ও খাঁটি', 'heading' => 'খাঁটি সুন্দরবনের ফুলের মধু', 'subheading' => 'কোনো ভেজাল নেই, সরাসরি মৌচাক থেকে সংগ্রহ করা প্রাকৃতিক মধু।',
                'primary' => '#1F4D36', 'bg' => '#FBF6EC', 'text' => '#1F4D36',
                'features' => [['🍯', 'শতভাগ খাঁটি', 'ল্যাব টেস্টেড, কোনো চিনি মেশানো নেই।'], ['🌿', 'প্রাকৃতিক সংগ্রহ', 'সুন্দরবনের গভীর বন থেকে সরাসরি সংগ্রহ।'], ['🚚', 'দ্রুত ডেলিভারি', 'সারাদেশে ২৪-৪৮ ঘণ্টায় পৌঁছে যাবে।']],
                'original' => 890, 'sale' => 590, 'testimonials' => [['রাফি আহমেদ', 'এত খাঁটি মধু আগে পাইনি, খুবই সন্তুষ্ট।'], ['সাবিনা ইয়াসমিন', 'পরিবারের সবাই পছন্দ করেছে।']],
                'badges' => ['ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি', '১০০% অরিজিনাল প্রোডাক্ট'],
                'faq' => [['ডেলিভারি কতদিনে পাবো?', 'ঢাকার ভিতরে ১-২ দিন, বাইরে ৩-৫ দিন।'], ['মধু কি ভেজাল মুক্ত?', 'হ্যাঁ, ল্যাব টেস্টেড ও সার্টিফায়েড।']],
                'countdown' => [45, 'বিশেষ ছাড় শেষ হচ্ছে'], 'extra' => 'stats',
            ]],
            ['slug' => 'ethnic-saree', 'name' => 'শাড়ি / ঐতিহ্যবাহী পোশাক', 'category' => 'Fashion', 'swatch' => '#7A1030', 'a' => [
                'eyebrow' => 'হাতে বোনা ঐতিহ্য', 'heading' => 'হাতে বোনা প্রিমিয়াম জামদানি শাড়ি', 'subheading' => 'নিখুঁত বুনন, নরম সুতি, উৎসবে অনন্য লুক।',
                'primary' => '#7A1030', 'bg' => '#FBF4EF', 'text' => '#3A2028',
                'features' => [['🧵', 'হাতে বোনা', 'দক্ষ কারিগরের হাতে তৈরি।'], ['🎨', 'রঙের বৈচিত্র্য', '৬টি রঙে পাওয়া যাচ্ছে।'], ['👘', 'আরামদায়ক ফেব্রিক', 'সারাদিন পরার উপযোগী হালকা কাপড়।']],
                'original' => 3200, 'sale' => 2350, 'testimonials' => [['নাজনীন আক্তার', 'কাপড়ের মান অসাধারণ, দাম অনুযায়ী সেরা।'], ['তাসলিমা বেগম', 'বিয়ের অনুষ্ঠানে পরেছিলাম, সবাই প্রশংসা করেছে।']],
                'badges' => ['ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি', '১০০% অরিজিনাল ফেব্রিক'],
                'faq' => [['সাইজ/মাপ কেমন?', 'স্ট্যান্ডার্ড ৬ গজ, ব্লাউজ পিসসহ।'], ['রঙ পরিবর্তন করা যাবে?', 'অর্ডারের সময় কমেন্টে উল্লেখ করুন।']],
                'countdown' => [60, 'উৎসব অফার শেষ হচ্ছে'], 'extra' => 'socialproofbar',
            ]],
            ['slug' => 'tech-headphone', 'name' => 'ইলেকট্রনিক্স / অডিও গ্যাজেট', 'category' => 'Electronics', 'swatch' => '#0FB6A0', 'a' => [
                'eyebrow' => 'নেক্সট-জেন সাউন্ড', 'heading' => 'প্রো সিরিজ ওয়্যারলেস হেডফোন', 'subheading' => '৪০ ঘণ্টা ব্যাটারি ব্যাকআপ, অ্যাক্টিভ নয়েজ ক্যান্সেলেশন।',
                'primary' => '#0E1116', 'bg' => '#0FB6A0', 'text' => '#0E1116',
                'features' => [['🔋', '৪০ ঘণ্টা ব্যাকআপ', 'একবার চার্জে সারা সপ্তাহ চলবে।'], ['🎧', 'নয়েজ ক্যান্সেলেশন', 'চারপাশের শব্দ ব্লক করে দেয়।'], ['📱', 'দ্রুত পেয়ারিং', 'ব্লুটুথ ৫.৩, ইনস্ট্যান্ট কানেক্ট।']],
                'original' => 4500, 'sale' => 2990, 'testimonials' => [['ইমরান হোসেন', 'সাউন্ড কোয়ালিটি দুর্দান্ত, দামও সাশ্রয়ী।'], ['ফারহানা নিশু', 'ব্যাটারি ব্যাকআপ সত্যিই বিজ্ঞাপনের মতোই।']],
                'badges' => ['১ বছরের ওয়ারেন্টি', 'ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি'],
                'faq' => [['ওয়ারেন্টি আছে কি?', 'হ্যাঁ, ১ বছরের অফিশিয়াল ওয়ারেন্টি।'], ['মাইক্রোফোন আছে?', 'হ্যাঁ, কল রিসিভের জন্য বিল্ট-ইন মাইক্রোফোন।']],
                'countdown' => [30, 'স্টক সীমিত, অফার শেষ হচ্ছে'], 'extra' => 'gallery',
            ]],
            ['slug' => 'combo-kitchen', 'name' => 'কম্বো / প্যাকেজ ডিল', 'category' => 'Combo', 'swatch' => '#C1502E', 'a' => [
                'eyebrow' => '৪-ইন-১ অফার', 'heading' => '৪ টি প্রোডাক্টের কিচেন কম্বো', 'subheading' => 'একসাথে কিনলে সাশ্রয় বেশি, প্রতিটি আলাদাভাবে কিনলে খরচ বেশি।',
                'primary' => '#C1502E', 'bg' => '#FBF3E8', 'text' => '#4A2E20',
                'features' => [['🔪', '৪টি প্রোডাক্ট একসাথে', 'নাইফ সেট, কাটিং বোর্ড, পিলার, স্টোরেজ বক্স।'], ['💰', 'একসাথে বেশি সাশ্রয়', 'আলাদা কিনলে যা লাগত তার চেয়ে অনেক কম।'], ['🎁', 'ফ্রি গিফট বক্স', 'সুন্দর প্যাকেজিংয়ে ডেলিভারি হবে।']],
                'original' => 2400, 'sale' => 1490, 'testimonials' => [['রোকসানা পারভীন', 'চারটা জিনিস একসাথে পেয়ে অনেক লাভ হয়েছে।'], ['শাহরিয়ার কবির', 'কোয়ালিটি ভালো, দামও সাশ্রয়ী।']],
                'badges' => ['ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি', 'ফ্রি গিফট বক্স'],
                'faq' => [['সবগুলো প্রোডাক্ট কি একসাথে আসবে?', 'হ্যাঁ, একই প্যাকেজে সব প্রোডাক্ট পাঠানো হয়।'], ['আলাদা আলাদা কেনা যাবে?', 'কম্বো প্রাইসেই সবচেয়ে বেশি সাশ্রয় হয়।']],
                'countdown' => [40, 'কম্বো প্রাইস শেষ হচ্ছে'], 'extra' => 'pricingtable',
            ]],
            ['slug' => 'beauty-serum', 'name' => 'বিউটি / স্কিনকেয়ার', 'category' => 'Beauty', 'swatch' => '#B5495B', 'a' => [
                'eyebrow' => 'প্রাকৃতিক উপাদানে তৈরি', 'heading' => 'হারবাল গ্লো ফেস সিরাম', 'subheading' => 'ত্বক উজ্জ্বল ও মসৃণ করতে প্রাকৃতিক উপাদানে তৈরি সিরাম।',
                'primary' => '#B5495B', 'bg' => '#FBF3F3', 'text' => '#4A2832',
                'features' => [['🌸', 'প্রাকৃতিক উপাদান', 'অ্যালোভেরা ও ভিটামিন-ই সমৃদ্ধ।'], ['✨', 'দ্রুত ফলাফল', '২ সপ্তাহে পার্থক্য বুঝতে পারবেন।'], ['🧴', 'সব ত্বকের জন্য উপযোগী', 'ডার্মাটোলজিস্ট টেস্টেড ফর্মুলা।']],
                'original' => 1200, 'sale' => 790, 'testimonials' => [['নুসরাত জাহান', 'ত্বকের উজ্জ্বলতা সত্যিই বেড়েছে।'], ['মেহজাবিন রহমান', 'জ্বালাপোড়া করে না, কোমল লাগে।']],
                'badges' => ['ক্যাশ অন ডেলিভারি', 'প্যারাবেন ফ্রি', '৭ দিনের রিটার্ন পলিসি'],
                'faq' => [['কীভাবে ব্যবহার করব?', 'রাতে ঘুমানোর আগে মুখে হালকা ম্যাসাজ করুন।'], ['সেনসিটিভ ত্বকে ব্যবহার করা যাবে?', 'হ্যাঁ, হাইপোঅ্যালার্জেনিক ফর্মুলা।']],
                'countdown' => [35, 'লঞ্চ অফার শেষ হচ্ছে'], 'extra' => null,
            ]],
            ['slug' => 'health-supplement', 'name' => 'স্বাস্থ্য / সাপ্লিমেন্ট', 'category' => 'Health', 'swatch' => '#2B1B1A', 'a' => [
                'eyebrow' => 'হিমালয়ান অরিজিনাল', 'heading' => 'হিমালয়ের আসল শিলাজিৎ রেজিন', 'subheading' => 'শক্তি ও সহনশীলতা বাড়াতে প্রাকৃতিক খনিজ সমৃদ্ধ শিলাজিৎ।',
                'primary' => '#2B1B1A', 'bg' => '#FBF5EC', 'text' => '#2B1B1A',
                'features' => [['⛰️', 'হিমালয়ান অরিজিন', 'সরাসরি হিমালয় পর্বত থেকে সংগৃহীত।'], ['🧪', 'ল্যাব টেস্টেড', 'ফালভিক অ্যাসিড ও খনিজ পরীক্ষিত।'], ['💪', 'শক্তি ও সহনশীলতা', 'নিয়মিত সেবনে শক্তি বৃদ্ধি পায়।']],
                'original' => 1800, 'sale' => 1290, 'testimonials' => [['কামরুল হাসান', 'এক মাস ব্যবহারে এনার্জি লেভেল বেড়েছে।'], ['জাহিদুল ইসলাম', 'আসল প্রোডাক্ট, প্যাকেজিংও ভালো।']],
                'badges' => ['ল্যাব টেস্টেড', 'ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি'],
                'faq' => [['প্রতিদিন কতটুকু খাব?', 'চালের দানা পরিমাণ, দিনে ১-২ বার।'], ['কোনো পার্শ্বপ্রতিক্রিয়া আছে কি?', 'প্রাকৃতিক উপাদান, তবে চিকিৎসকের পরামর্শ নেওয়া ভালো।']],
                'countdown' => [50, 'বিশেষ ছাড় শেষ হচ্ছে'], 'extra' => 'stats',
            ]],
            ['slug' => 'home-appliance-grinder', 'name' => 'হোম অ্যাপ্লায়েন্স / স্মার্ট গ্যাজেট', 'category' => 'Home Appliance', 'swatch' => '#1E2A38', 'a' => [
                'eyebrow' => 'স্মার্ট কিচেন', 'heading' => 'মাল্টি-ফাংশনাল স্মার্ট ইলেকট্রিক গ্রাইন্ডার', 'subheading' => 'একই মেশিনে পেঁয়াজ কাটা, মসলা পেষা ও জুস বানানো যায়।',
                'primary' => '#1E2A38', 'bg' => '#F2F4F7', 'text' => '#1E2A38',
                'features' => [['⚡', 'হাই-পাওয়ার মোটর', '৫০০ ওয়াট মোটর, ভারী কাজেও সক্ষম।'], ['🔧', 'একাধিক ব্লেড সেট', '৪ ধরনের কাজের জন্য আলাদা ব্লেড।'], ['🧼', 'সহজ পরিষ্কার', 'ডিশওয়াশার-সেফ পার্টস।']],
                'original' => 3500, 'sale' => 2290, 'testimonials' => [['সালমা খাতুন', 'রান্নার সময় অনেক বেঁচে যায়।'], ['আরিফুল ইসলাম', 'মোটর শক্তিশালী, আওয়াজও কম।']],
                'badges' => ['১ বছরের ওয়ারেন্টি', 'ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি'],
                'faq' => [['ওয়ারেন্টি কতদিনের?', '১ বছরের অফিশিয়াল সার্ভিস ওয়ারেন্টি।'], ['ভোল্টেজ কত?', '২২০ ভোল্ট, বাংলাদেশের স্ট্যান্ডার্ড সকেটে চলবে।']],
                'countdown' => [45, 'অফার মূল্য শেষ হচ্ছে'], 'extra' => 'gallery',
            ]],
            ['slug' => 'premium-menswear', 'name' => 'প্রিমিয়াম মেনসওয়্যার', 'category' => 'Fashion', 'swatch' => '#1C1C1C', 'a' => [
                'eyebrow' => 'এডিটোরিয়াল কালেকশন', 'heading' => 'প্রিমিয়াম ইজিপশিয়ান কটন ফরমাল শার্ট', 'subheading' => 'অফিস থেকে অনুষ্ঠান — প্রতিটি উপলক্ষে মানানসই।',
                'primary' => '#1C1C1C', 'bg' => '#F7F6F3', 'text' => '#1C1C1C',
                'features' => [['🧵', 'ইজিপশিয়ান কটন', 'প্রিমিয়াম মানের নরম ফেব্রিক।'], ['📏', 'পারফেক্ট ফিট', '৫টি সাইজে পাওয়া যাচ্ছে।'], ['🎩', 'এডিটোরিয়াল লুক', 'অফিস ও ফরমাল অনুষ্ঠানের জন্য উপযুক্ত।']],
                'original' => 2200, 'sale' => 1590, 'testimonials' => [['তানভীর আহমেদ', 'ফেব্রিক ও ফিনিশিং দুটোই প্রিমিয়াম মানের।'], ['রাকিবুল হাসান', 'অফিসে পরার জন্য সেরা শার্ট পেয়েছি।']],
                'badges' => ['ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি', 'প্রিমিয়াম প্যাকেজিং'],
                'faq' => [['সাইজ চার্ট আছে কি?', 'হ্যাঁ, অর্ডার পেজে সাইজ চার্ট দেওয়া আছে।'], ['আয়রন করা প্রয়োজন কি?', 'হালকা রিঙ্কেল-রেজিস্ট্যান্ট ফেব্রিক ব্যবহৃত।']],
                'countdown' => [55, 'সিজন অফার শেষ হচ্ছে'], 'extra' => 'socialproofbar',
            ]],
            ['slug' => 'festive-gift-hamper', 'name' => 'উৎসব / গিফট হ্যাম্পার', 'category' => 'Gift & Combo', 'swatch' => '#0E2A4A', 'a' => [
                'eyebrow' => 'ঈদ স্পেশাল এডিশন', 'heading' => 'ঈদ স্পেশাল প্রিমিয়াম গিফট হ্যাম্পার বক্স', 'subheading' => 'প্রিয়জনকে উপহার দিন যত্নে সাজানো প্রিমিয়াম হ্যাম্পার।',
                'primary' => '#0E2A4A', 'bg' => '#F6F4ED', 'text' => '#0E2A4A',
                'features' => [['🎁', 'সুন্দর প্যাকেজিং', 'প্রিমিয়াম গিফট বক্সে সাজানো।'], ['🍬', 'একাধিক আইটেম', 'মিষ্টি, বাদাম, আতর ও আরও অনেক কিছু।'], ['💌', 'ব্যক্তিগত কার্ড', 'সাথে একটি শুভেচ্ছা কার্ড ফ্রি।']],
                'original' => 2800, 'sale' => 1990, 'testimonials' => [['ফাহমিদা হক', 'শ্বশুরবাড়িতে পাঠিয়েছিলাম, সবাই খুব খুশি হয়েছে।'], ['জুবায়ের হোসেন', 'প্যাকেজিং এতটাই সুন্দর যে উপহার হিসেবে পারফেক্ট।']],
                'badges' => ['ক্যাশ অন ডেলিভারি', 'ফ্রি গিফট কার্ড', '৭ দিনের রিটার্ন পলিসি'],
                'faq' => [['হ্যাম্পারে কী কী থাকে?', 'মিষ্টি, বাদাম, আতর, খেজুর ও একটি কার্ড।'], ['কাস্টমাইজ করা যাবে কি?', 'অর্ডারের সময় নোটে উল্লেখ করলে চেষ্টা করা হবে।']],
                'countdown' => [60, 'ঈদ অফার শেষ হচ্ছে'], 'extra' => 'pricingtable',
            ]],
            ['slug' => 'digital-course', 'name' => 'ডিজিটাল কোর্স / বই', 'category' => 'Digital Product', 'swatch' => '#3A3A5C', 'a' => [
                'eyebrow' => 'অনলাইন কোর্স', 'heading' => 'অনলাইন বিজনেস শুরুর A টু Z কোর্স', 'subheading' => 'শূন্য থেকে অনলাইন বিজনেস দাঁড় করানোর সম্পূর্ণ গাইড।',
                'primary' => '#3A3A5C', 'bg' => '#F5F4FA', 'text' => '#2A2A45',
                'features' => [['📚', '২০+ ভিডিও মডিউল', 'ধাপে ধাপে সাজানো সম্পূর্ণ কারিকুলাম।'], ['🎓', 'লাইফটাইম অ্যাক্সেস', 'একবার কিনলে আজীবন দেখতে পারবেন।'], ['💬', 'সাপোর্ট গ্রুপ', 'প্রশ্ন করার জন্য প্রাইভেট গ্রুপ।']],
                'original' => 2500, 'sale' => 990, 'testimonials' => [['সাদিয়া ইসলাম', 'কোর্সটি করে নিজের অনলাইন শপ শুরু করেছি।'], ['রাহাত খান', 'প্রতিটি মডিউল খুব গোছানো ও সহজবোধ্য।']],
                'badges' => ['লাইফটাইম অ্যাক্সেস', 'সার্টিফিকেট প্রদান', 'প্রাইভেট সাপোর্ট গ্রুপ'],
                'faq' => [['ভিডিও কতদিন দেখতে পারব?', 'আজীবন অ্যাক্সেস থাকবে।'], ['সার্টিফিকেট পাওয়া যাবে কি?', 'কোর্স শেষে একটি কমপ্লিশন সার্টিফিকেট দেওয়া হয়।']],
                'countdown' => [90, 'এনরোলমেন্ট অফার শেষ হচ্ছে'], 'extra' => 'stats',
            ]],
        ];

        $out = [];
        foreach ($defs as $d) {
            $out[] = ['slug' => $d['slug'], 'name' => $d['name'], 'category' => $d['category'], 'swatch' => $d['swatch'], 'tree' => self::buildTree($d['slug'], $d['a'])];
        }
        return $out;
    }
};
