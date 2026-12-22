import { describe, it, expect } from 'vitest';
import { defaultBlock, defaultPropsFor, CONTAINER_TYPES, BLOCK_LABELS, BlockType } from '@/components/landing-pages/types';

const ALL_TYPES: BlockType[] = [
  'hero', 'text', 'image', 'button', 'countdown', 'price',
  'testimonial', 'faq', 'trustbadges', 'productcard', 'orderform', 'spacer',
  'columns', 'divider', 'gallery', 'video', 'iconbox', 'stats', 'tabs',
  'testimonialcarousel', 'socialproofbar', 'sharebar', 'pricingtable', 'stickycta',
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
});
