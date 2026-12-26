<?php

namespace App\Domain\Rpc;

use App\Domain\Ctx;
use App\Domain\DomainException;
use Illuminate\Support\Facades\DB;

/** Product RPCs from Zabely's admin (same names and JSON). */
final class ProductRpc
{
    /** Purchase cost and packaging/other cost per piece — staff only. */
    public static function staff_product_costs(array $a): mixed
    {
        if (! Ctx::access()->isStaff()) { throw new DomainException('not authorized', '42501'); }
        $ids = $a['_product_ids'] ?? null;
        $num = function ($v) { if ($v === null) { return null; } $f = (float) $v; return $f == (int) $f ? (int) $f : $f; };
        return DB::table('products')->when(is_array($ids), fn ($q) => $q->whereIn('id', array_values(array_filter($ids, 'is_string'))))
            ->get(['id', 'cost_price', 'extra_cost'])
            ->map(fn ($p) => ['product_id' => $p->id, 'cost_price' => $num($p->cost_price), 'extra_cost' => $num($p->extra_cost)])->all();
    }
}
