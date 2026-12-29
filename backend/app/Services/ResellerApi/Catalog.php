<?php

namespace App\Services\ResellerApi;

use App\Support\DescriptionCleaner;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The reseller product catalogue as served to resellers' own websites (API, CSV export, WordPress plugin).
 * "Reseller products" = active products that have a row in product_reseller_prices (same rule as the panel).
 */
final class Catalog
{
    public static function packaging(): float
    {
        return (float) (DB::table('reseller_settings')->value('packaging_cost') ?? 0);
    }

    /** Base query: one row per reseller-enabled, active product. */
    public static function base(): Builder
    {
        return DB::table('product_reseller_prices as prp')
            ->join('products as p', 'p.id', '=', 'prp.product_id')
            ->where('p.is_active', true);
    }

    public static function absUrl(?string $u): ?string
    {
        if ($u === null || $u === '') { return null; }
        if (preg_match('#^(https?:)?//#i', $u) || str_starts_with($u, 'data:')) { return str_starts_with($u, '//') ? 'https:' . $u : $u; }
        return rtrim((string) config('app.url'), '/') . '/' . ltrim($u, '/');
    }

    private static function iso($t): ?string
    {
        if (! $t) { return null; }
        try { return \Carbon\CarbonImmutable::parse($t, 'UTC')->utc()->format('Y-m-d\TH:i:s\Z'); } catch (\Throwable) { return null; }
    }

    private static function num($v): ?float
    {
        return $v === null || $v === '' ? null : round((float) $v, 2);
    }

    private static function text(?string $html): string
    {
        $t = html_entity_decode(strip_tags(preg_replace('#<(br|/p|/li|/h\d)\s*/?>#i', "\n", (string) $html)), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        return trim(preg_replace("/\n{3,}/", "\n\n", preg_replace('/[ \t]+/', ' ', $t)));
    }

    /**
     * Full product objects for the given rows (rows must carry p.* product columns + prp.reseller_price + prp.suggested_selling_price).
     * @param Collection<int,object> $rows
     * @return list<array<string,mixed>>
     */
    public static function present(Collection $rows): array
    {
        if ($rows->isEmpty()) { return []; }
        $ids = $rows->pluck('id')->all();
        $packaging = self::packaging();
        $images = DB::table('product_images')->whereIn('product_id', $ids)->orderBy('sort_order')->get(['product_id', 'image_url', 'alt_text'])->groupBy('product_id');
        $variants = self::variants($ids);
        $cats = DB::table('product_categories as pc')->join('categories as c', 'c.id', '=', 'pc.category_id')->whereIn('pc.product_id', $ids)
            ->get(['pc.product_id', 'c.id', 'c.name_en', 'c.slug', 'c.parent_id'])->groupBy('product_id');
        $brands = DB::table('brands')->whereIn('id', $rows->pluck('brand_id')->filter()->unique()->all())->get(['id', 'name', 'slug'])->keyBy('id');

        return $rows->map(function ($p) use ($images, $variants, $cats, $brands, $packaging) {
            $vs = $variants[$p->id] ?? [];
            $cost = (float) $p->reseller_price;
            // Never pass this shop's name, number or ordering lines on to a reseller's website.
            $desc = DescriptionCleaner::clean($p->description_html ?: $p->description_en) ?: null;
            $name = DescriptionCleaner::cleanName((string) $p->name_en);
            $hl = is_string($p->highlights ?? null) ? (json_decode($p->highlights, true) ?: []) : ($p->highlights ?? []);
            $stock = array_sum(array_column($vs, 'stock'));
            $sku = $p->sku ?: 'AZB-' . strtoupper(substr(str_replace('-', '', $p->id), 0, 8));
            return [
                'id' => $p->id,
                'sku' => $sku,
                'slug' => $p->slug,
                'name' => $name,
                'short_description' => self::text(DescriptionCleaner::clean($p->short_description)) ?: null,
                'description_html' => $desc,
                'description_text' => self::text($desc),
                'highlights' => array_values(array_filter(array_map('strval', is_array($hl) ? $hl : []))),
                'categories' => ($cats[$p->id] ?? collect())->map(fn ($c) => ['id' => $c->id, 'name' => $c->name_en, 'slug' => $c->slug, 'parent_id' => $c->parent_id])->values()->all(),
                'brand' => isset($brands[$p->brand_id ?? '']) ? ['id' => $brands[$p->brand_id]->id, 'name' => $brands[$p->brand_id]->name, 'slug' => $brands[$p->brand_id]->slug] : null,
                'images' => ($images[$p->id] ?? collect())->values()->map(fn ($i, $k) => ['url' => self::absUrl($i->image_url), 'alt' => DescriptionCleaner::cleanName((string) ($i->alt_text ?: $name)), 'position' => $k + 1])->all(),
                'video_url' => $p->video_url ?: null,
                'retail_price' => self::num($p->price),
                'compare_price' => self::num($p->compare_price),
                'your_cost' => round($cost, 2),
                'suggested_price' => self::num($p->suggested_selling_price),
                'min_selling_price' => round($cost + $packaging, 2),
                // A single variant without size/colour is only a stock record: the product is "simple" for shops.
                'has_variants' => count($vs) > 1 || (bool) array_filter($vs, fn ($v) => $v['size'] !== null || $v['color'] !== null),
                'variants' => array_map(fn ($v) => $v + ['sku' => $sku . ($v['sku_suffix'] ? '-' . $v['sku_suffix'] : '-' . strtoupper(substr(str_replace('-', '', $v['id']), 0, 6)))], $vs),
                'total_stock' => count($vs) ? $stock : null,
                'in_stock' => count($vs) ? $stock > 0 : true,
                'updated_at' => self::iso(max((string) $p->updated_at, (string) ($p->prp_updated_at ?? ''))),
            ];
        })->map(function ($x) {
            foreach ($x['variants'] as &$v) { unset($v['sku_suffix']); }
            return $x;
        })->values()->all();
    }

    /** @return array<string,list<array<string,mixed>>> variants keyed by product id */
    public static function variants(array $ids): array
    {
        if (! $ids) { return []; }
        return DB::table('product_variants as v')
            ->leftJoin('sizes as sz', 'sz.id', '=', 'v.size_id')
            ->leftJoin('colors as c', 'c.id', '=', 'v.color_id')
            ->whereIn('v.product_id', $ids)
            ->orderBy('sz.sort_order')->orderBy('c.name')
            ->get(['v.product_id', 'v.id', 'v.stock', 'v.image_url', 'v.sku_suffix', 'sz.name as size', 'c.name as color', 'c.hex_code'])
            ->groupBy('product_id')
            ->map(fn ($g) => $g->map(fn ($v) => [
                'id' => $v->id, 'sku_suffix' => $v->sku_suffix, 'size' => $v->size, 'color' => $v->color, 'color_hex' => $v->hex_code,
                'image' => self::absUrl($v->image_url), 'stock' => max(0, (int) $v->stock), 'in_stock' => (int) $v->stock > 0,
            ])->values()->all())->all();
    }

    /**
     * Find reseller products by the SKUs our exports use (product SKU, and SKU-suffix per size/colour) or by exact name,
     * to match order lines from Shopify / CSV files. @return array{sku: array<string,array>, name: array<string,array>}
     */
    public static function matchIndex(): array
    {
        $rows = self::base()->get(['p.id', 'p.sku', 'p.name_en', 'prp.reseller_price']);
        $vars = self::variants($rows->pluck('id')->all());
        $sku = []; $name = [];
        foreach ($rows as $p) {
            $base = $p->sku ?: 'AZB-' . strtoupper(substr(str_replace('-', '', $p->id), 0, 8));
            $vs = $vars[$p->id] ?? [];
            $one = count($vs) === 1 ? $vs[0]['id'] : null;
            $entry = ['product_id' => $p->id, 'variant_id' => $one, 'name' => $p->name_en, 'cost' => (float) $p->reseller_price, 'needs_variant' => count($vs) > 1];
            $sku[strtoupper($base)] = $entry;
            $name[mb_strtolower(trim($p->name_en))] = $entry;
            foreach ($vs as $v) {
                $vsku = strtoupper($base . ($v['sku_suffix'] ? '-' . $v['sku_suffix'] : '-' . strtoupper(substr(str_replace('-', '', $v['id']), 0, 6))));
                $sku[$vsku] = ['product_id' => $p->id, 'variant_id' => $v['id'], 'name' => $p->name_en . ($v['size'] || $v['color'] ? ' — ' . implode(' / ', array_filter([$v['size'], $v['color']])) : ''), 'cost' => (float) $p->reseller_price, 'needs_variant' => false];
            }
        }
        return ['sku' => $sku, 'name' => $name];
    }

    /** One order line matched to a reseller product (SKU first, then exact product name). */
    public static function matchLine(array $idx, ?string $sku, ?string $name): ?array
    {
        $s = strtoupper(trim((string) $sku));
        if ($s !== '' && isset($idx['sku'][$s])) { return $idx['sku'][$s]; }
        $n = mb_strtolower(trim((string) $name));
        if ($n !== '') {
            if (isset($idx['name'][$n])) { return $idx['name'][$n]; }
            $cut = preg_replace('/\s+[-–—]\s+[^-–—]+$/u', '', $n); // "Shirt - M / Red" → "shirt"
            if ($cut !== $n && isset($idx['name'][$cut])) { return $idx['name'][$cut]; }
        }
        return null;
    }

    /** Columns needed by present(). */
    public static function columns(): array
    {
        return ['p.*', 'prp.reseller_price', 'prp.suggested_selling_price', 'prp.updated_at as prp_updated_at'];
    }

    /**
     * Stock/price items for the given product ids (the /inventory shape). Ids that are not (or no longer)
     * offered to resellers come back as ['product_id' => …, 'available' => false].
     * @return list<array<string,mixed>>
     */
    public static function inventory(array $ids): array
    {
        $ids = array_values(array_unique(array_filter(array_map('strval', $ids))));
        if (! $ids) { return []; }
        $packaging = self::packaging();
        $data = [];
        foreach (array_chunk($ids, 500) as $chunk) {
            $rows = self::base()->whereIn('p.id', $chunk)->get(['p.id', 'p.price', 'p.compare_price', 'prp.reseller_price', 'prp.suggested_selling_price']);
            $vars = self::variants($rows->pluck('id')->all());
            foreach ($rows as $p) {
                $all = $vars[$p->id] ?? [];
                $vs = array_map(fn ($v) => ['id' => $v['id'], 'stock' => $v['stock'], 'in_stock' => $v['in_stock']], $all);
                $stock = $vs ? array_sum(array_column($vs, 'stock')) : null;
                $data[$p->id] = ['product_id' => $p->id, 'available' => true, 'retail_price' => round((float) $p->price, 2),
                    'compare_price' => $p->compare_price !== null ? round((float) $p->compare_price, 2) : null,
                    'your_cost' => round((float) $p->reseller_price, 2), 'suggested_price' => $p->suggested_selling_price !== null ? round((float) $p->suggested_selling_price, 2) : null,
                    'min_selling_price' => round((float) $p->reseller_price + $packaging, 2), 'total_stock' => $stock,
                    'in_stock' => $vs ? $stock > 0 : true, 'variants' => $vs];
            }
        }
        $out = [];
        foreach ($ids as $id) { $out[] = $data[$id] ?? ['product_id' => $id, 'available' => false]; }
        return $out;
    }
}
