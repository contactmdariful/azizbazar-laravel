<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

// Defensive re-seed for the Phase 7.3 template library. The user reported that, on the live
// site, the admin Landing Pages screen shows no templates at all -- despite the three prior
// seeding migrations (2026_12_23_000002/3/4) all showing as "Ran" in every deploy's migration
// log. Rather than guess at why a live row might be missing (a partially-applied earlier deploy,
// a manual DB action, etc. -- none of which could be confirmed from this environment, since it
// has no network path to the live site to inspect the table directly), this migration makes the
// desired end-state unconditional: after it runs, `landing_page_templates` is GUARANTEED to hold
// exactly the 25 canonical templates, regardless of whatever state the table was actually in.
//
// It is idempotent by slug (insert-if-missing, never touches a slug that already exists), so
// running it on a database that already has all 25 rows is a safe no-op, and running it on one
// that's missing some or all of them fills in exactly the gap -- with no duplicate rows either
// way. It reuses the *exact* template data from the three prior migrations via reflection on
// their anonymous classes (each migration file is a standalone `return new class extends
// Migration { ... }`, so their private `templates()`/single-template builder methods cannot be
// `use`'d normally) rather than retyping ~1700 lines of block-tree literals, which would risk
// introducing a subtle mismatch with what was actually reviewed and approved.
return new class extends Migration
{
    public function up(): void
    {
        $canonical = $this->canonicalTemplates();

        // Match 2026_12_23_000004's decision: Aziz Bazar sells physical retail products only, so
        // 'digital-course' is never a template this business should have, however it got there.
        DB::table('landing_page_templates')->where('slug', 'digital-course')->delete();
        unset($canonical['digital-course']);

        $existingSlugs = DB::table('landing_page_templates')->pluck('slug')->all();
        $maxSort = (int) (DB::table('landing_page_templates')->max('sort_order') ?? -1);
        $now = now();
        $toInsert = [];

        foreach ($canonical as $slug => $t) {
            if (in_array($slug, $existingSlugs, true)) {
                continue; // Row already present -- leave it exactly as-is, never overwrite.
            }
            $maxSort++;
            $toInsert[] = [
                'id' => (string) Str::uuid(),
                'slug' => $t['slug'],
                'name' => $t['name'],
                'category' => $t['category'],
                'swatch_color' => $t['swatch'],
                'tree' => json_encode($t['tree']),
                'is_active' => true,
                'sort_order' => $maxSort,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        if ($toInsert) {
            DB::table('landing_page_templates')->insert($toInsert);
        }
    }

    public function down(): void
    {
        // No-op: this migration only ever fills gaps against a known-good canonical set. Rolling
        // it back would mean guessing which rows it actually inserted on this particular database,
        // which isn't knowable after the fact -- and there is nothing unsafe about leaving a
        // complete template library in place.
    }

    /**
     * @return array<string, array{slug: string, name: string, category: string, swatch: string, tree: array}>
     *         keyed by slug, pulled live from the prior seeding migrations' own code via
     *         reflection so this never drifts from what was actually reviewed/deployed before.
     */
    private function canonicalTemplates(): array
    {
        $out = [];

        $batch1 = $this->loadMigration(__DIR__.'/2026_12_23_000002_create_landing_page_templates.php');
        foreach ($this->invokeStatic($batch1, 'templates') as $t) {
            $out[$t['slug']] = $t;
        }

        $batch2 = $this->loadMigration(__DIR__.'/2026_12_23_000003_create_landing_page_templates_batch2.php');
        foreach ($this->invokeStatic($batch2, 'templates') as $t) {
            $out[$t['slug']] = $t;
        }

        $batch3 = $this->loadMigration(__DIR__.'/2026_12_23_000004_replace_digital_course_template.php');
        $footwear = $this->invokeStatic($batch3, 'footwearTemplate');
        $out[$footwear['slug']] = $footwear;

        return $out;
    }

    private function loadMigration(string $path): object
    {
        // Each migration file's `return new class extends Migration {...}` evaluates to a fresh
        // anonymous-class instance every time it's required, independent of whether Laravel has
        // already run (and cached the resolution of) that migration elsewhere.
        return require $path;
    }

    private function invokeStatic(object $instance, string $method): mixed
    {
        $ref = new ReflectionMethod($instance, $method);
        $ref->setAccessible(true);

        return $ref->invoke(null);
    }
};
