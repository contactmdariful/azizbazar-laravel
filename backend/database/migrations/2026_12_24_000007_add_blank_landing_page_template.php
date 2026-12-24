<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

// Zabely parity: the New Page template grid has an explicit "Blank" card as its LAST entry --
// "Start from an empty page with just the order form." (verified live on zabely.com/admin,
// frontend/src/lib/lp/presets.ts:296 in the read-only reference clone: `BLANK_TEMPLATE = {
// key: 'blank', name: 'Blank', description: '...', build: () => [orderSection(), footer()] }`).
//
// Aziz Bazar's template grid had no equivalent -- "starting from scratch" only existed as a
// separate "খালি পেজ" quick button outside the grid, and that path created a page with an EMPTY
// tree ([]), which the builder (LandingPageBuilder.tsx useEffect) then silently replaced with the
// 6-block defaultTree() starter kit (hero/productcard/price/countdown/trustbadges/orderform) --
// never actually blank, unlike Zabely's genuinely minimal starting point.
//
// This migration seeds a real 'blank' row in landing_page_templates so it goes through the exact
// same create_from_template deep-copy path as every other template (no special-casing needed in
// the picker, preview modal, or builder). Its tree is a single `orderform` block -- in Aziz
// Bazar's schema the order-form block already renders its own heading ("অর্ডার করুন"), the full
// price/shipping/total breakdown, and the checkout fields, so one `orderform` block IS "just the
// order form", matching Zabely's intent exactly in Aziz Bazar's own block vocabulary.
//
// Idempotent by slug, same pattern as 2026_12_24_000003_reseed_landing_page_templates_idempotent.
return new class extends Migration
{
    public function up(): void
    {
        if (DB::table('landing_page_templates')->where('slug', 'blank')->exists()) {
            return;
        }

        $maxSort = (int) (DB::table('landing_page_templates')->max('sort_order') ?? -1);
        $now = now();

        DB::table('landing_page_templates')->insert([
            'id' => (string) Str::uuid(),
            'slug' => 'blank',
            'name' => 'Blank',
            'category' => 'Blank',
            'swatch_color' => '#64748b',
            'tree' => json_encode([
                [
                    'id' => 'blank-orderform',
                    'type' => 'orderform',
                    'props' => (object) [],
                    'style' => ['base' => ['textAlign' => 'center']],
                ],
            ]),
            'is_active' => true,
            // +1000 rather than +1: guarantees this stays the LAST card in the grid even if a
            // future migration appends more named templates without recomputing this offset.
            'sort_order' => $maxSort + 1000,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function down(): void
    {
        DB::table('landing_page_templates')->where('slug', 'blank')->delete();
    }
};
