import { describe, it, expect } from 'vitest';
import { defaultBlock } from '@/components/landing-pages/types';
import {
  kindOf, setByPath, updateNode, setProps, patchStyle, patchStyleFor, resetDevice,
  effectiveStyle, patchNode, fresh, moveNode, duplicateNode, removeNode, insertWidget,
  moveWidget, addSection, moveSectionTo, setColumnSpans,
  createHistory, pushHistory, undoHistory, redoHistory, canUndo, canRedo,
} from '@/lib/landingPageOps';

describe('landingPageOps -- node/style primitives', () => {
  it('kindOf returns the block type', () => {
    expect(kindOf(defaultBlock('hero'))).toBe('hero');
  });

  it('setByPath immutably sets a nested path without touching sibling branches', () => {
    const obj = { a: { x: 1, y: 2 }, b: { z: 3 } };
    const next = setByPath(obj, 'a.x', 99);
    expect(next).toEqual({ a: { x: 99, y: 2 }, b: { z: 3 } });
    expect(next.b).toBe(obj.b); // untouched branch keeps identity
    expect(next).not.toBe(obj);
  });

  it('setByPath creates missing intermediate objects', () => {
    const next = setByPath<any>({}, ['a', 'b', 'c'], 1);
    expect(next).toEqual({ a: { b: { c: 1 } } });
  });

  it('updateNode / patchNode patch a top-level block', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const next = updateNode([a], 'a', { props: { text: 'changed' } });
    expect(next[0].props.text).toBe('changed');
    expect(patchNode).toBe(updateNode);
  });

  it('setProps shallow-merges into an existing block\'s props', () => {
    const a = defaultBlock('button'); a.id = 'a';
    const next = setProps([a], 'a', { text: 'নতুন টেক্সট' });
    expect(next[0].props.text).toBe('নতুন টেক্সট');
    expect(next[0].props.href).toBe('#order'); // untouched existing prop survives
  });

  it('setProps is a no-op for an unknown id', () => {
    const tree = [defaultBlock('text')];
    expect(setProps(tree, 'missing', { x: 1 })).toBe(tree);
  });

  it('patchStyle merges into base style', () => {
    const a = defaultBlock('text'); a.id = 'a'; a.style = { base: { fontSize: 14 } };
    const next = patchStyle([a], 'a', { color: '#111' });
    expect(next[0].style.base).toEqual({ fontSize: 14, color: '#111' });
  });

  it('patchStyleFor creates a tablet/desktop override independently of base', () => {
    const a = defaultBlock('text'); a.id = 'a'; a.style = { base: { fontSize: 14 } };
    const withTablet = patchStyleFor([a], 'a', 'tablet', { fontSize: 18 });
    expect(withTablet[0].style.tablet).toEqual({ fontSize: 18 });
    expect(withTablet[0].style.base).toEqual({ fontSize: 14 }); // base untouched

    const withDesktop = patchStyleFor(withTablet, 'a', 'desktop', { fontSize: 22 });
    expect(withDesktop[0].style.desktop).toEqual({ fontSize: 22 });
    expect(withDesktop[0].style.tablet).toEqual({ fontSize: 18 }); // tablet still untouched
  });

  it('patchStyleFor("base", ...) behaves exactly like patchStyle', () => {
    const a = defaultBlock('text'); a.id = 'a'; a.style = { base: { fontSize: 14 } };
    expect(patchStyleFor([a], 'a', 'base', { color: '#222' })).toEqual(patchStyle([a], 'a', { color: '#222' }));
  });

  it('resetDevice clears a tablet/desktop override back to inheriting base', () => {
    const a = defaultBlock('text'); a.id = 'a';
    a.style = { base: { fontSize: 14 }, tablet: { fontSize: 18 }, desktop: { fontSize: 22 } };
    const next = resetDevice([a], 'a', 'tablet');
    expect(next[0].style.tablet).toBeUndefined();
    expect(next[0].style.desktop).toEqual({ fontSize: 22 }); // other breakpoint untouched
  });

  it('resetDevice("base", ...) empties the base style object (not a no-op)', () => {
    const a = defaultBlock('text'); a.id = 'a'; a.style = { base: { fontSize: 14, color: '#111' } };
    const next = resetDevice([a], 'a', 'base');
    expect(next[0].style.base).toEqual({});
  });

  it('effectiveStyle("base") returns the base style as-is', () => {
    const style = { base: { fontSize: 14, color: '#111' } };
    expect(effectiveStyle(style, 'base')).toEqual({ fontSize: 14, color: '#111' });
  });

  it('effectiveStyle merges base + the requested breakpoint, breakpoint fields winning', () => {
    const style = { base: { fontSize: 14, color: '#111' }, tablet: { fontSize: 18 }, desktop: { fontSize: 22, color: '#222' } };
    expect(effectiveStyle(style, 'tablet')).toEqual({ fontSize: 18, color: '#111' });
    expect(effectiveStyle(style, 'desktop')).toEqual({ fontSize: 22, color: '#222' });
  });

  it('effectiveStyle falls back entirely to base when no override exists at that breakpoint', () => {
    const style = { base: { fontSize: 14 } };
    expect(effectiveStyle(style, 'tablet')).toEqual({ fontSize: 14 });
    expect(effectiveStyle(style, 'desktop')).toEqual({ fontSize: 14 });
  });

  it('fresh() builds a new block of the given type with its content defaults and a unique id', () => {
    const a = fresh('button');
    const b = fresh('button');
    expect(a.type).toBe('button');
    expect(a.props.text).toBe('অর্ডার করুন');
    expect(a.id).not.toBe(b.id);
  });
});

describe('landingPageOps -- tree mutation (aliases over blockTree.ts)', () => {
  it('moveNode / moveWidget reorder a top-level block', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const next = moveNode([a, b], 'b', { level: 'top' }, 'a');
    expect(next.map((n) => n.id)).toEqual(['b', 'a']);
    expect(moveWidget).toBe(moveNode);
  });

  it('moveNode moves a block into a column', () => {
    const cols = defaultBlock('columns'); cols.id = 'cols1';
    const nested = defaultBlock('text'); nested.id = 'n1';
    cols.props = { count: 2, columns: [{ blocks: [] }, { blocks: [] }] };
    const next = moveNode([cols, nested], 'n1', { level: 'nested', containerId: 'cols1', key: 'columns', index: 0 }, null);
    expect(next).toHaveLength(1);
    expect(next[0].props.columns[0].blocks[0].id).toBe('n1');
  });

  it('duplicateNode clones a block with a new id', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const next = duplicateNode([a], 'a');
    expect(next).toHaveLength(2);
    expect(next[1].id).not.toBe('a');
    expect(next[1].props).toEqual(next[0].props);
  });

  it('removeNode removes a block and returns only the tree (not a tuple)', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const next = removeNode([a, b], 'a');
    expect(next.map((n) => n.id)).toEqual(['b']);
  });

  it('insertWidget inserts a block at a location before an existing id', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const c = fresh('spacer'); c.id = 'c';
    const next = insertWidget([a], { level: 'top' }, c, 'a');
    expect(next.map((n) => n.id)).toEqual(['c', 'a']);
  });
});

describe('landingPageOps -- section/column-span adapters', () => {
  it('addSection appends a new top-level block (section == top-level block in this schema)', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const s = fresh('hero'); s.id = 's';
    expect(addSection([a], s).map((n) => n.id)).toEqual(['a', 's']);
    expect(addSection([a], s, 'a').map((n) => n.id)).toEqual(['s', 'a']);
  });

  it('moveSectionTo reorders top-level blocks', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    expect(moveSectionTo([a, b], 'b', 'a').map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('setColumnSpans sets a 12-grid span per column, additively', () => {
    const cols = defaultBlock('columns'); cols.id = 'cols1';
    cols.props = { count: 2, columns: [{ blocks: [] }, { blocks: [] }] };
    const next = setColumnSpans([cols], 'cols1', [8, 4]);
    expect(next[0].props.columns[0].span).toBe(8);
    expect(next[0].props.columns[1].span).toBe(4);
  });

  it('setColumnSpans is a no-op when the span count does not match the column count', () => {
    const cols = defaultBlock('columns'); cols.id = 'cols1';
    cols.props = { count: 2, columns: [{ blocks: [] }, { blocks: [] }] };
    const tree = [cols];
    expect(setColumnSpans(tree, 'cols1', [8, 4, 2])).toBe(tree);
  });

  it('setColumnSpans is a no-op on a non-columns block', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const tree = [a];
    expect(setColumnSpans(tree, 'a', [12])).toBe(tree);
  });
});

describe('landingPageOps -- history (past/present/future)', () => {
  it('createHistory starts with an empty past/future', () => {
    const h = createHistory('v0');
    expect(h).toEqual({ past: [], present: 'v0', future: [] });
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it('pushHistory records the previous present and clears future', () => {
    let h = createHistory('v0');
    h = pushHistory(h, 'v1');
    expect(h.past).toEqual(['v0']);
    expect(h.present).toBe('v1');
    h = pushHistory(h, 'v2');
    expect(h.past).toEqual(['v0', 'v1']);
    expect(h.present).toBe('v2');
  });

  it('a push after an undo discards the old redo chain', () => {
    let h = createHistory('v0');
    h = pushHistory(h, 'v1');
    h = pushHistory(h, 'v2');
    h = undoHistory(h); // present: v1, future: [v2]
    h = pushHistory(h, 'v3'); // new branch
    expect(h.present).toBe('v3');
    expect(h.future).toEqual([]);
  });

  it('undoHistory/redoHistory move the present pointer back and forth losslessly', () => {
    let h = createHistory('v0');
    h = pushHistory(h, 'v1');
    h = pushHistory(h, 'v2');
    expect(canUndo(h)).toBe(true);
    h = undoHistory(h);
    expect(h.present).toBe('v1');
    h = undoHistory(h);
    expect(h.present).toBe('v0');
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(true);
    h = redoHistory(h);
    expect(h.present).toBe('v1');
    h = redoHistory(h);
    expect(h.present).toBe('v2');
    expect(canRedo(h)).toBe(false);
  });

  it('undoHistory/redoHistory are no-ops at the ends of the stack', () => {
    const h = createHistory('v0');
    expect(undoHistory(h)).toBe(h);
    expect(redoHistory(h)).toBe(h);
  });

  it('caps past/future at 60 entries', () => {
    let h = createHistory(0);
    for (let i = 1; i <= 70; i++) h = pushHistory(h, i);
    expect(h.past).toHaveLength(60);
    expect(h.past[0]).toBe(10); // oldest 9 entries (0..9) dropped, keeping the most recent 60
    expect(h.present).toBe(70);
  });
});
