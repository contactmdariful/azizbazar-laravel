<?php

namespace App\Services;

use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Support\Facades\DB;

/**
 * Bumps storefront_revision.rev after a request that changed public shop data (products, prices, stock,
 * banners, menus, pages, settings …). Open shop tabs compare the number and refetch, so customers never
 * see an old price or stock from their browser cache.
 */
final class StorefrontRevision
{
    private const PUBLIC_TABLES = [
        'announcement_bar', 'banners', 'brands', 'categories', 'colors', 'footer_links', 'footer_settings',
        'homepage_sections', 'landing_blocks', 'landing_page_products', 'landing_pages', 'manual_payment_methods',
        'menu_items', 'menus', 'product_categories', 'product_images', 'product_reviews', 'product_sizes',
        'product_specifications', 'product_variants', 'products', 'purchase_notification_entries',
        'purchase_notification_settings', 'site_settings', 'sizes', 'static_pages', 'theme_settings',
    ];

    /** Settings rows the server rewrites by itself; they change nothing a visitor sees. */
    private const INTERNAL_SETTINGS = ['bdcourier_limit_state', 'courier_rating_state', 'vapid_keys', 'landing_ai', 'tracking_secrets'];

    private static bool $dirty = false;

    public static function observe(QueryExecuted $q): void
    {
        if (self::$dirty || ! preg_match('/^\s*(?:insert\s+(?:ignore\s+|or\s+\w+\s+)?into|update|delete\s+from)\s+[`"]?(\w+)/i', $q->sql, $m)) {
            return;
        }
        if (! in_array($m[1], self::PUBLIC_TABLES, true)) {
            return;
        }
        // A landing page view counter is not a content change.
        if ($m[1] === 'landing_pages' && preg_match('/[`"]views[`"]\s*=\s*[`"]views[`"]\s*\+/', $q->sql)) {
            return;
        }
        if ($m[1] === 'site_settings' && array_intersect(self::INTERNAL_SETTINGS, array_filter($q->bindings, 'is_string'))) {
            return;
        }
        self::$dirty = true;
    }

    /** Write the new number once, after the request's own work (and transactions) are done. */
    public static function flush(): void
    {
        if (! self::$dirty || DB::transactionLevel() > 0 && ! app()->runningUnitTests()) {
            return;
        }
        self::$dirty = false;
        try {
            DB::table('storefront_revision')->where('id', 1)->update(['rev' => DB::raw('rev + 1'), 'updated_at' => now('UTC')->format('Y-m-d H:i:s')]);
        } catch (\Throwable $e) {
            report($e); // the shop still refreshes on its own cache timeout
        }
    }
}
