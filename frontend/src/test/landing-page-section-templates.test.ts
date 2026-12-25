import { describe, expect, it } from 'vitest';
import {
  SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE, contentFromSectionTemplate, sectionTemplatePreview,
} from '@/components/landing-pages/sectionTemplates';
import { isSectionContent, type Section, type SectionWidget } from '@/components/landing-pages/sectionModel';

function allWidgets(sections: Section[]): SectionWidget[] {
  return sections.flatMap((s) => s.columns.flatMap((c) => c.widgets));
}

describe('SECTION_TEMPLATES catalog', () => {
  it('has 10 named, distinct generic templates plus a Blank template', () => {
    expect(SECTION_TEMPLATES).toHaveLength(10);
    const slugs = SECTION_TEMPLATES.map((t) => t.slug);
    expect(new Set(slugs).size).toBe(10);
    expect(SECTION_BLANK_TEMPLATE.slug).toBe('blank');
    expect(slugs).not.toContain('blank');
    expect(slugs).not.toContain('luxesteel'); // Zabely-brand-specific real-product page, deliberately not ported
  });

  it('gives every template a name, a Bangla description and a theme with every required field', () => {
    for (const tpl of [...SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE]) {
      expect(tpl.name.length).toBeGreaterThan(0);
      expect(tpl.description.length).toBeGreaterThan(0);
      expect(tpl.theme.bg).toBeTruthy();
      expect(tpl.theme.accent).toBeTruthy();
      expect(tpl.theme.font).toBeTruthy();
      expect(typeof tpl.theme.radius).toBe('number');
    }
  });

  it('builds a valid, non-empty Section[] for every template, each time with fresh unique ids', () => {
    for (const tpl of [...SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE]) {
      const a = tpl.build();
      const b = tpl.build();
      expect(a.length).toBeGreaterThan(0);
      const idsA = new Set<string>();
      const idsB = new Set<string>();
      for (const s of a) {
        expect(idsA.has(s.id)).toBe(false); idsA.add(s.id);
        for (const c of s.columns) {
          expect(idsA.has(c.id)).toBe(false); idsA.add(c.id);
          for (const w of c.widgets) { expect(idsA.has(w.id)).toBe(false); idsA.add(w.id); }
        }
      }
      for (const s of b) { idsB.add(s.id); for (const c of s.columns) { idsB.add(c.id); for (const w of c.widgets) idsB.add(w.id); } }
      // no id from the first build() call reappears in a second call on the same template
      for (const id of idsA) expect(idsB.has(id)).toBe(false);
    }
  });

  it('gives every generic template at least one order/checkout section (a page from it is always publish-ready once a product is attached)', () => {
    for (const tpl of [...SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE]) {
      const widgets = allWidgets(tpl.build());
      expect(widgets.some((w) => w.type === 'checkout')).toBe(true);
      expect(widgets.some((w) => w.type === 'price')).toBe(true);
    }
  });

  it('never leaves a Zabely-style unresolved {placeholder} token in any text/src prop (no interpolation step exists here)', () => {
    for (const tpl of [...SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE]) {
      for (const w of allWidgets(tpl.build())) {
        for (const v of Object.values(w.props)) {
          if (typeof v === 'string') expect(v).not.toMatch(/\{(name|price|compare|off|img\d)\}/);
        }
      }
    }
  });

  it('leaves every image widget\'s src empty so the renderer\'s own "Choose an image" placeholder shows instead of a broken link', () => {
    for (const tpl of [...SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE]) {
      for (const w of allWidgets(tpl.build())) {
        if (w.type === 'image') expect(w.props.src).toBe('');
      }
    }
  });
});

describe('contentFromSectionTemplate', () => {
  it('returns v2 SectionPageContent recognised by isSectionContent, for every template slug and an unknown one', () => {
    for (const slug of [...SECTION_TEMPLATES.map((t) => t.slug), 'blank', 'no-such-slug']) {
      const content = contentFromSectionTemplate(slug);
      expect(isSectionContent(content)).toBe(true);
      expect(content.sections.length).toBeGreaterThan(0);
    }
  });

  it('deep-clones the theme so mutating one call\'s result never leaks into another', () => {
    const a = contentFromSectionTemplate('classic');
    (a.theme as any).accent = '#000000';
    const b = contentFromSectionTemplate('classic');
    expect(b.theme.accent).not.toBe('#000000');
  });
});

describe('sectionTemplatePreview', () => {
  it('derives a thumbnail summary (background/color/heading/subheading) from each template\'s own hero section', () => {
    for (const tpl of SECTION_TEMPLATES) {
      const p = sectionTemplatePreview(tpl);
      expect(p.background).toBe(tpl.theme.accent);
      expect(p.heading.length).toBeGreaterThan(0);
    }
  });
});
