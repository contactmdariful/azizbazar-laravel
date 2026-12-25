import { describe, expect, it } from 'vitest';
import { defaultTree, BLOCK_GROUPS } from '@/components/landing-pages/types';

// Zabely parity: "Blank" means "just the order form" (frontend/src/lib/lp/presets.ts in the
// reference clone: `build: () => [orderSection(), footer()]`), not a pre-populated starter kit.
// defaultTree() is the builder's legacy-safety-net fallback for a page whose saved tree is
// genuinely empty (LandingPageBuilder.tsx: `tree.length ? tree : defaultTree()`) -- it used to
// return a 6-block kit (hero/productcard/price/countdown/trustbadges/orderform), which was never
// actually blank. Fixed to match the real seeded 'blank' template
// (2026_12_24_000007_add_blank_landing_page_template.php): a single orderform block.
describe('defaultTree (blank-page fallback)', () => {
  it('is just a single order-form block, not the old 6-block starter kit', () => {
    const tree = defaultTree();
    expect(tree).toHaveLength(1);
    expect(tree[0].type).toBe('orderform');
  });

  it('every block type remains reachable from the Add-block palette regardless of starting point', () => {
    const allTypes = BLOCK_GROUPS.flatMap((g) => g.types);
    // 31 block types: 24 original + the 6 Zabely-parity additions (badge/beforeafter/statgauge/
    // problemsolution/numberedfeatures/comparisontable) + Phase 3's popupoffer -- none restricted
    // to template-sourced pages.
    expect(allTypes).toHaveLength(31);
    expect(allTypes).toContain('orderform');
    expect(allTypes).toContain('comparisontable');
  });
});
