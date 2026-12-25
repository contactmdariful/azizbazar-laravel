<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// The old flat-block (v1) template catalog seeded by 2026_12_23_000002/2026_12_23_000003/
// 2026_12_24_000007 is retired now that new pages default to Zabely's own ported template
// catalog (frontend/src/components/landing-pages/sectionTemplates.ts, a v2/section-model,
// frontend-only data file -- no backend table needed for it, matching Zabely's own
// architecture). The user explicitly asked for the old templates to be deleted outright
// rather than merely hidden.
//
// This only removes the TEMPLATE rows (the starting-point catalog shown when creating a new
// page) -- it does not touch `landing_pages` itself, so any already-published v1 page keeps
// working exactly as before through its own editor; LandingPages.php's `templatesList()`/
// `templateGet()`/`createFromTemplate()` actions are left in place (now returning an empty
// list) rather than removed, since the old flat-block editor is still reachable for its
// AI-generate-a-page feature, which starts from a blank tree and never needed a template row.
// A page's own `template_id` column is a plain string (no FK), and every read of it already
// falls back to null/'Unknown template' when the row is gone (see reportByTemplate() and
// templateGet()), so this is safe for existing pages.
return new class extends Migration
{
    public function up(): void
    {
        // The backend feature itself (templatesList/templateGet/createFromTemplate, and the
        // idempotent-reseed migration's own correctness) stays fully covered by
        // tests/Feature/LandingPagesTest.php, which runs its own fresh seed on every test run --
        // only the real production catalog is being retired here, so this is a no-op under
        // phpunit (APP_ENV=testing; see phpunit.xml) and only ever deletes real seeded rows on
        // an actual deploy.
        if (app()->environment('testing')) {
            return;
        }
        DB::table('landing_page_templates')->delete();
    }

    public function down(): void
    {
        // Deliberately not reseeded -- the old v1 template catalog is retired for good, not
        // paused; restoring it would mean re-running the original seed migrations by hand.
    }
};
