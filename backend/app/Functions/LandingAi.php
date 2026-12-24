<?php

namespace App\Functions;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * AI Builder for landing pages (/functions/v1/landing-ai). Ported from Zabely's LandingAi, adapted
 * to Aziz Bazar's landing_pages.tree shape (a flat array of {id, type, props, style}, not a nested
 * section/widget tree) and its simpler "whole-tree create" flow (the AI just returns a starting
 * tree; `landing-pages`'s existing `create` action does the ownership/premium/limit gating, exactly
 * like a template-sourced page).
 *
 *  - status:          any staff member: is the AI on, and what is left of today's / this month's limit.
 *  - settings_get/_save/test: admin only (mirrors Zabely: "only an admin can change the AI settings").
 *                      The Anthropic key is stored encrypted and is never sent back to the browser —
 *                      only a masked hint (last 4 chars).
 *  - generate:         staff only. Turns a short brief (+ optional product) into a landing_pages-shaped
 *                      block tree. The model only ever writes plain text into known, clamped fields;
 *                      the server — not the model — decides which block types exist and what shape
 *                      their props take.
 *  Only public product fields are sent to the model: never cost price, stock, customers or orders.
 */
final class LandingAi
{
    public const DEFAULT_MODEL = 'claude-sonnet-5-5';

    private const DEFAULTS = [
        'enabled' => false, 'model' => self::DEFAULT_MODEL, 'monthly_budget_usd' => 10.0, 'daily_limit' => 60,
        'in_per_mtok' => 3.0, 'out_per_mtok' => 15.0,
    ];

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? $c->request->query('action') ?? $c->request->attributes->get('fn_action');
        if (! $c->user || ! $c->isStaff()) {
            return FunctionContext::fail('Only staff can use the AI builder', 403);
        }
        $access = $c->access();
        $admin = $access->isTeamAdmin(); // admin/super_admin only, same check Team Management uses.
        $uid = (string) $c->user->getKey();

        if ($action === 'status') {
            return FunctionContext::ok(['status' => self::status()]);
        }
        if (in_array($action, ['settings_get', 'settings_save', 'test'], true)) {
            if (! $admin) {
                return FunctionContext::fail('Only an admin can change the AI settings', 403);
            }

            return match ($action) {
                'settings_get' => FunctionContext::ok(['settings' => self::settingsOut()]),
                'settings_save' => self::settingsSave($b),
                default => self::test($uid),
            };
        }
        if ($action === 'generate') {
            if ($block = self::blockedReason()) {
                return FunctionContext::fail($block, 429);
            }

            return self::generate($b, $uid);
        }
        if ($action === 'rewrite') {
            if ($block = self::blockedReason()) {
                return FunctionContext::fail($block, 429);
            }

            return self::rewrite($b, $uid);
        }

        return FunctionContext::fail('Invalid action');
    }

    // ---------------------------------------------------------------- settings

    private static function stored(): array
    {
        $row = DB::table('site_settings')->where('key', 'landing_ai')->value('value');
        $saved = is_string($row) ? (json_decode($row, true) ?: []) : (is_array($row) ? $row : []);

        return array_replace(self::DEFAULTS, $saved);
    }

    private static function apiKey(): ?string
    {
        $enc = self::stored()['key_enc'] ?? null;
        if (! $enc) {
            return null;
        }
        try {
            return decrypt($enc);
        } catch (\Throwable) {
            return null;
        }
    }

    private static function usage(): array
    {
        $dhaka = now('Asia/Dhaka');
        $monthStart = $dhaka->copy()->startOfMonth()->utc()->format('Y-m-d H:i:s');
        $dayStart = $dhaka->copy()->startOfDay()->utc()->format('Y-m-d H:i:s');

        return [
            'month_spent_usd' => round(((int) DB::table('landing_ai_runs')->where('created_at', '>=', $monthStart)->sum('cost_micro')) / 1_000_000, 4),
            'runs_today' => (int) DB::table('landing_ai_runs')->where('created_at', '>=', $dayStart)->count(),
            'runs_month' => (int) DB::table('landing_ai_runs')->where('created_at', '>=', $monthStart)->count(),
        ];
    }

    /** For every staff member: is the AI usable, without any secret. */
    private static function status(): array
    {
        $s = self::stored();

        return [
            'enabled' => (bool) $s['enabled'] && self::apiKey() !== null,
            'configured' => self::apiKey() !== null,
            'model' => $s['model'],
        ] + self::usage();
    }

    private static function settingsOut(): array
    {
        $s = self::stored();
        $key = self::apiKey();

        return [
            'enabled' => (bool) $s['enabled'], 'model' => $s['model'], 'monthly_budget_usd' => (float) $s['monthly_budget_usd'],
            'daily_limit' => (int) $s['daily_limit'], 'in_per_mtok' => (float) $s['in_per_mtok'], 'out_per_mtok' => (float) $s['out_per_mtok'],
            'has_key' => $key !== null, 'key_hint' => $key ? '…'.substr($key, -4) : null,
        ] + self::usage();
    }

    private static function settingsSave(array $b): array
    {
        $s = self::stored();
        $in = is_array($b['settings'] ?? null) ? $b['settings'] : [];
        $newKey = trim((string) ($in['api_key'] ?? ''));
        if ($newKey !== '') {
            if (! preg_match('/^sk-ant-[A-Za-z0-9_\-]{20,300}$/', $newKey)) {
                return FunctionContext::fail('That does not look like an Anthropic API key (it starts with sk-ant-)', 422);
            }
            $s['key_enc'] = encrypt($newKey);
        }
        if (! empty($in['clear_key'])) {
            unset($s['key_enc']);
            $s['enabled'] = false;
        }
        $model = trim((string) ($in['model'] ?? $s['model']));
        $s['model'] = preg_match('/^[A-Za-z0-9._\-]{3,60}$/', $model) ? $model : self::DEFAULT_MODEL;
        $s['monthly_budget_usd'] = max(0, min(100000, (float) ($in['monthly_budget_usd'] ?? $s['monthly_budget_usd'])));
        $s['daily_limit'] = max(0, min(100000, (int) ($in['daily_limit'] ?? $s['daily_limit'])));
        $s['in_per_mtok'] = max(0, min(1000, (float) ($in['in_per_mtok'] ?? $s['in_per_mtok'])));
        $s['out_per_mtok'] = max(0, min(1000, (float) ($in['out_per_mtok'] ?? $s['out_per_mtok'])));
        $s['enabled'] = ! empty($in['enabled']) && isset($s['key_enc']);
        DB::table('site_settings')->updateOrInsert(['key' => 'landing_ai'], ['id' => (string) Str::uuid(), 'key' => 'landing_ai', 'value' => json_encode($s), 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);

        return FunctionContext::ok(['settings' => self::settingsOut()]);
    }

    private static function test(string $uid): array
    {
        if (self::apiKey() === null) {
            return FunctionContext::fail('Save an API key first', 422);
        }
        try {
            [$text] = self::claude('You are a connection test.', 'Reply with the single word OK.', 12, 'test', $uid);
        } catch (\RuntimeException $e) {
            return FunctionContext::fail($e->getMessage(), 502);
        }

        return FunctionContext::ok(['ok' => true, 'reply' => mb_substr(trim($text), 0, 40)]);
    }

    private static function blockedReason(): ?string
    {
        $s = self::stored();
        if (! $s['enabled'] || self::apiKey() === null) {
            return 'The AI builder is switched off. Add the API key in Landing Pages → AI Builder Settings and enable it.';
        }
        $u = self::usage();
        if ($s['daily_limit'] > 0 && $u['runs_today'] >= $s['daily_limit']) {
            return 'Today\'s AI limit is reached. It resets at midnight (Dhaka time), or raise the limit in Settings.';
        }
        if ($s['monthly_budget_usd'] > 0 && $u['month_spent_usd'] >= $s['monthly_budget_usd']) {
            return 'This month\'s AI budget is used up. Raise it in Settings to continue.';
        }

        return null;
    }

    // ---------------------------------------------------------------- the model

    /** One call. Returns [text, tokens in, tokens out]. Errors become short messages for staff; the key is never in them. */
    private static function claude(string $system, string $user, int $maxTokens, string $kind, string $uid): array
    {
        $key = self::apiKey();
        $s = self::stored();
        if ($key === null) {
            throw new \RuntimeException('No API key saved');
        }
        $ok = false;
        $in = $out = 0;
        try {
            $res = Http::timeout(60)->connectTimeout(10)
                ->withHeaders(['x-api-key' => $key, 'anthropic-version' => '2023-06-01', 'content-type' => 'application/json'])
                ->post('https://api.anthropic.com/v1/messages', [
                    'model' => $s['model'], 'max_tokens' => $maxTokens, 'system' => $system,
                    'messages' => [['role' => 'user', 'content' => $user]],
                ]);
            $json = $res->json() ?: [];
            $in = (int) ($json['usage']['input_tokens'] ?? 0);
            $out = (int) ($json['usage']['output_tokens'] ?? 0);
            if (! $res->successful()) {
                throw new \RuntimeException(self::friendly($res->status(), (string) ($json['error']['message'] ?? '')));
            }
            $text = '';
            foreach (($json['content'] ?? []) as $part) {
                if (($part['type'] ?? '') === 'text') {
                    $text .= $part['text'];
                }
            }
            $ok = true;

            return [$text, $in, $out];
        } catch (\Illuminate\Http\Client\ConnectionException) {
            throw new \RuntimeException('Could not reach the AI service. Try again in a moment.');
        } finally {
            DB::table('landing_ai_runs')->insert([
                'id' => (string) Str::uuid(), 'user_id' => $uid ?: null, 'kind' => $kind, 'model' => $s['model'],
                'tokens_in' => $in, 'tokens_out' => $out, 'cost_micro' => (int) round($in * (float) $s['in_per_mtok'] + $out * (float) $s['out_per_mtok']),
                'ok' => $ok ? 1 : 0, 'created_at' => now('UTC')->format('Y-m-d H:i:s'),
            ]);
        }
    }

    private static function friendly(int $status, string $msg): string
    {
        return match (true) {
            $status === 401 => 'The API key was rejected. Check it in Settings.',
            $status === 403 => 'This API key is not allowed to use that model.',
            $status === 404 => 'The model name is not available for this key. Check the model in Settings.',
            $status === 429 => 'The AI service is busy or your API limit is reached. Try again shortly.',
            $status === 529 || $status >= 500 => 'The AI service is overloaded. Try again in a minute.',
            stripos($msg, 'credit') !== false => 'The Anthropic account has no credit left.',
            default => 'The AI service refused the request ('.$status.').',
        };
    }

    /** The first {...} in the answer, as an array. */
    private static function parseJson(string $text): array
    {
        $a = strpos($text, '{');
        $z = strrpos($text, '}');
        $arr = ($a !== false && $z !== false && $z > $a) ? json_decode(substr($text, $a, $z - $a + 1), true) : null;
        if (! is_array($arr)) {
            throw new \RuntimeException('The AI answer could not be read. Please try again.');
        }

        return $arr;
    }

    private static function clean(mixed $v, int $max): string
    {
        return mb_substr(trim(strip_tags((string) (is_scalar($v) ? $v : ''))), 0, $max);
    }

    /** Public product facts only — never cost_price, stock counts, or anything staff-only. */
    private static function productFacts(?string $id): string
    {
        if (! $id) {
            return 'No product chosen: write general copy.';
        }
        $p = DB::table('products')->where('id', $id)->where('is_active', 1)->first();
        if (! $p) {
            return 'No product chosen: write general copy.';
        }
        $desc = trim(strip_tags((string) ($p->short_description ?? '').' '.(string) ($p->description_en ?? '')));
        $lines = ['Name: '.self::clean($p->name_en, 200), 'Price: '.(float) $p->price.' BDT'];
        if ($p->compare_price !== null && (float) $p->compare_price > (float) $p->price) {
            $lines[] = 'Regular price: '.(float) $p->compare_price.' BDT';
        }
        if ($desc !== '') {
            $lines[] = 'Description: '.mb_substr(preg_replace('/\s+/', ' ', $desc) ?? '', 0, 1800);
        }

        return implode("\n", $lines);
    }

    private const RULES = <<<'TXT'
You write landing page copy for a Bangladeshi cash-on-delivery online shop.
- Write in simple, natural, everyday spoken Bangla (Bengali script) unless told otherwise. Short sentences. Friendly, honest.
- Use only the product facts you are given. Never invent features, materials, certifications, awards, numbers, customer counts, reviews, prices or discounts.
- Never promise cures, guaranteed results, "100%" claims or anything medical. Do not mention Facebook/Meta.
- Plain text only: no HTML, no markdown, no emojis unless they fit naturally (at most one per field).
- Answer with ONE JSON object and nothing else.
TXT;

    // ---------------------------------------------------------------- generate

    /**
     * Turns a brief into a landing_pages-shaped block tree (the same flat {id,type,props,style}[]
     * array a template or the builder itself produces). The model never chooses block types or
     * writes style/HTML — it only fills text fields, which are then clamped and dropped into a
     * fixed, server-defined tree shape (hero -> productcard -> trustbadges -> price -> faq ->
     * orderform), exactly mirroring defaultTree() in the frontend's landing-pages/types.ts so the
     * result is fully editable afterward in the same builder, exactly like a template-sourced page.
     */
    private static function generate(array $b, string $uid): array
    {
        $brief = self::clean($b['brief'] ?? '', 1200);
        if ($brief === '') {
            return FunctionContext::fail('Describe the page you want (product, offer, audience)');
        }
        $facts = self::productFacts(($b['product_id'] ?? null) ?: null);
        $icons = 'Award, BadgeCheck, Banknote, Box, Check, CheckCircle2, Clock, Crown, Gift, Heart, Lock, Package, Percent, Phone, Shield, ShieldCheck, Star, Tag, ThumbsUp, Timer, Truck, Wallet, Zap';
        $ask = <<<TXT
Return JSON with these keys:
"headline" (max 60 chars, the main promise), "subheadline" (max 140), "eyebrow" (max 24, a small label above the headline),
"benefits": 3 or 4 objects {"icon": one of [$icons], "heading" (max 30), "text" (max 90)} — things the customer gets,
"faq": 3 to 5 objects {"q" (max 90), "a" (max 220)} with real questions a buyer would ask (delivery, payment on delivery, quality, return),
"trust": 3 or 4 short strings (max 28 each) such as delivery or return facts true for cash-on-delivery shopping in Bangladesh,
"cta" (button text, max 20).
TXT;
        $user = "Product facts:\n{$facts}\n\nSeller's brief (offer, audience, tone): {$brief}\n\n{$ask}";

        try {
            [$text] = self::claude(self::RULES, $user, 1800, 'generate', $uid);
            $raw = self::parseJson($text);
        } catch (\RuntimeException $e) {
            return FunctionContext::fail($e->getMessage(), 502);
        }

        $tree = self::buildTree($raw, ($b['product_id'] ?? null) ?: null);

        return FunctionContext::ok(['tree' => $tree, 'title' => self::clean($raw['headline'] ?? '', 80) ?: 'নতুন ল্যান্ডিং পেজ']);
    }

    // ---------------------------------------------------------------- rewrite (per-block AI quick-action)

    /**
     * Rewrites only the named text fields of one block — the builder's "Rewrite with AI" bar.
     * Reuses the exact same model call, budget/daily-limit gate (via blockedReason() in handle())
     * and usage-logging path as generate(); the only difference is the model is asked to touch a
     * handful of named fields instead of producing a whole page. The server — not the model —
     * decides which field keys exist on the block; a field the model didn't return, or returned
     * empty, falls back to its original text rather than being blanked out.
     */
    private static function rewrite(array $b, string $uid): array
    {
        $fields = is_array($b['fields'] ?? null) ? $b['fields'] : [];
        $fields = array_filter($fields, fn ($v) => is_scalar($v) && trim((string) $v) !== '');
        if (! $fields) {
            return FunctionContext::fail('Nothing to rewrite');
        }
        // A handful of short fields per call — this is a quick per-block action, not a whole page.
        $fields = array_slice($fields, 0, 6, true);
        $clamped = [];
        foreach ($fields as $k => $v) {
            $clamped[self::clean($k, 40)] = self::clean($v, 600);
        }
        $instruction = self::clean($b['instruction'] ?? '', 200) ?: 'আরও আকর্ষণীয় করে লিখে দাও, একই অর্থ ও ভাষা রেখে।';

        $lines = [];
        foreach ($clamped as $k => $v) {
            $lines[] = $k.': "'.$v.'"';
        }
        $ask = "Rewrite ONLY the fields below, keeping each one's meaning and roughly its own length — do not add new facts, numbers, or claims not already present.\n\n"
            .implode("\n", $lines)
            ."\n\nInstruction: {$instruction}\n\nReturn a JSON object with exactly these same field names as keys, each mapped to its rewritten text, and nothing else.";

        try {
            [$text] = self::claude(self::RULES, $ask, 1200, 'rewrite', $uid);
            $raw = self::parseJson($text);
        } catch (\RuntimeException $e) {
            return FunctionContext::fail($e->getMessage(), 502);
        }

        $out = [];
        foreach (array_keys($clamped) as $k) {
            $rewritten = self::clean($raw[$k] ?? '', 600);
            $out[$k] = $rewritten !== '' ? $rewritten : $clamped[$k]; // keep the original if the model skipped/emptied a field
        }

        return FunctionContext::ok(['fields' => $out]);
    }

    /** Maps the model's clamped JSON fields onto real blocks from the existing 24-type schema. */
    private static function buildTree(array $raw, ?string $productId): array
    {
        $id = fn () => 'b'.Str::random(10);
        $str = fn ($k, $n) => self::clean($raw[$k] ?? '', $n);
        $benefits = [];
        foreach (array_slice(is_array($raw['benefits'] ?? null) ? $raw['benefits'] : [], 0, 4) as $it) {
            if (! is_array($it)) {
                continue;
            }
            $benefits[] = ['icon' => $it['icon'] ?? 'Check', 'heading' => self::clean($it['heading'] ?? '', 50), 'text' => self::clean($it['text'] ?? '', 140)];
        }
        $faq = [];
        foreach (array_slice(is_array($raw['faq'] ?? null) ? $raw['faq'] : [], 0, 5) as $it) {
            if (! is_array($it)) {
                continue;
            }
            $faq[] = ['q' => self::clean($it['q'] ?? '', 140), 'a' => self::clean($it['a'] ?? '', 320)];
        }
        $trust = [];
        foreach (array_slice(is_array($raw['trust'] ?? null) ? $raw['trust'] : [], 0, 4) as $it) {
            $trust[] = self::clean(is_array($it) ? ($it['_'] ?? '') : $it, 40);
        }

        $base = ['textAlign' => 'center'];
        $tree = [
            ['id' => $id(), 'type' => 'hero', 'props' => [
                'eyebrow' => $str('eyebrow', 24) ?: 'নতুন অফার',
                'heading' => $str('headline', 80) ?: 'আপনার হেডলাইন এখানে',
                'subheading' => $str('subheadline', 140) ?: 'একটি সংক্ষিপ্ত, আকর্ষণীয় সাবহেডলাইন লিখুন',
                'imageUrl' => '', 'ctaText' => $str('cta', 20) ?: 'অর্ডার করুন', 'ctaHref' => '#order',
            ], 'style' => ['base' => $base]],
        ];
        if ($productId) {
            $tree[] = ['id' => $id(), 'type' => 'productcard', 'props' => [], 'style' => ['base' => $base]];
        }
        foreach ($benefits ?: [['icon' => 'Check', 'heading' => 'ফিচারের নাম', 'text' => 'সংক্ষিপ্ত বিবরণ এখানে লিখুন।']] as $it) {
            $tree[] = ['id' => $id(), 'type' => 'iconbox', 'props' => ['icon' => $it['icon'], 'heading' => $it['heading'], 'text' => $it['text']], 'style' => ['base' => $base]];
        }
        $tree[] = ['id' => $id(), 'type' => 'price', 'props' => ['originalPrice' => null, 'salePrice' => null, 'savingsLabel' => 'আপনি বাঁচাচ্ছেন'], 'style' => ['base' => $base]];
        $tree[] = ['id' => $id(), 'type' => 'trustbadges', 'props' => ['items' => $trust ?: ['ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি', '১০০% অরিজিনাল প্রোডাক্ট']], 'style' => ['base' => $base]];
        if ($faq) {
            $tree[] = ['id' => $id(), 'type' => 'faq', 'props' => ['items' => $faq], 'style' => ['base' => $base]];
        }
        $tree[] = ['id' => $id(), 'type' => 'orderform', 'props' => [], 'style' => ['base' => $base]];

        return $tree;
    }
}
