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
    private static function s(mixed $v, int $max = 300): string
    {
        return is_string($v) ? mb_substr(trim($v), 0, $max) : '';
    }

    public static function handle(array $b, FunctionContext $c): array
    {
        $action = $b['action'] ?? $c->request->query('action') ?? $c->request->attributes->get('fn_action');

        // Public, unauthenticated actions.
        if ($action === 'public_get') { return self::publicGet($b); }
        if ($action === 'checkout') { return self::checkout($b); }

        if (! $c->user) { return FunctionContext::fail('Unauthorized', 401); }
        $isStaff = $c->isStaff();
        $reseller = $isStaff ? null : DB::table('resellers')->where('user_id', $c->user->getKey())->first();
        if (! $isStaff && (! $reseller || $reseller->status !== 'approved')) {
            return FunctionContext::fail('Only approved resellers or staff can manage landing pages', 403);
        }

        return match ($action) {
            'list' => self::list($isStaff, $reseller, ! empty($b['trash'])),
            'get' => self::get($b, $isStaff, $reseller),
            'create' => self::create($b, $isStaff, $reseller),
            'update' => self::update($b, $isStaff, $reseller),
            'delete' => self::delete($b, $isStaff, $reseller),
            'publish' => self::setStatus($b, $isStaff, $reseller, 'published'),
            'unpublish' => self::setStatus($b, $isStaff, $reseller, 'draft'),
            'set_products' => self::setProducts($b, $isStaff, $reseller),
            'templates_list' => self::templatesList(),
            'template_get' => self::templateGet($b),
            'create_from_template' => self::createFromTemplate($b, $isStaff, $reseller),
            'duplicate' => self::duplicate($b, $isStaff, $reseller),
            'trash' => self::trash($b, $isStaff, $reseller),
            'restore' => self::restore($b, $isStaff, $reseller),
            'stats' => $isStaff ? self::stats((int) ($b['days'] ?? 30)) : FunctionContext::fail('Not allowed', 403),
            'global_settings_get' => $isStaff ? self::globalSettingsOut() : FunctionContext::fail('Not allowed', 403),
            'global_settings_save' => ($isStaff && $c->access()->isTeamAdmin()) ? self::globalSettingsSave($b) : FunctionContext::fail('Only an admin can change this', 403),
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
    private static function duplicate(array $b, bool $isStaff, ?object $reseller): array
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
        ]);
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
        $row = Writer::update('landing_pages', ['id' => $page->id], ['deleted_at' => now()->utc()->format('Y-m-d H:i:s.u'), 'status' => 'draft']);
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
    private static function createFromTemplate(array $b, bool $isStaff, ?object $reseller): array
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
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    private static function slugify(string $title): string
    {
        $base = trim(preg_replace('/[^a-z0-9]+/', '-', mb_strtolower($title)), '-') ?: 'page';
        $slug = mb_substr($base, 0, 140);
        $n = 0;
        while (DB::table('landing_pages')->where('slug', $n ? "{$slug}-{$n}" : $slug)->exists()) { $n++; }
        return $n ? "{$slug}-{$n}" : $slug;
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
        $pages = $q->get(['id', 'owner_type', 'owner_reseller_id', 'slug', 'title', 'status', 'combo_price', 'published_at', 'deleted_at', 'created_at', 'updated_at']);
        $limit = null;
        if (! $isStaff) {
            $sub = \App\Functions\ManageSubscriptions::current($reseller->id);
            $plan = $sub ? DB::table('reseller_subscription_plans')->where('id', $sub->plan_id)->first() : DB::table('reseller_subscription_plans')->where('slug', 'free')->first();
            // null landing_page_limit means unlimited (the seeded Premium plans); 0 (Free plan) means none.
            $limit = $plan ? $plan->landing_page_limit : 0;
        }
        return FunctionContext::ok(['pages' => $pages->all(), 'is_premium' => $isStaff ? true : \App\Functions\ManageSubscriptions::isPremiumActive($reseller->id), 'landing_page_limit' => $limit, 'count' => $pages->count()]);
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
        return FunctionContext::ok(['page' => $page, 'products' => $products->all()]);
    }

    private static function create(array $b, bool $isStaff, ?object $reseller): array
    {
        $title = self::s($b['title'] ?? null, 200);
        if ($title === '') { return FunctionContext::fail('Title is required'); }
        if (! $isStaff) {
            $limitCheck = self::enforceLimit($reseller);
            if ($limitCheck) { return $limitCheck; }
        }
        $row = Writer::insert('landing_pages', [
            'owner_type' => $isStaff ? 'admin' : 'reseller',
            'owner_reseller_id' => $isStaff ? null : $reseller->id,
            'slug' => self::slugify($title),
            'title' => $title,
            'status' => 'draft',
            'tree' => json_encode($b['tree'] ?? []),
            'combo_price' => isset($b['combo_price']) && is_numeric($b['combo_price']) ? (float) $b['combo_price'] : null,
        ]);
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

    private static function update(array $b, bool $isStaff, ?object $reseller): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
        $changes = [];
        if (array_key_exists('title', $b)) {
            $t = self::s($b['title'], 200);
            if ($t === '') { return FunctionContext::fail('Title is required'); }
            $changes['title'] = $t;
        }
        if (array_key_exists('tree', $b)) { $changes['tree'] = json_encode($b['tree']); }
        if (array_key_exists('combo_price', $b)) {
            $changes['combo_price'] = is_numeric($b['combo_price']) ? (float) $b['combo_price'] : null;
        }
        if (! $changes) { return FunctionContext::ok(['success' => true, 'page' => $page]); }
        $row = Writer::update('landing_pages', ['id' => $page->id], $changes);
        return FunctionContext::ok(['success' => true, 'page' => $row]);
    }

    private static function setStatus(array $b, bool $isStaff, ?object $reseller, string $status): array
    {
        $page = self::find(self::s($b['id'] ?? null, 40));
        if (! $page || ! self::ownsPage($page, $isStaff, $reseller)) { return FunctionContext::fail('Not found', 404); }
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
        $row = Writer::update('landing_pages', ['id' => $page->id], ['status' => $status, 'published_at' => $status === 'published' ? now()->utc()->format('Y-m-d H:i:s.u') : $page->published_at]);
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

    /** Public: fetch a published page by slug for rendering. No auth. */
    private static function publicGet(array $b): array
    {
        $slug = self::s($b['slug'] ?? null, 150);
        if ($slug === '') { return FunctionContext::fail('Not found', 404); }
        $page = DB::table('landing_pages')->where('slug', $slug)->where('status', 'published')->whereNull('deleted_at')->first();
        if (! $page) { return FunctionContext::fail('Not found', 404); }
        // A premium reseller's page is paused (treated as not-found publicly) the moment their
        // subscription lapses — the conservative choice: existing orders/links stop working rather
        // than silently keep serving a benefit the reseller no longer pays for. Admin pages are
        // never gated.
        if ($page->owner_type === 'reseller' && ! \App\Functions\ManageSubscriptions::isPremiumActive($page->owner_reseller_id)) {
            return FunctionContext::fail('This page is currently unavailable', 404);
        }
        self::trackView($page->id);
        $products = DB::table('landing_page_products as lpp')->join('products as p', 'p.id', '=', 'lpp.product_id')
            ->where('lpp.landing_page_id', $page->id)->where('p.is_active', true)->orderBy('lpp.sort_order')
            ->get(['p.id', 'p.name_en', 'p.slug', 'p.price', 'p.compare_price', 'lpp.quantity', 'lpp.display_price']);
        $images = $products->isEmpty() ? collect() : DB::table('product_images')->whereIn('product_id', $products->pluck('id'))->orderBy('sort_order')->get()->groupBy('product_id');
        $products = $products->map(function ($p) use ($images) {
            $p->image_url = optional(($images[$p->id] ?? collect())->first())->image_url;
            $p->effective_price = $p->display_price ?? $p->price;
            return $p;
        });
        $g = self::globalSettings();
        return FunctionContext::ok(['page' => ['id' => $page->id, 'title' => $page->title, 'slug' => $page->slug, 'tree' => json_decode($page->tree ?? '[]', true), 'combo_price' => $page->combo_price],
            'products' => $products->values()->all(),
            // Site-wide defaults (sticky order bar, floating WhatsApp/Call buttons) applied to every
            // public page — set once in Landing Pages -> Settings & AI rather than per page.
            'global' => [
                'sticky_bar_enabled' => (bool) $g['sticky_bar_enabled'], 'sticky_bar_text' => $g['sticky_bar_text'],
                'whatsapp_number' => $g['whatsapp_number'], 'whatsapp_message' => $g['whatsapp_message'], 'call_number' => $g['call_number'],
                'show_contact_phone' => (bool) $g['show_contact_phone'], 'show_contact_desktop' => (bool) $g['show_contact_desktop'],
            ]]);
    }

    /** Public: checkout from a published page. Resolves owner (admin => no reseller attribution; reseller => full Phase 4/8 prepaid-balance logic) and reuses ManageResellers::placeOrder. */
    private static function checkout(array $b): array
    {
        $slug = self::s($b['slug'] ?? null, 150);
        $page = DB::table('landing_pages')->where('slug', $slug)->where('status', 'published')->first();
        if (! $page) { return FunctionContext::fail('This page is no longer available', 404); }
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
        $links = DB::table('landing_page_products')->where('landing_page_id', $page->id)->get();
        if ($links->isEmpty()) { return FunctionContext::fail('This page has no products to order'); }
        $products = DB::table('products')->whereIn('id', $links->pluck('product_id'))->where('is_active', true)->get()->keyBy('id');
        $items = []; $sum = 0.0;
        foreach ($links as $l) {
            $p = $products[$l->product_id] ?? null;
            if (! $p) { continue; }
            $price = $l->display_price ?? $p->price;
            $sum += (float) $price * (int) $l->quantity;
            $items[] = ['product_id' => $p->id, 'quantity' => (int) $l->quantity];
        }
        if (! $items) { return FunctionContext::fail('This page has no available products right now'); }
        $sale = $page->combo_price !== null ? (float) $page->combo_price : $sum;
        return \App\Functions\ManageResellers::placeOrder($reseller, $name, $addr, $raw, $zone, $items, $sale, ['notes' => self::s($b['notes'] ?? null, 1000) ?: null, 'landing_page_id' => $page->id]);
    }

    /**
     * Lightweight view counter for the Performance page — one lifetime counter on the page row
     * (cheap, no range query needed for "All time") plus one row per page per day so the 7/30/90-day
     * ranges on Performance don't need a full event log. Best-effort: never blocks the visitor's
     * page load if it fails.
     */
    private static function trackView(string $pageId): void
    {
        try {
            DB::table('landing_pages')->where('id', $pageId)->increment('views');
            $day = now('Asia/Dhaka')->toDateString();
            $n = DB::table('landing_page_views')->where('page_id', $pageId)->where('day', $day)->increment('views');
            if (! $n) {
                try {
                    DB::table('landing_page_views')->insert(['id' => (string) Str::uuid(), 'page_id' => $pageId, 'day' => $day, 'views' => 1, 'created_at' => now(), 'updated_at' => now()]);
                } catch (\Throwable) {
                    // lost the race to another concurrent request inserting the same day's row
                    DB::table('landing_page_views')->where('page_id', $pageId)->where('day', $day)->increment('views');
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
                'id' => $p->id, 'title' => $p->title, 'slug' => $p->slug, 'live' => $p->status === 'published', 'views' => $views,
                'orders' => $all, 'cancelled' => $cancelled, 'delivered' => $delivered, 'revenue' => round($revenue, 2),
                'conversion' => $views > 0 ? round($all / $views * 100, 2) : null,
                'template' => $p->template_id ? ($templates[$p->template_id] ?? null) : null,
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
}
