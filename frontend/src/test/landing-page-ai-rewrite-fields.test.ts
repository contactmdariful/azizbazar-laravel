import { describe, it, expect } from 'vitest';
import { AI_REWRITABLE_FIELDS } from '@/components/landing-pages/LandingPageBuilder';
import { defaultPropsFor, BlockType } from '@/components/landing-pages/types';

// AI_REWRITABLE_FIELDS drives the builder's per-block "Rewrite with AI" quick-action bar: for each
// listed block type, every named field must be a real, string-valued default prop on that block —
// otherwise the bar would show up for a block with nothing to rewrite, or silently drop a field.
describe('AI_REWRITABLE_FIELDS (per-block "Rewrite with AI")', () => {
  it('every field named for a block type is a real, string-valued default prop on that block', () => {
    for (const [type, fields] of Object.entries(AI_REWRITABLE_FIELDS) as [BlockType, string[]][]) {
      const props = defaultPropsFor(type);
      for (const f of fields) {
        expect(props).toHaveProperty(f);
        expect(typeof (props as any)[f]).toBe('string');
      }
    }
  });

  it('lists at least one rewritable field for the common text-heavy block types', () => {
    for (const t of ['hero', 'text', 'testimonial', 'iconbox'] as BlockType[]) {
      expect(AI_REWRITABLE_FIELDS[t]?.length).toBeGreaterThan(0);
    }
  });

  it('never lists array-shaped blocks (faq, stats, pricingtable, trustbadges) — those need per-item editing, not a whole-block rewrite', () => {
    for (const t of ['faq', 'stats', 'pricingtable', 'trustbadges', 'testimonialcarousel', 'numberedfeatures', 'comparisontable'] as BlockType[]) {
      expect(AI_REWRITABLE_FIELDS[t]).toBeUndefined();
    }
  });
});
