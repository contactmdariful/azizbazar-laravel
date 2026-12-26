<?php

namespace App\Functions;

use App\Domain\Writer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Phase 7: Landing Page system.
 *
 * - Admin can build a page for any product (no plan/limit gating).
 * - A reseller can build pages only while their subscription is Premium
 *   (ManageSubscriptions::isPremiumActive), up to their plan's landing_page_limit.
 * - A page can carry one or many products (landing_page_products, many-to-many) with an
 *   optional combo_price override.
 * - Checkout on a published page is public (no auth) and reuses
 *   ManageResellers::placeOrder — the same pipeline the POS flow (Phase 1-2) uses — so orders,
 *   wallet/profit bookkeeping, and white-label-courier branching all stay in one place.
 */
final class LandingPages
{
    /** Staff-only actions not listed here fall through with no extra permission check (none currently need one beyond isStaff()). */
    private const ACTION_PERMISSIONS = [
        'list' => 'landing.view', 'get' => 'landing.view', 'stats' => 'landing.view',
        'global_settings_get' => 'landing.view', 'templates_list' => 'landing.view', 'template_get' => 'landing.view',
        'blocks_list' => 'landing.view', 'revisions' => 'landing.view', 'revision' => 'landing.view',
        'create' => 'landing.manage', 'update' => 'landing.manage', 'delete' => 'landing.manage',
        'publish' => 'landing.manage', 'unpublish' => 'landing.manage', 'set_products' => 'landing.manage',
        'create_from_template' => 'landing.manage', 'duplicate' => 'landing.manage', 'trash' => 'landing.manage',
        'restore' => 'landing.manage', 'global_settings_save' => 'landing.manage',
        'ab_test_save' => 'landing.manage', 'ab_test_start' => 'landing.manage', 'ab_test_stop' => 'landing.manage', 'ab_test_delete' => 'landing.manage',
        'block_save' => 'landing.manage', 'block_delete' => 'landing.manage', 'revision_restore' => 'landing.manage',
    ];

    private static function s(mixed $v, int $max = 300): string
    {
        return is_string($v) ? mb_substr(trim($v), 0, $max) : '';
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? $c->request->query('action') ?? $c->request->attributes->get('fn_action');

        // Public, unauthenticated actions.
        if ($action === 'public_get') { return self::publicGet($b, $c); }
        if ($action === 'checkout') { return self::checkout($b, $c); }

        if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
        $isStaff = $c->isStaff();
        $reseller = $isStaff ? null : DB::table('resellers')->where('user_id', $c->user->getKey())->first();
        if (! $isStaff && (! $reseller || $reseller->status !== 'approved')) {
            return FunctionContext::fail('Only approved resellers or staff can manage landing pages', 403);
        }
        // Fine-grained permission gate (landing.view / landing.manage), staff only — a reseller's
        // access to their OWN pages is governed entirely by ownsPage()/enforceLimit() below and is
        // unaffected: resellers are never members of Access::STAFF_ROLES, so this never narrows
        // what a reseller can already do.
        if ($isStaff && isset(self::ACTION_PERMISSIONS[$action]) && ! $c->access()->hasPermission(self::ACTION_PERMISSIONS[$action])) {
            return FunctionContext::fail('You do not have permission to do this', 403);
        }

        return match ($action) {
            'list' => self::list($isStaff, $reseller, ! empty($b['trash'])),
            'get' => self::get($b, $isStaff, $reseller),
            'create' => self::create($b, $isStaff, $reseller, $c),
            'update' => self::update($b, $isStaff, $reseller, $c),
            'delete' => self::delete($b, $isStaff, $reseller),
            'publish' => self::setStatus($b, $isStaff, $reseller, 'published'),
            'unpublish' => self::setStatus($b, $isStaff, $reseller, 'draft'),
            'set_products' => self::setProducts($b, $isStaff, $reseller),
            'templates_list' => self::templatesList(),
            'template_get' => self::templateGet($b),
            'create_from_template' => self::createFromTemplate($b, $isStaff, $reseller, $c),
            'duplicate' => self::duplicate($b, $isStaff, $reseller, $c),
            'trash' => self::trash($b, $isStaff, $reseller),
            'restore' => self::restore($b, $isStaff, $reseller),
            'stats' => $isStaff ? self::stats((int) ($b['days'] ?? 30)) : FunctionContext::fail('Not allowed', 403),
            'global_settings_get' => $isStaff ? self::globalSettingsOut() : FunctionContext::fail('Not allowed', 403),
            'global_settings_save' => ($isStaff && $c->access()->isTeamAdmin()) ? self::globalSettingsSave($b) : FunctionContext::fail('Only an admin can change this', 403),
            'ab_test_save' => $isStaff ? self::abTestSave($b) : FunctionContext::fail('Not allowed', 403),
            'ab_test_start' => $isStaff ? self::abTestSetStatus($b, 'running') : FunctionContext::fail('Not allowed', 403),
            'ab_test_stop' => $isStaff ? self::abTestSetStatus($b, 'stopped') : FunctionContext::fail('Not allowed', 403),
            'ab_test_delete' => $isStaff ? self::abTestDelete($b) : FunctionContext::fail('Not allowed', 403),
            'blocks_list' => $isStaff ? self::blocksList() : FunctionContext::fail('Not allowed', 403),
            'block_save' => $isStaff ? self::blockSave($b, $c) : FunctionContext::fail('Not allowed', 403),
            'block_delete' => $isStaff ? self::blockDelete($b) : FunctionContext::fail('Not allowed', 403),
            'revisions' => self::revisions($b, $isStaff, $reseller),
            'revision' => self::revisionGet($b, $isStaff, $reseller),
            'revision_restore' => self::revisionRestore($b, $isStaff, $reseller, $c),
            default => FunctionContext::fail('Invalid action'),
        };
    }

    // ---------------------------------------------------------------- global settings

    private const GLOBAL_DEFAULTS = [
        'sticky_bar_enabled' => false, 'sticky_bar_text' => 'এখনই অর্ডার করুন',
        'auto_pixel_events' => true,
        'whatsapp_number' => '', 'whatsapp_message' => '', 'call_number' => '',
        'show_contact_phone' => true, 'show_contact_desktop' => false,
        'default_share_image' => '', 'default_button_text' => 'এখনই অর্ডার করুন',
    ];

    public static function globalSettings(): array
    {
        $row = DB::table('site_settings')->where('key', 'landing_global')->value('value');
        $saved = is_string($row) ? (json_decode($row, true) ?: []) : (is_array($row) ? $row : []);
        return array_replace(self::GLOBAL_DEFAULTS, $saved);
    }

    private static function globalSettingsOut(): array
    {
        return FunctionContext::ok(['settings' => self::globalSettings()]);
    }

    private static function globalSettingsSave(array $b): array
    {
        $in = is_array($b['settings'] ?? null) ? $b['settings'] : [];
        $s = self::globalSettings();
        $s['sticky_bar_enabled'] = ! empty($in['sticky_bar_enabled']);
        $s['sticky_bar_text'] = self::s($in['sticky_bar_text'] ?? $s['sticky_bar_text'], 40) ?: self::GLOBAL_DEFAULTS['sticky_bar_text'];
        $s['auto_pixel_events'] = array_key_exists('auto_pixel_events', $in) ? (bool) $in['auto_pixel_events'] : $s['auto_pixel_events'];
        $s['whatsapp_number'] = preg_replace('/[^0-9]/', '', self::s($in['whatsapp_number'] ?? $s['whatsapp_number'], 20));
        $s['whatsapp_message'] = self::s($in['whatsapp_message'] ?? $s['whatsapp_message'], 300);
        $s['call_number'] = preg_replace('/[^0-9+]/', '', self::s($in['call_number'] ?? $s['call_number'], 20));
        $s['show_contact_phone'] = array_key_exists('show_contact_phone', $in) ? (bool) $in['show_contact_phone'] : $s['show_contact_phone'];
        $s['show_contact_desktop'] = array_key_exists('show_contact_desktop', $in) ? (bool) $in['show_contact_desktop'] : $s['show_contact_desktop'];
        $s['default_share_image'] = self::s($in['default_share_image'] ?? $s['default_share_image'], 500);
        $s['default_button_text'] = self::s($in['default_button_text'] ?? $s['default_button_text'], 40) ?: self::GLOBAL_DEFAULTS['default_button_text'];
        DB::table('site_settings')->updateOrInsert(['key' => 'landing_global'], ['id' => (string) Str::uuid(), 'key' => 'landing_global', 'value' => json_encode($s), 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);
        return FunctionContext::ok(['settings' => $s]);
    }

    /**
     * Template library (Phase 7.3). Browsing templates needs no premium gate — it's just a
     * catalog of starting points; only *creating a new page* (from a template or blank) is gated
     * by enforceLimit() below, same as the existing `create` action.
     */
    private static function templatesList(): array
    {
        $rows = DB::table('landing_page_templates')->where('is_active', true)->orderBy('sort_order')
            ->get(['id', 'slug', 'name', 'category', 'swatch_color', 'tree']);
        $out = $rows->map(function ($row) {
            // Pull the hero block's real heading/subheading/colors out of the template's own tree so
            // the picker can show a genuine mini-preview instead of a flat swatch + generic icon —
            // no renderer reuse needed (avoids the countdown timer / order-form side effects a live,
            // scaled-down render of the full page would carry), just the real first-block content.
            $tree = json_decode($row->tree ?? '[]', true) ?: [];
            $hero = $tree[0] ?? null;
            $props = (is_array($hero) && ($hero['type'] ?? null) === 'hero') ? ($hero['props'] ?? []) : [];
            $base = (is_array($hero) ? ($hero['style']['base'] ?? []) : []);
            return [
                'id' => $row->id,
                'slug' => $row->slug,
                'name' => $row->name,
                'category' => $row->category,
                'swatch_color' => $row->swatch_color,
                'preview' => [
                    'background' => $base['background'] ?? $row->swatch_color,
                    'color' => $base['color'] ?? '#ffffff',
                    'eyebrow' => self::s($props['eyebrow'] ?? '', 60),
                    'heading' => self::s($props['heading'] ?? '', 80),
                    'subheading' => self::s($props['subheading'] ?? '', 120),
                ],
            ];
        });
        return FunctionContext::ok(['templates' => $out->all()]);
    }

    /** Full tree for one template, for the Templates full-screen preview modal (the catalog row only carries a lightweight summary). */
    private static function templateGet(array $b): array
    {
        $id = self::s($b['id'] ?? null, 40);
        $row = $id !== '' ? DB::table('landing_page_templates')->where('id', $id)->where('is_active', true)->first() : null;
        if (! $row) { return FunctionContext::fail('Template not found', 404); }
        return FunctionContext::ok(['template' => ['id' => $row->id, 'name' => $row->name, 'tree' => json_decode($row->tree ?? '[]', true) ?: []]]);
    }

    /** Clone a page (tree + attached products), same limit/ownership checks as creating a new one. */
    private static function duplicate(array $b, bool $isStaff, ?object $reseller, FunctionContext $c): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller) || $page->deleted_at) { return FunctionContext::fail('Not found', 404); }
        if (! $isStaff) {
            $limitCheck = self::enforceLimit($reseller);
            if ($limitCheck) { return $limitCheck; }
        }
        $title = self::s($b['title'] ?? null, 200) ?: ($page->title.' (copy)');
        $row = Writer::insert('landing_pages', [
            'owner_type' => $page->owner_type, 'owner_reseller_id' => $page->owner_reseller_id,
            'slug' => self::slugify($title), 'title' => $title, 'status' => 'draft',
            'tree' => $page->tree, 'combo_price' => $page->combo_price, 'template_id' => $page->template_id,
            'mode' => $page->mode ?? 'builder', 'custom_html' => $page->custom_html, 'custom_css' => $page->custom_css,
        ]);
        self::saveRevisionIfChanged($row, $c);
        $links = DB::table('landing_page_products')->where('landing_page_id', $page->id)->orderBy('sort_order')->get();
        foreach ($links as $l) {
            DB::table('landing_page_products')->insert([
                'id' => (string) Str::uuid(), 'landing_page_id' => $row['id'], 'product_id' => $l->product_id,
                'quantity' => $l->quantity, 'sort_order' => $l->sort_order, 'display_price' => $l->display_price,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    /** Soft-delete: a trashed page is unpublished (stops serving publicly, same as setStatus('draft') would) and hidden from the default list, but recoverable — see `restore`. */
    private static function trash(array $b, bool $isStaff, ?object $reseller): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $row = Writer::update('landing_pages', ['id' => $page->id], ['deleted_at' => now()->utc()->format('Y-m-d H:i:s.u'), 'status' => 'draft', 'publish_at' => null]);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    private static function restore(array $b, bool $isStaff, ?object $reseller): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $row = Writer::update('landing_pages', ['id' => $page->id], ['deleted_at' => null]);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    /**
     * Create a new landing page whose block tree is a deep COPY of a template's tree, not a
     * reference — editing the resulting page must never mutate the shared template row. Goes
     * through the same title/limit checks as a blank `create`.
     */
    private static function createFromTemplate(array $b, bool $isStaff, ?object $reseller, FunctionContext $c): array
    {
        $templateId = self::s($b['template_id'] ?? null, 40);
        $template = $templateId !== '' ? DB::table('landing_page_templates')->where('id', $templateId)->where('is_active', true)->first() : null;
        if (! $template) { return FunctionContext::fail('Template not found', 404); }
        $title = self::s($b['title'] ?? null, 200);
        if ($title === '') { $title = $template->name; }
        if (! $isStaff) {
            $limitCheck = self::enforceLimit($reseller);
            if ($limitCheck) { return $limitCheck; }
        }
        // json_decode then re-encode (rather than passing the raw column string straight through) is
        // the copy: it guarantees the new row's `tree` is independent PHP/JSON data, not a shared
        // string reference to anything the template could later be re-saved with.
        $treeCopy = json_decode($template->tree ?? '[]', true) ?: [];
        $row = Writer::insert('landing_pages', [
            'owner_type' => $isStaff ? 'admin' : 'reseller',
            'owner_reseller_id' => $isStaff ? null : $reseller->id,
            'slug' => self::slugify($title),
            'title' => $title,
            'status' => 'draft',
            'tree' => json_encode($treeCopy),
            'combo_price' => null,
            'template_id' => $template->id,
        ]);
        self::saveRevisionIfChanged($row, $c);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    /** Reserved slugs that would read oddly or confusingly as `/lp/<slug>` even though this app's routing has no actual top-level collision risk (public pages are always nested under `/lp/`). */
    private const RESERVED_SLUGS = ['admin', 'api', 'login', 'logout', 'register', 'app', 'assets', 'static', 'new', 'edit', 'lp', 'templates', 'performance', 'settings', 'trash', 'null', 'undefined'];

    private static function slugify(string $title): string
    {
        $base = trim(preg_replace('/[^a-z0-9]+/', '-', mb_strtolower($title)), '-') ?: 'page';
        $slug = mb_substr($base, 0, 140);
        $n = 0;
        $taken = fn (string $s) => in_array($s, self::RESERVED_SLUGS, true) || DB::table('landing_pages')->where('slug', $s)->exists();
        while ($taken($n ? "{$slug}-{$n}" : $slug)) { $n++; }
        return $n ? "{$slug}-{$n}" : $slug;
    }

    /** A URL the editor typed: same character set the /lp/ route accepts. */
    private static function cleanSlug(mixed $v): string
    {
        return mb_substr(trim(preg_replace('/[^a-z0-9]+/', '-', mb_strtolower(self::s($v, 200))), '-'), 0, 140);
    }

    /** Live = published, or scheduled and its time has come. Trashed pages are never live. */
    private static function isLive(object $page): bool
    {
        if (! empty($page->deleted_at)) { return false; }
        if ($page->status === 'published') { return true; }
        return $page->status === 'scheduled' && ! empty($page->publish_at) && $page->publish_at <= now()->utc()->format('Y-m-d H:i:s');
    }

    /** Server-side JSON size cap on a page's block tree, independent of/in addition to any client-side limit. */
    private const MAX_TREE_BYTES = 600 * 1024;

    // Zabely parity (ধাপ ৩২+): full custom-HTML mode + page-scoped Custom CSS size guards --
    // generous enough for a whole pasted AI-generated page (Zabely's own custom_html column is
    // mediumText, no app-level cap at all; these caps are this app's own, conservative choice).
    private const MAX_CUSTOM_HTML_BYTES = 400 * 1024;
    private const MAX_CUSTOM_CSS_BYTES = 100 * 1024;
    // 'builder2' = the newer Section-model editor (SectionPageBuilder/SectionPageRenderer on the
    // frontend). It still stores its content in this same `tree` column -- there a `builder`-mode
    // page's `tree` is a plain Block[] array, while a `builder2`-mode page's `tree` is always a
    // `{ v: 2, theme, sections }` object (see sectionModel.ts's `isSectionContent()`). No new column
    // needed: `mode` alone tells every reader which shape to expect.
    private const VALID_MODES = ['builder', 'html', 'builder2'];

    private static function treeTooLarge(mixed $tree): bool
    {
        return strlen(json_encode($tree ?? [])) > self::MAX_TREE_BYTES;
    }

    /** Strips <script> tags and import/@import rules from pasted custom HTML/CSS -- the custom-HTML
     *  mode renders in a sandboxed iframe (sandbox="allow-same-origin" only, no allow-scripts) so
     *  scripts would be inert anyway, but stripping them here keeps the stored content itself inert
     *  even if a future render path were less strict, and matches Zabely's own documented behaviour
     *  ("Imports and scripts are removed when saved"). */
    private static function sanitizeCustomCode(?string $html, ?string $css): array
    {
        $cleanHtml = $html === null ? null : preg_replace('#<script\b[^>]*>.*?</script>#is', '', $html);
        $cleanCss = $css === null ? null : preg_replace(['#@import\s+[^;]+;#i', '#<script\b[^>]*>.*?</script>#is'], '', $css);
        return [$cleanHtml, $cleanCss];
    }

    private static function ownsPage(object $page, bool $isStaff, ?object $reseller): bool
    {
        if ($isStaff) { return true; }
        return $reseller && $page->owner_type === 'reseller' && $page->owner_reseller_id === $reseller->id;
    }

    private static function find(string $id): ?object
    {
        return DB::table('landing_pages')->where('id', $id)->first();
    }

    private static function list(bool $isStaff, ?object $reseller, bool $trash = false): array
    {
        $q = DB::table('landing_pages')->orderByDesc('created_at');
        if ($trash) { $q->whereNotNull('deleted_at'); } else { $q->whereNull('deleted_at'); }
        if (! $isStaff) { $q->where('owner_type', 'reseller')->where('owner_reseller_id', $reseller->id); }
        $pages = $q->get(['id', 'owner_type', 'owner_reseller_id', 'slug', 'title', 'status', 'mode', 'combo_price', 'published_at', 'publish_at', 'deleted_at', 'created_at', 'updated_at', 'views', 'tree']);
        // `v2`: the page was made in the section (Zabely-style) editor, so it opens there even in "paste your own HTML" mode.
        // A scheduled page whose time has passed is shown as published; `publish_at` is sent as UTC.
        $pages = $pages->map(function ($p) { if ($p->status === 'scheduled' && self::isLive($p)) { $p->status = 'published'; } $p->publish_at = self::utcIso($p->publish_at); return $p; });
        $pages = $pages->map(function ($p) { $p->v2 = is_string($p->tree) && preg_match('/^\s*\{\s*"v"\s*:\s*2\b/', $p->tree) === 1; unset($p->tree); return $p; });
        $limit = null;
        if (! $isStaff) {
            $sub = \App\Functions\ManageSubscriptions::current($reseller->id);
            $plan = $sub ? DB::table('reseller_subscription_plans')->where('id', $sub->plan_id)->first() : DB::table('reseller_subscription_plans')->where('slug', 'free')->first();
            // null landing_page_limit means unlimited (the seeded Premium plans); 0 (Free plan) means none.
            $limit = $plan ? $plan->landing_page_limit : 0;
        }
        return FunctionContext::ok(['pages' => $pages->all(), 'is_premium' => $isStaff ? true : \App\Functions\ManageSubscriptions::isPremiumActive($reseller->id), 'landing_page_limit' => $limit, 'count' => $pages->count()]);
    }

    private static function utcIso(?string $v): ?string
    {
        return $v ? str_replace(' ', 'T', substr($v, 0, 19)).'Z' : null;
    }

    private static function get(array $b, bool $isStaff, ?object $reseller): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $products = DB::table('landing_page_products as lpp')->join('products as p', 'p.id', '=', 'lpp.product_id')
            ->where('lpp.landing_page_id', $page->id)->orderBy('lpp.sort_order')
            ->get(['lpp.id as link_id', 'p.id', 'p.name_en', 'p.slug', 'p.price', 'lpp.quantity', 'lpp.sort_order', 'lpp.display_price']);
        // Bugfix (found while wiring the template library): `tree` is a JSON column, so the raw
        // DB::table() row carries it as a JSON-encoded string, not a decoded array. The builder UI
        // expects an array (`data.page.tree.map(...)`) -- returning the raw string here silently set
        // the editor's tree state to a string instead of Block[], corrupting every "edit existing page"
        // load. publicGet() already decoded correctly; get() did not. Fixed to match.
        $page->tree = json_decode($page->tree ?? '[]', true) ?: [];
        $page->theme = json_decode($page->theme ?? 'null', true);
        if ($page->status === 'scheduled' && self::isLive($page)) { $page->status = 'published'; }
        $page->publish_at = self::utcIso($page->publish_at);
        return FunctionContext::ok(['page' => $page, 'products' => $products->all()]);
    }

    private static function create(array $b, bool $isStaff, ?object $reseller, FunctionContext $c): array
    {
        $title = self::s($b['title'] ?? null, 200);
        if ($title === '') { return FunctionContext::fail('Title is required'); }
        if (self::treeTooLarge($b['tree'] ?? [])) { return FunctionContext::fail('Page content is too large'); }
        if (! $isStaff) {
            $limitCheck = self::enforceLimit($reseller);
            if ($limitCheck) { return $limitCheck; }
        }
        $modeIn = $b['mode'] ?? 'builder';
        $mode = in_array($modeIn, self::VALID_MODES, true) ? $modeIn : 'builder';
        [$customHtml, $customCss] = self::sanitizeCustomCode($b['custom_html'] ?? null, $b['custom_css'] ?? null);
        if ($customHtml !== null && strlen($customHtml) > self::MAX_CUSTOM_HTML_BYTES) { return FunctionContext::fail('Custom HTML is too large'); }
        if ($customCss !== null && strlen($customCss) > self::MAX_CUSTOM_CSS_BYTES) { return FunctionContext::fail('Custom CSS is too large'); }
        // An optional URL chosen in the "New page" screen; a taken or reserved one gets a number added.
        $wanted = self::cleanSlug($b['slug'] ?? null);
        $row = Writer::insert('landing_pages', [
            'owner_type' => $isStaff ? 'admin' : 'reseller',
            'owner_reseller_id' => $isStaff ? null : $reseller->id,
            'slug' => self::slugify($wanted !== '' ? $wanted : $title),
            'title' => $title,
            'status' => 'draft',
            'tree' => json_encode($b['tree'] ?? []),
            'theme' => isset($b['theme']) ? json_encode($b['theme']) : null,
            'combo_price' => isset($b['combo_price']) && is_numeric($b['combo_price']) ? (float) $b['combo_price'] : null,
            'seo_title' => self::s($b['seo_title'] ?? null, 200) ?: null,
            'seo_description' => self::s($b['seo_description'] ?? null, 500) ?: null,
            'og_image' => self::s($b['og_image'] ?? null, 500) ?: null,
            'noindex' => ! empty($b['noindex']),
            'mode' => $mode,
            'custom_html' => $customHtml,
            'custom_css' => $customCss,
        ]);
        self::saveRevisionIfChanged($row, $c);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    /** Free plan = 0 landing pages (blocked by the premium check below); a Premium plan's landing_page_limit is null (unlimited, as seeded) or a positive cap. */
    private static function enforceLimit(object $reseller): ?array
    {
        if (! \App\Functions\ManageSubscriptions::isPremiumActive($reseller->id)) {
            return FunctionContext::fail('Building landing pages requires an active Premium subscription. Please upgrade your plan.', 403);
        }
        $sub = \App\Functions\ManageSubscriptions::current($reseller->id);
        $plan = DB::table('reseller_subscription_plans')->where('id', $sub->plan_id)->first();
        $limit = $plan->landing_page_limit ?? null;
        if ($limit !== null) {
            $existing = DB::table('landing_pages')->where('owner_reseller_id', $reseller->id)->whereNull('deleted_at')->count();
            if ($existing >= $limit) {
                return FunctionContext::fail("Your plan allows up to {$limit} landing pages. Please upgrade or remove an existing page.", 403);
            }
        }
        return null;
    }

    private static function update(array $b, bool $isStaff, ?object $reseller, FunctionContext $c): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        if (array_key_exists('tree', $b) && self::treeTooLarge($b['tree'])) { return FunctionContext::fail('Page content is too large'); }
        $changes = [];
        if (array_key_exists('title', $b)) {
            $t = self::s($b['title'], 200);
            if ($t === '') { return FunctionContext::fail('Title is required'); }
            $changes['title'] = $t;
        }
        if (array_key_exists('slug', $b) && self::s($b['slug'], 200) !== $page->slug) {
            $slug = self::cleanSlug($b['slug']);
            if ($slug === '') { return FunctionContext::fail('The URL needs English letters or numbers'); }
            if ($slug !== $page->slug) {
                if (in_array($slug, self::RESERVED_SLUGS, true) || DB::table('landing_pages')->where('slug', $slug)->where('id', '!=', $page->id)->exists()) {
                    return FunctionContext::fail('This URL is already used. Choose another one.');
                }
                $changes['slug'] = $slug;
            }
        }
        if (array_key_exists('tree', $b)) { $changes['tree'] = json_encode($b['tree']); }
        if (array_key_exists('theme', $b)) { $changes['theme'] = $b['theme'] === null ? null : json_encode($b['theme']); }
        if (array_key_exists('combo_price', $b)) {
            $changes['combo_price'] = is_numeric($b['combo_price']) ? (float) $b['combo_price'] : null;
        }
        if (array_key_exists('seo_title', $b)) { $changes['seo_title'] = self::s($b['seo_title'], 200) ?: null; }
        if (array_key_exists('seo_description', $b)) { $changes['seo_description'] = self::s($b['seo_description'], 500) ?: null; }
        if (array_key_exists('og_image', $b)) { $changes['og_image'] = self::s($b['og_image'], 500) ?: null; }
        if (array_key_exists('noindex', $b)) { $changes['noindex'] = ! empty($b['noindex']); }
        if (array_key_exists('mode', $b)) {
            $changes['mode'] = in_array($b['mode'], self::VALID_MODES, true) ? $b['mode'] : 'builder';
        }
        if (array_key_exists('custom_html', $b) || array_key_exists('custom_css', $b)) {
            [$cleanHtml, $cleanCss] = self::sanitizeCustomCode($b['custom_html'] ?? null, $b['custom_css'] ?? null);
            if ($cleanHtml !== null && strlen($cleanHtml) > self::MAX_CUSTOM_HTML_BYTES) { return FunctionContext::fail('Custom HTML is too large'); }
            if ($cleanCss !== null && strlen($cleanCss) > self::MAX_CUSTOM_CSS_BYTES) { return FunctionContext::fail('Custom CSS is too large'); }
            if (array_key_exists('custom_html', $b)) { $changes['custom_html'] = $cleanHtml; }
            if (array_key_exists('custom_css', $b)) { $changes['custom_css'] = $cleanCss; }
        }
        if (! $changes) { return FunctionContext::ok(['success' => true, 'page' => $page]); }
        $row = Writer::update('landing_pages', ['id' => $page->id], $changes);
        self::saveRevisionIfChanged($row, $c);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    private static function setStatus(array $b, bool $isStaff, ?object $reseller, string $status): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        // "Publish later": a future publish_at stores the page as 'scheduled'; it goes live by itself then.
        $publishAt = null;
        if ($status === 'published' && self::s($b['publish_at'] ?? null, 40) !== '') {
            try { $at = \Illuminate\Support\Carbon::parse(self::s($b['publish_at'], 40))->utc(); } catch (\Throwable) { return FunctionContext::fail('That publish time is not valid'); }
            if (! $at->isFuture()) { return FunctionContext::fail('Pick a publish time in the future'); }
            $publishAt = $at->format('Y-m-d H:i:s');
        }
        if ($status === 'published' && $page->owner_type === 'reseller') {
            // Re-check premium at publish time too — a page built while premium stays viewable if it
            // later lapses, but a lapsed reseller cannot (re)publish new/edited pages. See setProducts
            // note below on the conservative choice for already-published pages of a lapsed reseller.
            if (! \App\Functions\ManageSubscriptions::isPremiumActive($reseller->id)) {
                return FunctionContext::fail('Your Premium subscription is not active, so this page cannot be published.', 403);
            }
        }
        $hasProducts = DB::table('landing_page_products')->where('landing_page_id', $page->id)->exists();
        if ($status === 'published' && ! $hasProducts) { return FunctionContext::fail('Attach at least one product before publishing'); }
        $changes = $publishAt !== null
            ? ['status' => 'scheduled', 'publish_at' => $publishAt]
            : ['status' => $status, 'publish_at' => null, 'published_at' => $status === 'published' ? now()->utc()->format('Y-m-d H:i:s.u') : $page->published_at];
        $row = Writer::update('landing_pages', ['id' => $page->id], $changes);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    private static function delete(array $b, bool $isStaff, ?object $reseller): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        DB::table('landing_page_products')->where('landing_page_id', $page->id)->delete();
        DB::table('landing_pages')->where('id', $page->id)->delete();
        return FunctionContext::ok(['success' => true]);
    }

    private static function setProducts(array $b, bool $isStaff, ?object $reseller): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $items = is_array($b['products'] ?? null) ? array_slice($b['products'], 0, 30) : [];
        $ids = array_values(array_unique(array_map(fn ($i) => (string) ($i['product_id'] ?? ''), $items)));
        $valid = $ids ? DB::table('products')->whereIn('id', $ids)->pluck('id')->all() : [];
        DB::transaction(function () use ($page, $items, $valid) {
            DB::table('landing_page_products')->where('landing_page_id', $page->id)->delete();
            foreach ($items as $i => $it) {
                $pid = (string) ($it['product_id'] ?? '');
                if (! in_array($pid, $valid, true)) { continue; }
                DB::table('landing_page_products')->insert([
                    'id' => (string) Str::uuid(), 'landing_page_id' => $page->id, 'product_id' => $pid,
                    'quantity' => max(1, min(999, (int) ($it['quantity'] ?? 1))), 'sort_order' => $i,
                    'display_price' => isset($it['display_price']) && is_numeric($it['display_price']) ? (float) $it['display_price'] : null,
                    'created_at' => now(), 'updated_at' => now(),
                ]);
            }
        });
        return self::get(['id' => $page->id], $isStaff, $reseller);
    }

    /**
     * Public: fetch a published page by slug for rendering. No auth.
     *
     * `public` (not `private`) since Phase 4 added `LandingPageSeoController` (routes/web.php
     * `/lp/{slug}`, server-side meta-tag + bootstrap-data injection for crawlers) which calls this
     * directly to reuse the exact same "is this page actually live" + A/B-variant + public-field-only
     * product projection logic, rather than re-implementing (and risking drifting from) it.
     */
    /** Delivery charges shown on the order form: the same site setting ManageResellers::placeOrder charges. */
    private static function shippingRates(): array
    {
        $raw = DB::table('site_settings')->where('key', 'shipping_rates')->value('value');
        $r = is_string($raw) ? (json_decode($raw, true) ?: []) : (is_array($raw) ? $raw : []);
        return ['inside_dhaka' => (float) ($r['inside_dhaka'] ?? 60), 'outside_dhaka' => (float) ($r['outside_dhaka'] ?? 120)];
    }

    private static function canPreview(object $page, FunctionContext $c): bool
    {
        if (! $c->user) { return false; }
        if ($c->isStaff()) { return $c->access()->hasPermission('landing.view'); }
        $reseller = DB::table('resellers')->where('user_id', $c->user->getKey())->first();
        return $reseller && $reseller->status === 'approved' && self::ownsPage($page, false, $reseller);
    }

    public static function publicGet(array $b, FunctionContext $c): array
    {
        $slug = self::s($b['slug'] ?? null, 150);
        if ($slug === '') { return FunctionContext::fail('Not found', 404); }
        $page = DB::table('landing_pages')->where('slug', $slug)->whereNull('deleted_at')->first();
        if (! $page) { return FunctionContext::fail('Not found', 404); }
        // A page that is not live yet is visible only to the people who can edit it ("View" in the editor).
        $live = self::isLive($page);
        if (! $live && ! self::canPreview($page, $c)) { return FunctionContext::fail('Not found', 404); }
        // A premium reseller's page is paused (treated as not-found publicly) the moment their
        // subscription lapses — the conservative choice: existing orders/links stop working rather
        // than silently keep serving a benefit the reseller no longer pays for. Admin pages are
        // never gated.
        if ($page->owner_type === 'reseller' && ! \App\Functions\ManageSubscriptions::isPremiumActive($page->owner_reseller_id)) {
            return FunctionContext::fail('This page is currently unavailable', 404);
        }
        $v = self::resolveVariant($page, $c, $live ? self::s($b['ab'] ?? null, 10) : 'off');
        $render = $v['page'];
        // Once-per-session view counting (spec requirement): the very first load of a session is
        // either this call itself (API-only client) or LandingPageSeoController's server-render call
        // (bootstrap-embedding client) — either way, exactly one call counts. The frontend passes
        // count_view:false for any same-session re-fetch of a page it has already counted (e.g. a
        // React Query refetch after window refocus), so a reload-heavy visitor isn't counted twice.
        if ($live && ($b['count_view'] ?? true)) { self::trackView($page->id, $v['variant']); }
        $products = DB::table('landing_page_products as lpp')->join('products as p', 'p.id', '=', 'lpp.product_id')
            ->where('lpp.landing_page_id', $render->id)->where('p.is_active', true)->orderBy('lpp.sort_order')
            ->get(['p.id', 'p.name_en', 'p.slug', 'p.price', 'p.compare_price', 'lpp.quantity', 'lpp.display_price']);
        $images = $products->isEmpty() ? collect() : DB::table('product_images')->whereIn('product_id', $products->pluck('id'))->orderBy('sort_order')->get()->groupBy('product_id');
        $variants = $products->isEmpty() ? collect() : DB::table('product_variants as v')
            ->leftJoin('colors as c', 'c.id', '=', 'v.color_id')->leftJoin('sizes as z', 'z.id', '=', 'v.size_id')
            ->whereIn('v.product_id', $products->pluck('id'))->orderBy('v.created_at')
            ->get(['v.id', 'v.product_id', 'v.stock', 'c.name as color', 'c.hex_code as color_hex', 'z.name as size'])->groupBy('product_id');
        $products = $products->map(function ($p) use ($images, $variants) {
            $imgs = $images[$p->id] ?? collect();
            $p->image_url = optional($imgs->first())->image_url;
            $p->images = $imgs->pluck('image_url')->filter()->values()->all();
            $p->variants = ($variants[$p->id] ?? collect())->map(fn ($v) => ['id' => $v->id, 'color' => $v->color, 'color_hex' => $v->color_hex, 'size' => $v->size, 'stock' => (int) $v->stock])->values()->all();
            $p->effective_price = $p->display_price ?? $p->price;
            return $p;
        });
        $g = self::globalSettings();
        // Page identity (id/slug) always stays page A's own — the visited URL never changes — but
        // the rendered content (title/tree/combo_price/SEO fields) comes from whichever variant was
        // assigned.
        $result = FunctionContext::ok(['page' => [
                'id' => $page->id, 'title' => $render->title, 'slug' => $page->slug,
                'tree' => json_decode($render->tree ?? '[]', true), 'combo_price' => $render->combo_price,
                'theme' => json_decode($render->theme ?? 'null', true),
                'seo_title' => $render->seo_title, 'seo_description' => $render->seo_description,
                'og_image' => $render->og_image, 'noindex' => (bool) $render->noindex,
                'mode' => $render->mode ?? 'builder', 'custom_html' => $render->custom_html,
                'custom_css' => $render->custom_css,
                'live' => $live,
            ],
            'products' => $products->values()->all(),
            // Site-wide defaults (sticky order bar, floating WhatsApp/Call buttons, auto pixel events,
            // default share image/button text) applied to every public page — set once in Landing
            // Pages -> Settings & AI rather than per page. LandingPageSeoController reads
            // default_share_image/default_button_text from this same array (via this same function)
            // so the SSR fallback and the client never compute the fallback two different ways.
            'global' => [
                'sticky_bar_enabled' => (bool) $g['sticky_bar_enabled'], 'sticky_bar_text' => $g['sticky_bar_text'],
                'whatsapp_number' => $g['whatsapp_number'], 'whatsapp_message' => $g['whatsapp_message'], 'call_number' => $g['call_number'],
                'show_contact_phone' => (bool) $g['show_contact_phone'], 'show_contact_desktop' => (bool) $g['show_contact_desktop'],
                'auto_pixel_events' => (bool) $g['auto_pixel_events'],
                'default_share_image' => $g['default_share_image'], 'default_button_text' => $g['default_button_text'],
                'shipping_rates' => self::shippingRates(),
            ]]);
        return $v['new_vid'] ? self::withCookie($result, 'ab_vid', $v['new_vid'], 60 * 24 * 365) : $result;
    }

    /** Public: checkout from a published page. Resolves owner (admin => no reseller attribution; reseller => full Phase 4/8 prepaid-balance logic) and reuses ManageResellers::placeOrder. */
    private static function checkout(array $b, FunctionContext $c): array
    {
        $slug = self::s($b['slug'] ?? null, 150);
        $page = DB::table('landing_pages')->where('slug', $slug)->first();
        if (! $page || ! self::isLive($page)) { return FunctionContext::fail('This page is no longer available', 404); }
        $reseller = null;
        if ($page->owner_type === 'reseller') {
            if (! \App\Functions\ManageSubscriptions::isPremiumActive($page->owner_reseller_id)) { return FunctionContext::fail('This page is currently unavailable', 404); }
            $reseller = DB::table('resellers')->where('id', $page->owner_reseller_id)->first();
        }
        $name = self::s($b['customer_name'] ?? null, 120); $addr = self::s($b['customer_address'] ?? null, 500);
        $raw = preg_replace('/\D/', '', self::s($b['customer_phone'] ?? null, 20));
        if ($name === '' || $addr === '') { return FunctionContext::fail('Name and address are required'); }
        if (! preg_match('/^01\d{9}$/', $raw)) { return FunctionContext::fail('Enter a valid 11-digit phone number'); }
        $zone = $b['shipping_zone'] ?? null;
        if (! in_array($zone, ['inside_dhaka', 'outside_dhaka'], true)) { return FunctionContext::fail('Select a delivery area'); }
        // Which content this visitor actually saw (page A itself, or its A/B alternate) decides
        // which product lines/price get ordered — resolved the same deterministic way as publicGet.
        $v = self::resolveVariant($page, $c, self::s($b['ab'] ?? null, 10));
        $source = $v['page'];
        $links = DB::table('landing_page_products')->where('landing_page_id', $source->id)->get();
        if ($links->isEmpty()) { return FunctionContext::fail('This page has no products to order'); }
        $products = DB::table('products')->whereIn('id', $links->pluck('product_id'))->where('is_active', true)->get()->keyBy('id');
        // The visitor can order several sets (1-10) and pick a colour/size for each product; placeOrder
        // checks that a chosen variant belongs to its product and has enough stock.
        $qty = max(1, min(10, (int) ($b['qty'] ?? 1)));
        $chosen = is_array($b['variants'] ?? null) ? $b['variants'] : [];
        $items = []; $sum = 0.0;
        foreach ($links as $l) {
            $p = $products[$l->product_id] ?? null;
            if (! $p) { continue; }
            $price = $l->display_price ?? $p->price;
            $sum += (float) $price * (int) $l->quantity;
            $item = ['product_id' => $p->id, 'quantity' => (int) $l->quantity * $qty];
            $vid = self::s($chosen[$p->id] ?? null, 40);
            if ($vid !== '') { $item['variant_id'] = $vid; }
            $items[] = $item;
        }
        if (! $items) { return FunctionContext::fail('This page has no available products right now'); }
        $sale = ($source->combo_price !== null ? (float) $source->combo_price : $sum) * $qty;
        $result = \App\Functions\ManageResellers::placeOrder($reseller, $name, $addr, $raw, $zone, $items, $sale, ['notes' => self::s($b['notes'] ?? null, 1000) ?: null, 'landing_page_id' => $page->id]);
        // Tag the order with the variant shown, without touching ManageResellers::placeOrder at all
        // (never modify reseller-platform order logic) — a side-channel update on the order it just
        // created, keyed by the order_number it returned. No-op for pages with no A/B test running.
        // Which ad / channel brought the visitor (Zabely parity) — same side-channel update, cleaned by OrderSource.
        if (! empty($result['body']['order_number']) && is_array($b['source'] ?? null)) {
            try { DB::table('orders')->where('order_number', $result['body']['order_number'])->update(\App\Services\OrderSource::fromOrderColumns($b['source'])); } catch (\Throwable) { /* best-effort tagging only */ }
        }
        if ($v['variant'] === 'b' && ! empty($result['body']['order_number'])) {
            try { DB::table('orders')->where('order_number', $result['body']['order_number'])->update(['ab_variant' => 'b']); } catch (\Throwable) { /* best-effort tagging only */ }
        }
        return $v['new_vid'] ? self::withCookie($result, 'ab_vid', $v['new_vid'], 60 * 24 * 365) : $result;
    }

    /** Appends a cookie-to-set to a handler result; FunctionsController applies it to the response. */
    private static function withCookie(array $result, string $name, string $value, int $minutes): array
    {
        $result['cookies'][] = ['name' => $name, 'value' => $value, 'minutes' => $minutes];
        return $result;
    }

    /** Stable per-visitor id for deterministic A/B bucketing — not auth, just a long-lived random cookie. */
    private static function visitorId(FunctionContext $c): array
    {
        $existing = (string) ($c->request->cookie('ab_vid') ?? '');
        if (preg_match('/^[a-f0-9]{32}$/', $existing)) { return [$existing, null]; }
        $vid = bin2hex(random_bytes(16));
        return [$vid, $vid]; // second value non-null => a new cookie needs to be set on the response
    }

    /**
     * Resolves which variant a visitor sees for $page (always page A — the page actually visited).
     * No running A/B test, or an explicit `?ab=off` override => page A itself, variant 'a', no
     * cookie change: the exact pre-existing single-variant behavior, byte for byte. Otherwise, a
     * stable per-visitor cookie is hashed against the test's split to pick a variant deterministically
     * (same visitor, same variant, for as long as the test runs) — never re-randomized per request.
     */
    private static function resolveVariant(object $page, FunctionContext $c, string $abOverride = ''): array
    {
        $test = DB::table('landing_page_ab_tests')->where('page_a_id', $page->id)->where('status', 'running')->first();
        if (! $test || $abOverride === 'off') {
            return ['page' => $page, 'variant' => 'a', 'new_vid' => null];
        }
        [$vid, $newVid] = self::visitorId($c);
        $bucket = hexdec(substr(md5($vid . ':' . $test->id), 0, 8)) % 100;
        if ($bucket >= (int) $test->split_percent) {
            return ['page' => $page, 'variant' => 'a', 'new_vid' => $newVid];
        }
        $pageB = DB::table('landing_pages')->where('id', $test->page_b_id)->whereNull('deleted_at')->first();
        if (! $pageB) { return ['page' => $page, 'variant' => 'a', 'new_vid' => $newVid]; }
        return ['page' => $pageB, 'variant' => 'b', 'new_vid' => $newVid];
    }

    // ---------------------------------------------------------------- A/B testing (admin)

    /** Create or update the A/B test config for page A (page B + traffic split). Does not change status. */
    private static function abTestSave(array $b): array
    {
        $pageA = self::s($b['page_a_id'] ?? null, 40);
        $pageB = self::s($b['page_b_id'] ?? null, 40);
        $split = max(0, min(100, (int) ($b['split_percent'] ?? 50)));
        if ($pageA === '' || $pageB === '' || $pageA === $pageB) { return FunctionContext::fail('Pick two different pages for A and B'); }
        $a = DB::table('landing_pages')->where('id', $pageA)->whereNull('deleted_at')->first();
        $bRow = DB::table('landing_pages')->where('id', $pageB)->whereNull('deleted_at')->first();
        if (! $a || ! $bRow) { return FunctionContext::fail('Page not found', 404); }
        $existing = DB::table('landing_page_ab_tests')->where('page_a_id', $pageA)->first();
        if ($existing) {
            DB::table('landing_page_ab_tests')->where('id', $existing->id)->update(['page_b_id' => $pageB, 'split_percent' => $split, 'updated_at' => now()]);
            $id = $existing->id;
        } else {
            $id = (string) Str::uuid();
            DB::table('landing_page_ab_tests')->insert(['id' => $id, 'page_a_id' => $pageA, 'page_b_id' => $pageB, 'split_percent' => $split, 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()]);
        }
        return FunctionContext::ok(['id' => $id]);
    }

    private static function abTestSetStatus(array $b, string $status): array
    {
        $pageA = self::s($b['page_a_id'] ?? null, 40);
        $test = DB::table('landing_page_ab_tests')->where('page_a_id', $pageA)->first();
        if (! $test) { return FunctionContext::fail('No A/B test configured for this page', 404); }
        $extra = $status === 'running' ? ['started_at' => now()] : ['stopped_at' => now()];
        DB::table('landing_page_ab_tests')->where('id', $test->id)->update(['status' => $status, 'updated_at' => now()] + $extra);
        return FunctionContext::ok(['status' => $status]);
    }

    private static function abTestDelete(array $b): array
    {
        DB::table('landing_page_ab_tests')->where('page_a_id', self::s($b['page_a_id'] ?? null, 40))->delete();
        return FunctionContext::ok(['deleted' => true]);
    }

    /**
     * Lightweight view counter for the Performance page — one lifetime counter on the page row
     * (cheap, no range query needed for "All time") plus one row per page per day so the 7/30/90-day
     * ranges on Performance don't need a full event log. Best-effort: never blocks the visitor's
     * page load if it fails.
     */
    private static function trackView(string $pageId, string $variant = 'a'): void
    {
        $variant = $variant === 'b' ? 'b' : 'a';
        try {
            DB::table('landing_pages')->where('id', $pageId)->increment('views');
            $day = now('Asia/Dhaka')->toDateString();
            $n = DB::table('landing_page_views')->where('page_id', $pageId)->where('day', $day)->where('variant', $variant)->increment('views');
            if (! $n) {
                try {
                    DB::table('landing_page_views')->insert(['id' => (string) Str::uuid(), 'page_id' => $pageId, 'day' => $day, 'variant' => $variant, 'views' => 1, 'created_at' => now(), 'updated_at' => now()]);
                } catch (\Throwable) {
                    // lost the race to another concurrent request inserting the same day's row
                    DB::table('landing_page_views')->where('page_id', $pageId)->where('day', $day)->where('variant', $variant)->increment('views');
                }
            }
        } catch (\Throwable) {
            // best-effort only — a tracking failure must never break the public page.
        }
    }

    /**
     * "Performance": visits, orders and conversion per landing page, plus a per-template rollup.
     * Orders-per-page use orders.landing_page_id (set at checkout — see ManageResellers::placeOrder)
     * rather than Zabely's URL-pattern match against orders.landing_slug: Aziz Bazar's checkout
     * already records the exact page id, so this is a plain, unambiguous join.
     */
    private static function stats(int $days): array
    {
        $days = max(0, min(365, $days));
        $since = $days > 0 ? now('Asia/Dhaka')->subDays($days - 1)->startOfDay() : null;
        $templates = DB::table('landing_page_templates')->pluck('name', 'id');
        $abTests = DB::table('landing_page_ab_tests')->get()->keyBy('page_a_id');

        $pages = [];
        $byTemplate = []; // template_id (or 'custom') => ['name' => ..., 'views' => n, 'orders' => n, 'revenue' => f]
        foreach (DB::table('landing_pages')->orderByDesc('updated_at')->get() as $p) {
            $views = $days > 0
                ? (int) DB::table('landing_page_views')->where('page_id', $p->id)->where('day', '>=', $since->toDateString())->sum('views')
                : (int) $p->views;
            $q = DB::table('orders')->where('landing_page_id', $p->id);
            if ($since) { $q->where('created_at', '>=', $since->copy()->utc()->format('Y-m-d H:i:s')); }
            $all = (clone $q)->whereNotIn('status', ['abandoned'])->count();
            $cancelled = (clone $q)->where('status', 'cancelled')->count();
            $delivered = (clone $q)->whereIn('status', ['delivered', 'partial_delivered'])->count();
            $revenue = (float) (clone $q)->whereNotIn('status', ['abandoned', 'cancelled'])->sum('total');
            $pages[] = [
                'id' => $p->id, 'title' => $p->title, 'slug' => $p->slug, 'live' => self::isLive($p), 'views' => $views,
                'orders' => $all, 'cancelled' => $cancelled, 'delivered' => $delivered, 'revenue' => round($revenue, 2),
                'conversion' => $views > 0 ? round($all / $views * 100, 2) : null,
                'template' => $p->template_id ? ($templates[$p->template_id] ?? null) : null,
                'ab_test' => self::abTestOut($abTests[$p->id] ?? null, $p->id, $since),
            ];
            $key = $p->template_id ?: 'custom';
            if (! isset($byTemplate[$key])) {
                $byTemplate[$key] = ['template_id' => $p->template_id, 'name' => $p->template_id ? ($templates[$p->template_id] ?? 'Unknown template') : 'Custom / blank', 'pages' => 0, 'views' => 0, 'orders' => 0, 'revenue' => 0.0];
            }
            $byTemplate[$key]['pages']++;
            $byTemplate[$key]['views'] += $views;
            $byTemplate[$key]['orders'] += $all;
            $byTemplate[$key]['revenue'] += $revenue;
        }
        foreach ($byTemplate as &$t) {
            $t['revenue'] = round($t['revenue'], 2);
            $t['conversion'] = $t['views'] > 0 ? round($t['orders'] / $t['views'] * 100, 2) : null;
        }
        unset($t);

        return FunctionContext::ok(['days' => $days, 'pages' => $pages, 'by_template' => array_values($byTemplate)]);
    }

    /** Per-variant views/orders/revenue breakdown for the Performance page's A/B column — null when the page has no test configured. */
    private static function abTestOut(?object $test, string $pageId, ?\Illuminate\Support\Carbon $since): ?array
    {
        if (! $test) { return null; }
        $variantStats = function (string $variant) use ($pageId, $since): array {
            $views = $since
                ? (int) DB::table('landing_page_views')->where('page_id', $pageId)->where('variant', $variant)->where('day', '>=', $since->toDateString())->sum('views')
                : (int) DB::table('landing_page_views')->where('page_id', $pageId)->where('variant', $variant)->sum('views');
            $q = DB::table('orders')->where('landing_page_id', $pageId);
            $q = $variant === 'a' ? $q->whereNull('ab_variant') : $q->where('ab_variant', 'b');
            if ($since) { $q->where('created_at', '>=', $since->copy()->utc()->format('Y-m-d H:i:s')); }
            $orders = (clone $q)->whereNotIn('status', ['abandoned'])->count();
            $revenue = (float) (clone $q)->whereNotIn('status', ['abandoned', 'cancelled'])->sum('total');
            return ['views' => $views, 'orders' => $orders, 'revenue' => round($revenue, 2), 'conversion' => $views > 0 ? round($orders / $views * 100, 2) : null];
        };
        $pageB = DB::table('landing_pages')->where('id', $test->page_b_id)->first();
        return [
            'id' => $test->id, 'split_percent' => (int) $test->split_percent, 'status' => $test->status,
            'page_b' => $pageB ? ['id' => $pageB->id, 'title' => $pageB->title, 'slug' => $pageB->slug] : null,
            'a' => $variantStats('a'), 'b' => $variantStats('b'),
        ];
    }

    // ---------------------------------------------------------------- revision history

    private const MAX_REVISIONS_PER_PAGE = 30;

    /**
     * Snapshots the page's current (tree, theme, combo_price) as a new revision, but only if it
     * differs from the most recent one for this page — identical content is never saved twice.
     * $row is the raw post-write DB row (tree/theme still JSON-encoded strings, as Writer returns
     * them), so hashing the raw strings directly is both correct (same canonical JSON that was
     * just persisted) and avoids a redundant decode/re-encode round trip.
     */
    private static function saveRevisionIfChanged(array $row, FunctionContext $c): void
    {
        $tree = $row['tree'] ?? '[]';
        $theme = $row['theme'] ?? '';
        $combo = $row['combo_price'] ?? '';
        $mode = $row['mode'] ?? 'builder';
        $customHtml = $row['custom_html'] ?? '';
        $customCss = $row['custom_css'] ?? '';
        $hash = hash('sha256', $tree.'|'.$theme.'|'.$combo.'|'.$mode.'|'.$customHtml.'|'.$customCss);
        $last = DB::table('landing_page_revisions')->where('page_id', $row['id'])->orderByDesc('created_at')->first();
        if ($last && $last->hash === $hash) { return; }
        Writer::insert('landing_page_revisions', [
            'page_id' => $row['id'], 'title' => $row['title'], 'status' => $row['status'], 'hash' => $hash,
            'content' => json_encode([
                'tree' => json_decode($tree, true) ?: [], 'theme' => $theme !== '' ? json_decode($theme, true) : null, 'combo_price' => $row['combo_price'] ?? null,
                'mode' => $mode, 'custom_html' => $row['custom_html'] ?? null, 'custom_css' => $row['custom_css'] ?? null,
            ]),
            'created_by' => $c->user?->getKey(),
        ]);
        $keepIds = DB::table('landing_page_revisions')->where('page_id', $row['id'])->orderByDesc('created_at')->limit(self::MAX_REVISIONS_PER_PAGE)->pluck('id');
        DB::table('landing_page_revisions')->where('page_id', $row['id'])->whereNotIn('id', $keepIds)->delete();
    }

    private static function revisions(array $b, bool $isStaff, ?object $reseller): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $rows = DB::table('landing_page_revisions')->where('page_id', $page->id)->orderByDesc('created_at')
            ->get(['id', 'title', 'status', 'created_by', 'created_at']);
        return FunctionContext::ok(['revisions' => $rows->all()]);
    }

    private static function revisionGet(array $b, bool $isStaff, ?object $reseller): array
    {
        $rev = DB::table('landing_page_revisions')->where('id', self::s($b['id'] ?? null, 40))->first();
        if (! $rev) { return FunctionContext::fail('Not found', 404); }
        $page = self::find($rev->page_id);
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $rev->content = json_decode($rev->content ?? '{}', true) ?: [];
        return FunctionContext::ok(['revision' => $rev]);
    }

    /** Restores a past revision's content onto the live page (itself becomes a new, current revision — history is never rewritten in place).
     *  Fix (Phase 5): this previously wrote via Writer::update() directly without calling
     *  saveRevisionIfChanged(), so a restore did NOT actually snapshot as a new revision despite this
     *  doc-comment's claim -- a pre-existing bug, found while building the History UI. Now fixed to
     *  snapshot like every other mutating path (create/update), additive-only, no schema change. */
    private static function revisionRestore(array $b, bool $isStaff, ?object $reseller, FunctionContext $c): array
    {
        $rev = DB::table('landing_page_revisions')->where('id', self::s($b['id'] ?? null, 40))->first();
        if (! $rev) { return FunctionContext::fail('Revision not found', 404); }
        $page = self::find($rev->page_id);
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $content = json_decode($rev->content ?? '{}', true) ?: [];
        $row = Writer::update('landing_pages', ['id' => $page->id], [
            'tree' => json_encode($content['tree'] ?? []),
            'theme' => isset($content['theme']) && $content['theme'] !== null ? json_encode($content['theme']) : null,
            'combo_price' => $content['combo_price'] ?? null,
            'mode' => in_array($content['mode'] ?? 'builder', self::VALID_MODES, true) ? $content['mode'] : 'builder',
            'custom_html' => $content['custom_html'] ?? null,
            'custom_css' => $content['custom_css'] ?? null,
        ]);
        self::saveRevisionIfChanged($row, $c);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    // ---------------------------------------------------------------- "My blocks" (reusable saved sections)

    private static function blocksList(): array
    {
        $rows = DB::table('landing_blocks')->orderByDesc('created_at')->get(['id', 'name', 'blocks', 'created_by', 'created_at']);
        $rows = $rows->map(function ($r) { $r->blocks = json_decode($r->blocks ?? '[]', true) ?: []; return $r; });
        return FunctionContext::ok(['blocks' => $rows->values()->all()]);
    }

    private static function blockSave(array $b, FunctionContext $c): array
    {
        $name = self::s($b['name'] ?? null, 150);
        if ($name === '') { return FunctionContext::fail('Name is required'); }
        $blocks = is_array($b['blocks'] ?? null) ? $b['blocks'] : [];
        if (! $blocks) { return FunctionContext::fail('Nothing to save'); }
        if (strlen(json_encode($blocks)) > 150 * 1024) { return FunctionContext::fail('This section is too large to save'); }
        $row = Writer::insert('landing_blocks', ['name' => $name, 'blocks' => json_encode($blocks), 'created_by' => $c->user?->getKey()]);
        $row['blocks'] = json_decode($row['blocks'], true);
        return FunctionContext::ok(['success' => true, 'block' => $row]);
    }

    private static function blockDelete(array $b): array
    {
        DB::table('landing_blocks')->where('id', self::s($b['id'] ?? null, 40))->delete();
        return FunctionContext::ok(['success' => true]);
    }
}
