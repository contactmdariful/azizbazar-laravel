<?php

namespace App\Services\ResellerApi;

use Illuminate\Support\Facades\DB;

/**
 * Finds what changed in the reseller catalogue since the last run (every minute, from the scheduler):
 * new products, removed products, stock/price changes and content changes. Keeps one fingerprint per
 * product in reseller_product_state, which also makes the API's `updated_since` exact (stock changes made
 * by orders do not touch products.updated_at).
 */
final class ProductWatch
{
    /** Fingerprint of what a shop shows as stock and price. */
    public static function invSig(array $p): string
    {
        return hash('sha256', json_encode([$p['retail_price'], $p['compare_price'], $p['your_cost'], $p['suggested_price'], $p['min_selling_price'], $p['in_stock'],
            array_map(fn ($v) => [$v['id'], $v['stock']], $p['variants'])]));
    }

    /** Fingerprint of the product page content (title, text, photos, categories, variant structure). */
    public static function contentSig(array $p): string
    {
        $path = fn (?string $u) => $u === null ? null : preg_replace('#^https?://[^/]+#i', '', $u); // independent of the site address
        return hash('sha256', json_encode([$p['name'], $p['slug'], $p['sku'], $p['short_description'], $p['description_html'], $p['highlights'], $p['video_url'],
            array_map($path, array_column($p['images'], 'url')), array_column($p['categories'], 'id'), $p['brand']['id'] ?? null, $p['has_variants'],
            array_map(fn ($v) => [$v['id'], $v['size'], $v['color'], $path($v['image'])], $p['variants'])], JSON_UNESCAPED_UNICODE));
    }

    /** @return array{created: list<string>, updated: list<string>, inventory: list<string>, removed: list<string>, baseline: bool} */
    public static function scan(): array
    {
        $out = ['created' => [], 'updated' => [], 'inventory' => [], 'removed' => [], 'baseline' => false];
        $state = DB::table('reseller_product_state')->get()->keyBy('product_id');
        $first = $state->isEmpty();
        $out['baseline'] = $first;
        $now = now()->format('Y-m-d H:i:s.u');
        $seen = [];
        Catalog::base()->select(Catalog::columns())->orderBy('p.id')->chunk(300, function ($rows) use (&$out, &$seen, $state, $first, $now) {
            foreach (Catalog::present($rows) as $p) {
                $seen[$p['id']] = true;
                $inv = self::invSig($p); $con = self::contentSig($p);
                $prev = $state[$p['id']] ?? null;
                if (! $prev) {
                    DB::table('reseller_product_state')->insert(['product_id' => $p['id'], 'available' => true, 'inv_sig' => $inv, 'content_sig' => $con,
                        'inv_changed_at' => $now, 'content_changed_at' => $now, 'created_at' => $now]);
                    if (! $first) { $out['created'][] = $p['id']; }
                    continue;
                }
                $upd = [];
                if (! $prev->available) {
                    $upd = ['available' => true, 'inv_sig' => $inv, 'content_sig' => $con, 'inv_changed_at' => $now, 'content_changed_at' => $now];
                    $out['created'][] = $p['id']; // offered again
                } else {
                    if ($prev->inv_sig !== $inv) { $upd += ['inv_sig' => $inv, 'inv_changed_at' => $now]; $out['inventory'][] = $p['id']; }
                    if ($prev->content_sig !== $con) { $upd += ['content_sig' => $con, 'content_changed_at' => $now]; $out['updated'][] = $p['id']; }
                }
                if ($upd) { DB::table('reseller_product_state')->where('product_id', $p['id'])->update($upd); }
            }
        });
        foreach ($state as $id => $row) {
            if ($row->available && ! isset($seen[$id])) {
                DB::table('reseller_product_state')->where('product_id', $id)->update(['available' => false, 'inv_changed_at' => $now, 'content_changed_at' => $now]);
                $out['removed'][] = $id;
            }
        }
        return $out;
    }
}
