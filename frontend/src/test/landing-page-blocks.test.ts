import { describe, it, expect } from 'vitest';
import { defaultBlock, defaultPropsFor, CONTAINER_TYPES, BLOCK_LABELS, BLOCK_GROUPS, BlockType } from '@/components/landing-pages/types';

const ALL_TYPES: BlockType[] = [
  'hero', 'text', 'image', 'button', 'countdown', 'price',
  'testimonial', 'faq', 'trustbadges', 'productcard', 'orderform', 'spacer',
  'columns', 'divider', 'gallery', 'video', 'iconbox', 'stats', 'tabs',
  'testimonialcarousel', 'socialproofbar', 'sharebar', 'pricingtable', 'stickycta',
  'badge', 'beforeafter', 'statgauge', 'problemsolution', 'numberedfeatures', 'comparisontable',
  'popupoffer',
];

describe('landing page block defaults', () => {
  it('every block type has a label', () => {
    for (const t of ALL_TYPES) expect(BLOCK_LABELS[t]).toBeTruthy();
  });

  it('every block type produces a valid default block', () => {
    for (const t of ALL_TYPES) {
      const b = defaultBlock(t);
      expect(b.type).toBe(t);
      expect(b.id).toBeTruthy();
      expect(b.style.base).toBeTruthy();
    }
  });

  it('columns block defaults to 2 empty columns', () => {
    const props = defaultPropsFor('columns');
    expect(props.count).toBe(2);
    expect(props.columns).toHaveLength(2);
    expect(props.columns[0].blocks).toEqual([]);
  });

  it('tabs block defaults to 2 tabs with empty block lists', () => {
    const props = defaultPropsFor('tabs');
    expect(props.tabs).toHaveLength(2);
    expect(props.tabs[0].blocks).toEqual([]);
  });

  it('marks columns and tabs as container types only', () => {
    expect(CONTAINER_TYPES).toContain('columns');
    expect(CONTAINER_TYPES).toContain('tabs');
    expect(CONTAINER_TYPES).not.toContain('text');
    expect(CONTAINER_TYPES).not.toContain('orderform');
  });

  it('stats block seeds two numeric counters', () => {
    const props = defaultPropsFor('stats');
    expect(props.items.length).toBeGreaterThanOrEqual(2);
    for (const it of props.items) expect(typeof it.value).toBe('number');
  });

  it('pricingtable block seeds a highlighted combo tier', () => {
    const props = defaultPropsFor('pricingtable');
    expect(props.tiers.some((t: any) => t.highlighted)).toBe(true);
  });

  // Sub-phase 3 (Zabely parity) block types.
  it('statgauge block clamps to a 0-100 percentage shape', () => {
    const props = defaultPropsFor('statgauge');
    expect(props.value).toBeGreaterThanOrEqual(0);
    expect(props.value).toBeLessThanOrEqual(100);
    expect(typeof props.label).toBe('string');
  });

  it('beforeafter block seeds both image slots and labels', () => {
    const props = defaultPropsFor('beforeafter');
    expect(props).toHaveProperty('beforeUrl');
    expect(props).toHaveProperty('afterUrl');
    expect(props.beforeLabel).toBeTruthy();
    expect(props.afterLabel).toBeTruthy();
  });

  it('problemsolution block seeds both sides with heading and text', () => {
    const props = defaultPropsFor('problemsolution');
    expect(props.problemHeading).toBeTruthy();
    expect(props.problemText).toBeTruthy();
    expect(props.solutionHeading).toBeTruthy();
    expect(props.solutionText).toBeTruthy();
  });

  it('numberedfeatures block seeds at least two numbered items', () => {
    const props = defaultPropsFor('numberedfeatures');
    expect(props.items.length).toBeGreaterThanOrEqual(2);
    for (const it of props.items) { expect(it.number).toBeTruthy(); expect(it.heading).toBeTruthy(); }
  });

  it('comparisontable block seeds matching column and row-value lengths', () => {
    const props = defaultPropsFor('comparisontable');
    expect(props.columns.length).toBeGreaterThanOrEqual(2);
    for (const row of props.rows) expect(row.values).toHaveLength(props.columns.length);
  });

  it('badge block seeds non-empty default text', () => {
    expect(defaultPropsFor('badge').text).toBeTruthy();
  });

  it('BLOCK_GROUPS covers every block type exactly once, matching the BASIC/PRODUCT/CONTENT palette grouping Zabely uses', () => {
    const grouped = BLOCK_GROUPS.flatMap((g) => g.types);
    expect(new Set(grouped)).toEqual(new Set(ALL_TYPES));
    expect(grouped).toHaveLength(ALL_TYPES.length); // no duplicates across groups
    expect(BLOCK_GROUPS.map((g) => g.label)).toEqual(['BASIC', 'PRODUCT', 'CONTENT']);
  });
});
