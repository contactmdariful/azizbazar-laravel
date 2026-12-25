import { describe, it, expect } from 'vitest';
import { Block, defaultBlock } from '@/components/landing-pages/types';
import { locateBlock, findBlock, removeBlockById, insertBlockAt, moveBlockTo, updateBlockById, duplicateBlockById, moveBlockUp, moveBlockDown, flattenTree, cloneBlockWithNewIds } from '@/components/landing-pages/blockTree';

// Advanced-builder pass (claude/reseller-pos-subscription-landingpage-plan.md ধাপ ২২): nested
// drag-and-drop + full per-nested-block style controls needed every tree operation (select,
// update, remove, duplicate, move) to work the same whether a block lives at the top level or
// inside a column/tab. These are the pure helpers the builder now uses for all of them.

function columnsBlockWith(nested: Block[], col2: Block[] = []): Block {
  const b = defaultBlock('columns');
  b.id = 'cols1';
  b.props = { count: 2, columns: [{ blocks: nested }, { blocks: col2 }] };
  return b;
}

describe('blockTree -- locating and reading', () => {
  it('finds a top-level block', () => {
    const a = defaultBlock('text'); a.id = 'a';
    expect(locateBlock([a], 'a')).toEqual({ level: 'top' });
    expect(findBlock([a], 'a')).toBe(a);
  });

  it('finds a block nested inside a column', () => {
    const nested = defaultBlock('text'); nested.id = 'n1';
    const cols = columnsBlockWith([nested]);
    expect(locateBlock([cols], 'n1')).toEqual({ level: 'nested', containerId: 'cols1', key: 'columns', index: 0 });
    expect(findBlock([cols], 'n1')).toBe(nested);
  });

  it('finds a block nested inside a tab', () => {
    const nested = defaultBlock('text'); nested.id = 'n1';
    const tabs = defaultBlock('tabs'); tabs.id = 'tabs1';
    tabs.props = { tabs: [{ label: 'A', blocks: [nested] }] };
    expect(locateBlock([tabs], 'n1')).toEqual({ level: 'nested', containerId: 'tabs1', key: 'tabs', index: 0 });
  });

  it('returns null for an unknown id', () => {
    expect(locateBlock([defaultBlock('text')], 'missing')).toBeNull();
    expect(findBlock([defaultBlock('text')], 'missing')).toBeNull();
  });
});

describe('blockTree -- update/remove/duplicate reach nested blocks the same as top-level', () => {
  it('updates a nested block in place without disturbing its sibling column', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1'; n1.props = { text: 'old' };
    const sibling = defaultBlock('text'); sibling.id = 'sib';
    const cols = columnsBlockWith([n1], [sibling]);
    const next = updateBlockById([cols], 'n1', { props: { text: 'new' } });
    expect(findBlock(next, 'n1')!.props.text).toBe('new');
    expect(findBlock(next, 'sib')).toBe(sibling); // untouched
  });

  it('removes a nested block, leaving the rest of its column intact', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const n2 = defaultBlock('text'); n2.id = 'n2';
    const cols = columnsBlockWith([n1, n2]);
    const [next, removed] = removeBlockById([cols], 'n1');
    expect(removed).toBe(n1);
    expect((next[0].props.columns[0].blocks as Block[]).map((b) => b.id)).toEqual(['n2']);
  });

  it('removes a top-level block normally', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const [next, removed] = removeBlockById([a, b], 'a');
    expect(removed).toBe(a);
    expect(next.map((x) => x.id)).toEqual(['b']);
  });

  it('returns the tree unchanged and null when removing an id that does not exist', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const [next, removed] = removeBlockById([a], 'ghost');
    expect(removed).toBeNull();
    expect(next).toEqual([a]);
  });

  it('duplicates a nested block right next to the original, inside the same column', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1'; n1.props = { text: 'x' };
    const cols = columnsBlockWith([n1]);
    const next = duplicateBlockById([cols], 'n1');
    const blocks = next[0].props.columns[0].blocks as Block[];
    expect(blocks).toHaveLength(2);
    expect(blocks[0].id).toBe('n1');
    expect(blocks[1].id).not.toBe('n1'); // fresh id
    expect(blocks[1].props.text).toBe('x');
  });
});

describe('blockTree -- moving blocks (reorder, promote, demote, cross-container)', () => {
  it('reorders two top-level blocks (existing behaviour, unchanged)', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const next = moveBlockTo([a, b], 'a', { level: 'top' }, 'b');
    // 'a' moved to just before 'b' -- a no-op here since it already was, but confirm stable order
    expect(next.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('moves a top-level block to the end via insertBlockAt with beforeId=null', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const c = defaultBlock('text'); c.id = 'c';
    const next = moveBlockTo([a, b, c], 'a', { level: 'top' }, null);
    expect(next.map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });

  it('demotes a top-level block into a column (drag "out" in reverse: drag "in")', () => {
    const txt = defaultBlock('text'); txt.id = 'free';
    const cols = columnsBlockWith([]);
    const next = moveBlockTo([cols, txt], 'free', { level: 'nested', containerId: 'cols1', key: 'columns', index: 1 }, null);
    expect(next.find((b) => b.id === 'free')).toBeUndefined(); // no longer top-level
    expect(next[0].props.columns[1].blocks.map((b: Block) => b.id)).toEqual(['free']);
  });

  it('promotes a nested block back out to top-level', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const cols = columnsBlockWith([n1]);
    const other = defaultBlock('text'); other.id = 'top2';
    const next = moveBlockTo([cols, other], 'n1', { level: 'top' }, 'top2');
    expect(next.map((b) => b.id)).toEqual(['cols1', 'n1', 'top2']);
    expect(next[0].props.columns[0].blocks).toEqual([]);
  });

  it('moves a block directly between two different columns of the same container', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const cols = columnsBlockWith([n1], []);
    const next = moveBlockTo([cols], 'n1', { level: 'nested', containerId: 'cols1', key: 'columns', index: 1 }, null);
    expect(next[0].props.columns[0].blocks).toEqual([]);
    expect(next[0].props.columns[1].blocks.map((b: Block) => b.id)).toEqual(['n1']);
  });

  it('refuses to nest a container block (columns/tabs) inside another container', () => {
    const innerCols = defaultBlock('columns'); innerCols.id = 'inner';
    const outerCols = columnsBlockWith([]);
    const next = insertBlockAt([outerCols, innerCols], { level: 'nested', containerId: 'cols1', key: 'columns', index: 0 }, innerCols, null);
    // unchanged: the container type is never allowed into a nested slot
    expect(next).toEqual([outerCols, innerCols]);
  });

  it('is a no-op when a block is dropped onto itself', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const tree = [a, b];
    expect(moveBlockTo(tree, 'a', { level: 'top' }, 'a')).toBe(tree);
  });

  it('is a no-op when the moved id does not exist', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const tree = [a];
    expect(moveBlockTo(tree, 'ghost', { level: 'top' }, null)).toBe(tree);
  });
});

// Phase 5 (admin editor canvas rewrite): the toolbar's ↑/↓ buttons use these to swap a block with
// its immediate sibling wherever it lives, and the pre-publish audit uses flattenTree to check for
// a required block type (e.g. an order form) anywhere on the page regardless of nesting.
describe('blockTree -- moveBlockUp / moveBlockDown', () => {
  it('swaps a top-level block with the one before it', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const c = defaultBlock('text'); c.id = 'c';
    expect(moveBlockUp([a, b, c], 'b').map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });

  it('swaps a top-level block with the one after it', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const c = defaultBlock('text'); c.id = 'c';
    expect(moveBlockDown([a, b, c], 'b').map((x) => x.id)).toEqual(['a', 'c', 'b']);
  });

  it('is a no-op moving the first block up, or the last block down', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('text'); b.id = 'b';
    const tree = [a, b];
    expect(moveBlockUp(tree, 'a').map((x) => x.id)).toEqual(['a', 'b']);
    expect(moveBlockDown(tree, 'b').map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('swaps siblings inside the same column without affecting top-level order', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const n2 = defaultBlock('text'); n2.id = 'n2';
    const cols = columnsBlockWith([n1, n2]);
    const other = defaultBlock('text'); other.id = 'top2';
    const next = moveBlockDown([cols, other], 'n1');
    expect(next.map((b) => b.id)).toEqual(['cols1', 'top2']);
    expect((next[0].props.columns[0].blocks as Block[]).map((b) => b.id)).toEqual(['n2', 'n1']);
  });

  it('is a no-op for an id that does not exist', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const tree = [a];
    expect(moveBlockUp(tree, 'ghost')).toBe(tree);
    expect(moveBlockDown(tree, 'ghost')).toBe(tree);
  });
});

describe('blockTree -- flattenTree', () => {
  it('flattens top-level blocks only, in order', () => {
    const a = defaultBlock('text'); a.id = 'a';
    const b = defaultBlock('orderform'); b.id = 'b';
    expect(flattenTree([a, b]).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('includes blocks nested inside every column of a columns block', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const n2 = defaultBlock('orderform'); n2.id = 'n2';
    const cols = columnsBlockWith([n1], [n2]);
    expect(flattenTree([cols]).map((x) => x.id)).toEqual(['cols1', 'n1', 'n2']);
  });

  it('includes blocks nested inside every tab of a tabs block', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const tabs = defaultBlock('tabs'); tabs.id = 'tabs1';
    tabs.props = { tabs: [{ label: 'A', blocks: [n1] }, { label: 'B', blocks: [] }] };
    expect(flattenTree([tabs]).map((x) => x.id)).toEqual(['tabs1', 'n1']);
  });

  it('can find a deeply-nested required type (e.g. for the publish audit)', () => {
    const order = defaultBlock('orderform'); order.id = 'ord1';
    const cols = columnsBlockWith([order]);
    expect(flattenTree([cols]).some((b) => b.type === 'orderform')).toBe(true);
    expect(flattenTree([columnsBlockWith([])]).some((b) => b.type === 'orderform')).toBe(false);
  });
});

// Phase 6 (ধাপ ৬ -- "My blocks" reusable-section library): a saved block can be inserted an
// unlimited number of times, on this page or any other, so every level of its subtree (unlike
// duplicateBlockById, which only regenerates the top id) needs a fresh id or two inserted copies
// would collide.
describe('blockTree -- cloneBlockWithNewIds', () => {
  it('gives a cloned top-level block a fresh id, keeping its props', () => {
    const a = defaultBlock('text'); a.id = 'a'; a.props = { text: 'hello' };
    const clone = cloneBlockWithNewIds(a);
    expect(clone.id).not.toBe('a');
    expect(clone.props.text).toBe('hello');
  });

  it('does not mutate the original block', () => {
    const a = defaultBlock('text'); a.id = 'a'; a.props = { text: 'hello' };
    cloneBlockWithNewIds(a);
    expect(a.id).toBe('a');
    expect(a.props.text).toBe('hello');
  });

  it('regenerates ids for every nested block inside a columns container', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const n2 = defaultBlock('text'); n2.id = 'n2';
    const cols = columnsBlockWith([n1], [n2]);
    const clone = cloneBlockWithNewIds(cols);
    expect(clone.id).not.toBe('cols1');
    const col0Ids = (clone.props.columns[0].blocks as Block[]).map((b) => b.id);
    const col1Ids = (clone.props.columns[1].blocks as Block[]).map((b) => b.id);
    expect(col0Ids).not.toEqual(['n1']);
    expect(col1Ids).not.toEqual(['n2']);
    expect(col0Ids).toHaveLength(1);
    expect(col1Ids).toHaveLength(1);
  });

  it('regenerates ids for every nested block inside a tabs container', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const tabs = defaultBlock('tabs'); tabs.id = 'tabs1';
    tabs.props = { tabs: [{ label: 'A', blocks: [n1] }] };
    const clone = cloneBlockWithNewIds(tabs);
    expect(clone.id).not.toBe('tabs1');
    const tabIds = (clone.props.tabs[0].blocks as Block[]).map((b) => b.id);
    expect(tabIds).not.toEqual(['n1']);
    expect(tabIds).toHaveLength(1);
  });

  it('produces two independently-insertable clones of the same source block with no id collisions', () => {
    const n1 = defaultBlock('text'); n1.id = 'n1';
    const cols = columnsBlockWith([n1]);
    const clone1 = cloneBlockWithNewIds(cols);
    const clone2 = cloneBlockWithNewIds(cols);
    expect(clone1.id).not.toBe(clone2.id);
    const id1 = (clone1.props.columns[0].blocks as Block[])[0].id;
    const id2 = (clone2.props.columns[0].blocks as Block[])[0].id;
    expect(id1).not.toBe(id2);
  });
});
