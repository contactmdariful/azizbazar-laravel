<?php

namespace App\Http\Controllers;

use App\Functions\ManageSubscriptions;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Phase 9 -- reseller product-sync API. A reseller's own website calls this (its own API key,
 * generated from the reseller dashboard's "API" screen) to pull the exact set of products that
 * are enabled for resellers -- the same `product_reseller_prices` join the in-app Catalog / New
 * Order screens already use (see frontend `useResellerProducts.ts`) -- instead of the reseller
 * re-entering every product by hand on their own site.
 *
 * Auth: `Authorization: Bearer <key>` (or `X-Reseller-Api-Key: <key>`), a key only issued to a
 * reseller with an active Premium subscription (ManageResellers::selfService `api_key_generate`).
 * Premium is re-checked on every call (not just at key-generation time) so a lapsed subscription
 * quietly stops working rather than needing the key itself to be revoked -- same defensive pattern
 * already used for the white-label-courier toggle.
 */
class ResellerProductsApiController extends Controller
{
    public function index(Request $request)
    {
        $key = $this->bearerKey($request);
        if ($key === null) {
            return response()->json(['error' => 'Missing API key. Send it as "Authorization: Bearer <key>".'], 401);
        }

        $row = DB::table('reseller_api_keys')->where('key_hash', hash('sha256', $key))->whereNull('revoked_at')->first();
        if (! $row) {
            return response()->json(['error' => 'Invalid or revoked API key'], 401);
        }
        $reseller = DB::table('resellers')->where('id', $row->reseller_id)->first();
        if (! $reseller || $reseller->status !== 'approved') {
            return response()->json(['error' => 'Reseller account is not active'], 403);
        }
        if (! ManageSubscriptions::isPremiumActive($reseller->id)) {
            return response()->json(['error' => 'An active Premium subscription is required to use the product API'], 403);
        }

        DB::table('reseller_api_keys')->where('id', $row->id)->update(['last_used_at' => now()]);

        $perPage = max(1, min(100, (int) ($request->query('per_page') ?: 50)));
        $page = max(1, (int) ($request->query('page') ?: 1));

        $base = DB::table('product_reseller_prices as prp')
            ->join('products as p', 'p.id', '=', 'prp.product_id')
            ->where('p.is_active', true);

        $total = (clone $base)->count();
        $rows = $base->orderBy('p.name_en')
            ->forPage($page, $perPage)
            ->get(['p.id', 'p.name_en', 'p.description_en', 'p.price', 'prp.reseller_price', 'prp.suggested_selling_price']);

        $ids = $rows->pluck('id')->all();
        $images = DB::table('product_images')->whereIn('product_id', $ids)->orderBy('sort_order')->get(['product_id', 'image_url'])->groupBy('product_id');
        $variants = DB::table('product_variants as v')
            ->leftJoin('sizes as sz', 'sz.id', '=', 'v.size_id')
            ->leftJoin('colors as c', 'c.id', '=', 'v.color_id')
            ->whereIn('v.product_id', $ids)
            ->get(['v.product_id', 'v.id', 'v.stock', 'sz.name as size', 'c.name as color'])
            ->groupBy('product_id');

        $products = $rows->map(function ($p) use ($images, $variants) {
            $vs = ($variants[$p->id] ?? collect())->map(fn ($v) => ['id' => $v->id, 'stock' => (int) $v->stock, 'size' => $v->size, 'color' => $v->color])->values();
            return [
                'id' => $p->id,
                'name' => \App\Support\DescriptionCleaner::cleanName((string) $p->name_en),
                'description' => \App\Support\DescriptionCleaner::clean($p->description_en),
                'retail_price' => (float) $p->price,
                'your_cost' => (float) $p->reseller_price,
                'suggested_selling_price' => $p->suggested_selling_price !== null ? (float) $p->suggested_selling_price : null,
                'images' => ($images[$p->id] ?? collect())->pluck('image_url')->values(),
                'variants' => $vs,
                'total_stock' => $vs->sum('stock'),
            ];
        })->values();

        return response()->json([
            'products' => $products,
            'page' => $page,
            'per_page' => $perPage,
            'total' => $total,
            'total_pages' => (int) ceil($total / $perPage),
        ]);
    }

    private function bearerKey(Request $request): ?string
    {
        $auth = (string) $request->header('Authorization', '');
        if (str_starts_with($auth, 'Bearer ')) {
            return trim(substr($auth, 7)) ?: null;
        }
        $header = (string) $request->header('X-Reseller-Api-Key', '');
        return $header !== '' ? $header : null;
    }
}
