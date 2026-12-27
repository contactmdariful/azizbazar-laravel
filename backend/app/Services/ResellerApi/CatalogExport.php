<?php

namespace App\Services\ResellerApi;

/**
 * The reseller catalogue as import files for shop platforms, so a reseller without a developer can load
 * every product (title, description, photos, variants, stock, price) in one upload:
 *  - Shopify: Products → Import (Shopify product CSV format)
 *  - WooCommerce: Products → Import (WooCommerce product CSV importer format)
 */
final class CatalogExport
{
    public const PRICING = ['suggested', 'retail', 'markup_percent', 'markup_fixed'];

    /** Selling price for the reseller's shop, never below the minimum Aziz Bazar accepts (cost + packaging). */
    public static function price(array $p, string $rule, float $value): float
    {
        $price = match ($rule) {
            'retail' => (float) $p['retail_price'],
            'markup_percent' => $p['your_cost'] * (1 + $value / 100),
            'markup_fixed' => $p['your_cost'] + $value,
            default => (float) ($p['suggested_price'] ?? $p['retail_price']),
        };
        return (float) ceil(max($price, $p['min_selling_price']));
    }

    /** @return list<array<string,mixed>> every reseller product, fully presented */
    public static function products(): array
    {
        $out = [];
        Catalog::base()->orderBy('p.name_en')->select(Catalog::columns())->chunk(200, function ($rows) use (&$out) {
            array_push($out, ...Catalog::present($rows));
        });
        return $out;
    }

    private static function csv(array $header, array $rows): string
    {
        $h = fopen('php://temp', 'r+');
        fwrite($h, "\xEF\xBB\xBF"); // UTF-8 BOM so Bangla opens correctly in Excel
        fputcsv($h, $header, ',', '"', '');
        foreach ($rows as $r) {
            fputcsv($h, array_map(fn ($c) => array_key_exists($c, $r) ? (is_bool($r[$c]) ? ($r[$c] ? 'TRUE' : 'FALSE') : (string) $r[$c]) : '', $header), ',', '"', '');
        }
        rewind($h);
        $s = stream_get_contents($h);
        fclose($h);
        return $s;
    }

    private static function realImages(array $p): array
    {
        return array_values(array_filter($p['images'], fn ($i) => $i['url'] && ! str_starts_with($i['url'], 'data:')));
    }

    public static function shopify(string $rule = 'suggested', float $value = 0, string $vendor = ''): string
    {
        $header = ['Handle', 'Title', 'Body (HTML)', 'Vendor', 'Product Category', 'Type', 'Tags', 'Published', 'Option1 Name', 'Option1 Value', 'Option2 Name', 'Option2 Value',
            'Variant SKU', 'Variant Grams', 'Variant Inventory Tracker', 'Variant Inventory Qty', 'Variant Inventory Policy', 'Variant Fulfillment Service', 'Variant Price',
            'Variant Compare At Price', 'Variant Requires Shipping', 'Variant Taxable', 'Image Src', 'Image Position', 'Image Alt Text', 'Variant Image', 'SEO Title', 'SEO Description', 'Status'];
        $rows = [];
        foreach (self::products() as $p) {
            $handle = ($p['slug'] ?: 'product') . '-' . strtolower(substr(str_replace('-', '', $p['id']), 0, 6));
            $price = self::price($p, $rule, $value);
            $compare = $p['compare_price'] && $p['compare_price'] > $price ? $p['compare_price'] : '';
            $imgs = self::realImages($p);
            $type = $p['categories'][0]['name'] ?? '';
            $tags = implode(', ', array_merge(array_column($p['categories'], 'name'), ['Aziz Bazar']));
            $vs = $p['has_variants'] ? $p['variants'] : [];
            $tracked = $p['total_stock'] !== null;
            $o1 = $vs && count(array_filter(array_column($vs, 'size'))) ? 'Size' : ($vs ? 'Color' : 'Title');
            $o2 = $o1 === 'Size' && count(array_filter(array_column($vs, 'color'))) ? 'Color' : '';
            $lines = $vs ?: [['sku' => $p['sku'], 'size' => null, 'color' => null, 'stock' => $p['total_stock'], 'image' => null]];
            foreach ($lines as $i => $v) {
                $r = ['Handle' => $handle, 'Option1 Name' => $i === 0 ? $o1 : '', 'Option2 Name' => $i === 0 ? $o2 : '',
                    'Option1 Value' => $o1 === 'Size' ? ($v['size'] ?: 'Standard') : ($o1 === 'Color' ? ($v['color'] ?: 'Standard') : 'Default Title'),
                    'Option2 Value' => $o2 ? ($v['color'] ?: 'Standard') : '',
                    'Variant SKU' => $v['sku'], 'Variant Grams' => '', 'Variant Inventory Tracker' => $tracked ? 'shopify' : '', 'Variant Inventory Qty' => $tracked ? (int) $v['stock'] : '',
                    'Variant Inventory Policy' => 'deny', 'Variant Fulfillment Service' => 'manual', 'Variant Price' => $price, 'Variant Compare At Price' => $compare,
                    'Variant Requires Shipping' => true, 'Variant Taxable' => false, 'Variant Image' => $v['image'] && ! str_starts_with($v['image'], 'data:') ? $v['image'] : ''];
                if ($i === 0) {
                    $r += ['Title' => $p['name'], 'Body (HTML)' => $p['description_html'] ?? '', 'Vendor' => $vendor ?: ($p['brand']['name'] ?? 'Aziz Bazar'), 'Type' => $type, 'Tags' => $tags,
                        'Published' => true, 'SEO Title' => $p['name'], 'SEO Description' => mb_substr($p['short_description'] ?: $p['description_text'], 0, 320), 'Status' => 'active'];
                }
                if (isset($imgs[$i])) { $r += ['Image Src' => $imgs[$i]['url'], 'Image Position' => $i + 1, 'Image Alt Text' => $imgs[$i]['alt']]; }
                $rows[] = $r;
            }
            for ($i = count($lines); $i < count($imgs); $i++) {
                $rows[] = ['Handle' => $handle, 'Image Src' => $imgs[$i]['url'], 'Image Position' => $i + 1, 'Image Alt Text' => $imgs[$i]['alt']];
            }
        }
        return self::csv($header, $rows);
    }

    public static function woocommerce(string $rule = 'suggested', float $value = 0): string
    {
        $header = ['Type', 'SKU', 'Name', 'Published', 'Is featured?', 'Visibility in catalog', 'Short description', 'Description', 'Tax status', 'In stock?', 'Stock', 'Manage stock?',
            'Backorders allowed?', 'Sale price', 'Regular price', 'Categories', 'Tags', 'Images', 'Parent', 'Attribute 1 name', 'Attribute 1 value(s)', 'Attribute 1 visible', 'Attribute 1 global',
            'Attribute 2 name', 'Attribute 2 value(s)', 'Attribute 2 visible', 'Attribute 2 global', 'Meta: _azb_product_id', 'Meta: _azb_variant_id'];
        $rows = [];
        foreach (self::products() as $p) {
            $price = self::price($p, $rule, $value);
            $regular = $p['compare_price'] && $p['compare_price'] > $price ? $p['compare_price'] : $price;
            $sale = $regular > $price ? $price : '';
            $cats = implode(', ', array_map(fn ($c) => str_replace(',', ' ', $c['name']), $p['categories']));
            $imgs = implode(', ', array_column(self::realImages($p), 'url'));
            $vs = $p['has_variants'] ? $p['variants'] : [];
            $sizes = array_values(array_unique(array_filter(array_column($vs, 'size'))));
            $colors = array_values(array_unique(array_filter(array_column($vs, 'color'))));
            $base = ['SKU' => $p['sku'], 'Name' => $p['name'], 'Published' => 1, 'Is featured?' => 0, 'Visibility in catalog' => 'visible', 'Short description' => $p['short_description'] ?? '',
                'Description' => $p['description_html'] ?? '', 'Tax status' => 'none', 'Categories' => $cats, 'Tags' => 'Aziz Bazar', 'Images' => $imgs, 'Meta: _azb_product_id' => $p['id']];
            if (! $vs) {
                $tracked = $p['total_stock'] !== null;
                $rows[] = $base + ['Type' => 'simple', 'In stock?' => $p['in_stock'] ? 1 : 0, 'Stock' => $tracked ? (int) $p['total_stock'] : '', 'Manage stock?' => $tracked ? 1 : 0,
                    'Backorders allowed?' => 0, 'Regular price' => $regular, 'Sale price' => $sale];
                continue;
            }
            $attrs = [];
            if ($sizes) { $attrs[] = ['Size', $sizes, 'size']; }
            if ($colors) { $attrs[] = ['Color', $colors, 'color']; }
            $parent = $base + ['Type' => 'variable', 'In stock?' => $p['in_stock'] ? 1 : 0, 'Manage stock?' => 0, 'Backorders allowed?' => 0];
            foreach ($attrs as $k => [$n, $vals]) {
                $parent += ['Attribute ' . ($k + 1) . ' name' => $n, 'Attribute ' . ($k + 1) . ' value(s)' => implode(', ', $vals), 'Attribute ' . ($k + 1) . ' visible' => 1, 'Attribute ' . ($k + 1) . ' global' => 0];
            }
            $rows[] = $parent;
            foreach ($vs as $v) {
                $r = ['Type' => 'variation', 'SKU' => $v['sku'], 'Name' => $p['name'] . ' - ' . implode(', ', array_filter([$v['size'], $v['color']])), 'Published' => 1,
                    'Tax status' => 'none', 'In stock?' => $v['in_stock'] ? 1 : 0, 'Stock' => (int) $v['stock'], 'Manage stock?' => 1, 'Backorders allowed?' => 0,
                    'Regular price' => $regular, 'Sale price' => $sale, 'Parent' => $p['sku'], 'Images' => $v['image'] && ! str_starts_with($v['image'], 'data:') ? $v['image'] : '',
                    'Meta: _azb_product_id' => $p['id'], 'Meta: _azb_variant_id' => $v['id']];
                foreach ($attrs as $k => [$n, , $key]) {
                    $r += ['Attribute ' . ($k + 1) . ' name' => $n, 'Attribute ' . ($k + 1) . ' value(s)' => $v[$key] ?? '', 'Attribute ' . ($k + 1) . ' visible' => '', 'Attribute ' . ($k + 1) . ' global' => 0];
                }
                $rows[] = $r;
            }
        }
        return self::csv($header, $rows);
    }
}
