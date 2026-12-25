import { describe, expect, it } from 'vitest';
import { newSectionWidget, newEmptySection } from '@/components/landing-pages/sectionPresets';
import type { WidgetType } from '@/components/landing-pages/sectionModel';

const ALL_TYPES: WidgetType[] = [
  'heading', 'text', 'image', 'video', 'button', 'icon-box', 'icon-list', 'gallery', 'review', 'faq',
  'price', 'countdown', 'badge', 'spacer', 'divider', 'compare', 'checkout', 'html',
  'slider', 'reviews', 'marquee', 'stockbar', 'table', 'pricetiles', 'cards', 'matrix',
  'counter', 'steps', 'tabs', 'popup', 'vreviews',
];

describe('newSectionWidget', () => {
  it('returns a widget of the requested type with a unique id for every WidgetType', () => {
    const seen = new Set<string>();
    for (const type of ALL_TYPES) {
      const w = newSectionWidget(type);
      expect(w.type).toBe(type);
      expect(typeof w.id).toBe('string');
      expect(w.id.length).toBeGreaterThan(0);
      expect(seen.has(w.id)).toBe(false);
      seen.add(w.id);
      expect(w.props).toBeTypeOf('object');
      expect(w.style).toBeTypeOf('object');
    }
  });

  it('gives each new instance of the same type its own id (never reuses one)', () => {
    const a = newSectionWidget('heading');
    const b = newSectionWidget('heading');
    expect(a.id).not.toBe(b.id);
  });

  it('pre-fills placeholder content so a freshly-added widget is never empty/broken', () => {
    expect(newSectionWidget('heading').props.text).toBeTruthy();
    expect(newSectionWidget('button').props.text).toBeTruthy();
    expect(newSectionWidget('icon-list').props.items.length).toBeGreaterThan(0);
    expect(newSectionWidget('faq').props.items.length).toBeGreaterThan(0);
    expect(newSectionWidget('cards').props.items.length).toBeGreaterThan(0);
  });
});

describe('newEmptySection', () => {
  it('creates one column per span, each with no widgets yet', () => {
    const s = newEmptySection([6, 6]);
    expect(s.columns).toHaveLength(2);
    expect(s.columns[0].span).toBe(6);
    expect(s.columns[1].span).toBe(6);
    expect(s.columns[0].widgets).toEqual([]);
    expect(s.columns[1].widgets).toEqual([]);
  });

  it('defaults to a single full-width (span 12) column', () => {
    const s = newEmptySection();
    expect(s.columns).toHaveLength(1);
    expect(s.columns[0].span).toBe(12);
  });

  it('gives the section and every column a unique id', () => {
    const s = newEmptySection([4, 4, 4]);
    const ids = [s.id, ...s.columns.map((c) => c.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
