import { describe, it, expect } from 'vitest';
import { isSectionContent, findSectionWidget, findSectionColumn, findSectionById, newSectionId, type SectionPageContent, type Section } from '@/components/landing-pages/sectionModel';
import {
  sectionKindOf, setByPath, updateSectionNode, setSectionProps, patchSectionStyle, patchSectionStyleFor,
  resetSectionDevice, effectiveSectionStyle, patchSectionNode, freshSectionNode, moveSectionNode,
  duplicateSectionNode, removeSectionNode, insertSectionWidget, moveSectionWidget, addSection,
  sectionOfNode, setColumnSpans, sectionHist, freshSection, moveSectionTo, patchPageTheme,
} from '@/components/landing-pages/sectionOps';

function page(sections: Section[]): SectionPageContent {
  return {
    v: 2,
    theme: { bg: '#fff', surface: '#f5f5f5', text: '#111', muted: '#666', accent: '#e11', accentText: '#fff', deep: '#000', font: 'hind', radius: 8 },
    sections,
  };
}
function col(id: string, span: number, widgets: any[] = []): any { return { id, span, widgets, style: {} }; }
function widget(id: string, type: string, props: Record<string, any> = {}): any { return { id, type, props, style: {} }; }
function section(id: string, columns: any[]): Section { return { id, columns, style: {}, maxW: 1200, gap: 16 }; }

describe('sectionModel -- v1/v2 discrimination and lookups', () => {
  it('isSectionContent recognizes a v2 page and rejects a v1 flat-array tree', () => {
    const v2 = page([section('s1', [col('c1', 12)])]);
    expect(isSectionContent(v2)).toBe(true);
    expect(isSectionContent([{ id: 'b1', type: 'text' }])).toBe(false);
    expect(isSectionContent(null)).toBe(false);
    expect(isSectionContent({ v: 1, sections: [] })).toBe(false);
  });

  it('findSectionWidget / findSectionColumn / findSectionById locate nodes by id', () => {
    const w = widget('w1', 'heading');
    const c = page([section('s1', [col('c1', 12, [w])])]);
    expect(findSectionWidget(c, 'w1')?.widget.id).toBe('w1');
    expect(findSectionWidget(c, 'missing')).toBeNull();
    expect(findSectionColumn(c, 'c1')?.column.id).toBe('c1');
    expect(findSectionById(c, 's1')?.id).toBe('s1');
    expect(findSectionById(c, 'missing')).toBeNull();
  });

  it('newSectionId returns distinct, non-empty ids', () => {
    const a = newSectionId(), b = newSectionId();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(0);
  });
});

describe('sectionOps -- node/style primitives', () => {
  it('sectionKindOf identifies section, column and widget ids', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text')])])]);
    expect(sectionKindOf(c, 's1')).toBe('section');
    expect(sectionKindOf(c, 'c1')).toBe('column');
    expect(sectionKindOf(c, 'w1')).toBe('widget');
    expect(sectionKindOf(c, 'nope')).toBeNull();
  });

  it('setByPath immutably sets a nested path, leaving the original untouched', () => {
    const obj = { a: { x: 1, y: 2 }, b: { z: 3 } };
    const next = setByPath(obj, 'a.x', 99);
    expect(next).toEqual({ a: { x: 99, y: 2 }, b: { z: 3 } });
    expect(obj).toEqual({ a: { x: 1, y: 2 }, b: { z: 3 } }); // original is unmodified
    expect(next).not.toBe(obj);
  });

  it('updateSectionNode patches only the targeted node, leaving sibling content unchanged', () => {
    const c = page([section('s1', [col('c1', 6, [widget('w1', 'text')]), col('c2', 6, [widget('w2', 'text')])])]);
    const next = updateSectionNode(c, 'w1', (n) => ({ ...n, props: { ...n.props, text: 'changed' } }));
    expect(next.sections[0].columns[0].widgets[0].props.text).toBe('changed');
    expect(next.sections[0].columns[1]).toEqual(c.sections[0].columns[1]); // untouched sibling column's content is unchanged
    expect(c.sections[0].columns[0].widgets[0].props.text).toBeUndefined(); // original input is unmodified
  });

  it('setSectionProps sets a nested prop path on a widget', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'হ্যালো' })])])]);
    const next = setSectionProps(c, 'w1', 'text', 'নতুন টেক্সট');
    expect(next.sections[0].columns[0].widgets[0].props.text).toBe('নতুন টেক্সট');
  });

  it('patchSectionStyle merges a style patch and drops undefined/empty values', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text', {})])])]);
    let next = patchSectionStyle(c, 'w1', { color: '#f00', size: 16 });
    expect(next.sections[0].columns[0].widgets[0].style).toEqual({ color: '#f00', size: 16 });
    next = patchSectionStyle(next, 'w1', { color: undefined, align: 'center' });
    expect(next.sections[0].columns[0].widgets[0].style).toEqual({ size: 16, align: 'center' });
  });

  it('patchSectionStyleFor edits the base style for desktop and a nested override for tablet/mobile', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text', {})])])]);
    let next = patchSectionStyleFor(c, 'w1', { size: 20 }, 'desktop');
    expect(next.sections[0].columns[0].widgets[0].style).toEqual({ size: 20 });
    next = patchSectionStyleFor(next, 'w1', { size: 14 }, 'mobile');
    expect(next.sections[0].columns[0].widgets[0].style).toEqual({ size: 20, m: { size: 14 } });
    next = patchSectionStyleFor(next, 'w1', { size: 16 }, 'tablet');
    expect(next.sections[0].columns[0].widgets[0].style).toEqual({ size: 20, m: { size: 14 }, t: { size: 16 } });
  });

  it('resetSectionDevice clears only that device\'s override', () => {
    let c = page([section('s1', [col('c1', 12, [widget('w1', 'text', {})])])]);
    c = patchSectionStyleFor(c, 'w1', { size: 14 }, 'mobile');
    c = patchSectionStyleFor(c, 'w1', { size: 16 }, 'tablet');
    const next = resetSectionDevice(c, 'w1', 'mobile');
    expect(next.sections[0].columns[0].widgets[0].style).toEqual({ t: { size: 16 } });
  });

  it('effectiveSectionStyle merges base + device override, and strips t/m from the desktop view', () => {
    const style = { size: 20, color: '#111', t: { size: 16 }, m: { size: 14, color: '#f00' } };
    expect(effectiveSectionStyle(style, 'desktop')).toEqual({ size: 20, color: '#111' });
    expect(effectiveSectionStyle(style, 'tablet')).toEqual({ size: 16, color: '#111' });
    expect(effectiveSectionStyle(style, 'mobile')).toEqual({ size: 14, color: '#f00' });
  });

  it('patchSectionNode shallow-merges arbitrary fields onto a node', () => {
    const c = page([section('s1', [col('c1', 12)])]);
    const next = patchSectionNode(c, 's1', { name: 'Hero' });
    expect(next.sections[0].name).toBe('Hero');
  });

  it('freshSectionNode assigns new ids recursively through columns and widgets', () => {
    const s = section('s1', [col('c1', 12, [widget('w1', 'text')])]);
    const copy = freshSectionNode(s);
    expect(copy.id).not.toBe('s1');
    expect(copy.columns[0].id).not.toBe('c1');
    expect(copy.columns[0].widgets[0].id).not.toBe('w1');
  });
});

describe('sectionOps -- structural edits (move / duplicate / remove / insert)', () => {
  it('moveSectionNode reorders top-level sections', () => {
    const c = page([section('s1', []), section('s2', [])]);
    const next = moveSectionNode(c, 's2', 'up');
    expect(next.sections.map((s) => s.id)).toEqual(['s2', 's1']);
  });

  it('moveSectionNode is a no-op past either end of the list', () => {
    const c = page([section('s1', []), section('s2', [])]);
    expect(moveSectionNode(c, 's1', 'up')).toBe(c);
    expect(moveSectionNode(c, 's2', 'down')).toBe(c);
  });

  it('moveSectionNode reorders widgets within the same column', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text'), widget('w2', 'text')])])]);
    const next = moveSectionNode(c, 'w2', 'up');
    expect(next.sections[0].columns[0].widgets.map((w: any) => w.id)).toEqual(['w2', 'w1']);
  });

  it('duplicateSectionNode inserts a fresh-id copy right after the original', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text', { text: 'হাই' })])])]);
    const { content, newId } = duplicateSectionNode(c, 'w1');
    const widgets = content.sections[0].columns[0].widgets;
    expect(widgets).toHaveLength(2);
    expect(widgets[1].id).toBe(newId);
    expect(widgets[1].id).not.toBe('w1');
    expect(widgets[1].props.text).toBe('হাই');
  });

  it('removeSectionNode removes a widget', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text'), widget('w2', 'text')])])]);
    const next = removeSectionNode(c, 'w1');
    expect(next.sections[0].columns[0].widgets.map((w: any) => w.id)).toEqual(['w2']);
  });

  it('removeSectionNode refuses to remove a section\'s last remaining column', () => {
    const c = page([section('s1', [col('c1', 12)])]);
    const next = removeSectionNode(c, 'c1');
    expect(next).toBe(c);
    expect(next.sections[0].columns).toHaveLength(1);
  });

  it('removeSectionNode removes a column when the section has more than one', () => {
    const c = page([section('s1', [col('c1', 6), col('c2', 6)])]);
    const next = removeSectionNode(c, 'c1');
    expect(next.sections[0].columns.map((x: any) => x.id)).toEqual(['c2']);
  });

  it('insertSectionWidget inserts at an index, clamped to the column length', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text')])])]);
    const next = insertSectionWidget(c, 'c1', 99, widget('w2', 'text'));
    expect(next.sections[0].columns[0].widgets.map((w: any) => w.id)).toEqual(['w1', 'w2']);
  });

  it('moveSectionWidget moves a widget into a different column', () => {
    const c = page([section('s1', [col('c1', 6, [widget('w1', 'text')]), col('c2', 6, [widget('w2', 'text')])])]);
    const next = moveSectionWidget(c, 'w1', 'c2', 0);
    expect(next.sections[0].columns[0].widgets).toHaveLength(0);
    expect(next.sections[0].columns[1].widgets.map((w: any) => w.id)).toEqual(['w1', 'w2']);
  });

  it('moveSectionWidget reorders within the same column, adjusting for the removed slot', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text'), widget('w2', 'text'), widget('w3', 'text')])])]);
    const next = moveSectionWidget(c, 'w1', 'c1', 2);
    expect(next.sections[0].columns[0].widgets.map((w: any) => w.id)).toEqual(['w2', 'w1', 'w3']);
  });

  it('addSection appends to the end with no afterId, or inserts right after the given section', () => {
    const c = page([section('s1', []), section('s2', [])]);
    let next = addSection(c, section('s3', []));
    expect(next.sections.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    next = addSection(c, section('s0', []), 's1');
    expect(next.sections.map((s) => s.id)).toEqual(['s1', 's0', 's2']);
  });

  it('sectionOfNode finds the owning section for a column or widget id, or null if absent', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text')])])]);
    expect(sectionOfNode(c, 'w1')?.id).toBe('s1');
    expect(sectionOfNode(c, 'c1')?.id).toBe('s1');
    expect(sectionOfNode(c, 's1')?.id).toBe('s1');
    expect(sectionOfNode(c, 'nope')).toBeNull();
  });

  it('setColumnSpans re-spreads a section to new column spans, keeping widgets and moving overflow to the last column', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text')])])]);
    const next = setColumnSpans(c, 's1', [6, 6]);
    const cols = next.sections[0].columns;
    expect(cols.map((x: any) => x.span)).toEqual([6, 6]);
    expect(cols[0].widgets.map((w: any) => w.id)).toEqual(['w1']); // kept its widget
    expect(cols[1].widgets).toEqual([]);
  });

  it('setColumnSpans moves a dropped column\'s widgets onto the new last column', () => {
    const c = page([section('s1', [col('c1', 6, [widget('w1', 'text')]), col('c2', 6, [widget('w2', 'text')])])]);
    const next = setColumnSpans(c, 's1', [12]);
    expect(next.sections[0].columns).toHaveLength(1);
    expect(next.sections[0].columns[0].widgets.map((w: any) => w.id)).toEqual(['w1', 'w2']);
  });
});

describe('sectionOps -- undo/redo history', () => {
  it('push/undo/redo round-trip through past and future stacks', () => {
    const c0 = page([section('s1', [])]);
    let h = sectionHist.init(c0);
    const c1 = addSection(c0, section('s2', []));
    h = sectionHist.push(h, c1);
    expect(h.present).toBe(c1);
    expect(h.past).toEqual([c0]);

    h = sectionHist.undo(h);
    expect(h.present).toBe(c0);
    expect(h.future).toEqual([c1]);

    h = sectionHist.redo(h);
    expect(h.present).toBe(c1);
    expect(h.future).toEqual([]);
  });

  it('push is a no-op when the content is referentially unchanged', () => {
    const c0 = page([]);
    const h = sectionHist.init(c0);
    const h2 = sectionHist.push(h, c0);
    expect(h2).toBe(h);
  });

  it('undo/redo are no-ops at either end of history', () => {
    const c0 = page([]);
    const h = sectionHist.init(c0);
    expect(sectionHist.undo(h)).toBe(h);
    expect(sectionHist.redo(h)).toBe(h);
  });

  it('a fresh push after undo clears the redo stack (branching history)', () => {
    const c0 = page([section('s1', [])]);
    let h = sectionHist.init(c0);
    const c1 = addSection(c0, section('s2', []));
    const c2 = addSection(c1, section('s3', []));
    h = sectionHist.push(h, c1);
    h = sectionHist.push(h, c2);
    h = sectionHist.undo(h); // back to c1, future=[c2]
    const c1b = addSection(c1, section('sX', []));
    h = sectionHist.push(h, c1b);
    expect(h.present).toBe(c1b);
    expect(h.future).toEqual([]);
  });
});

describe('sectionOps -- freshSection / moveSectionTo', () => {
  it('freshSection is an alias for a recursive fresh-id copy', () => {
    const s = section('s1', [col('c1', 12, [widget('w1', 'text')])]);
    const copy = freshSection(s);
    expect(copy.id).not.toBe('s1');
    expect(copy.columns[0].widgets[0].id).not.toBe('w1');
  });

  it('moveSectionTo relocates a section to an arbitrary index, clamped to bounds', () => {
    const c = page([section('s1', []), section('s2', []), section('s3', [])]);
    let next = moveSectionTo(c, 's3', 0);
    expect(next.sections.map((s) => s.id)).toEqual(['s3', 's1', 's2']);
    next = moveSectionTo(c, 's1', 99);
    expect(next.sections.map((s) => s.id)).toEqual(['s2', 's3', 's1']);
  });

  it('moveSectionTo is a no-op for an id that does not exist', () => {
    const c = page([section('s1', [])]);
    expect(moveSectionTo(c, 'nope', 0)).toBe(c);
  });
});

describe('sectionOps -- patchPageTheme', () => {
  it('merges a patch into the page-level theme, leaving every other token and all sections untouched', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text')])])]);
    const next = patchPageTheme(c, { accent: '#f97316', radius: 20 });
    expect(next.theme.accent).toBe('#f97316');
    expect(next.theme.radius).toBe(20);
    expect(next.theme.bg).toBe(c.theme.bg); // untouched token
    expect(next.sections).toBe(c.sections); // sections array identity preserved (no node touched)
  });
});
