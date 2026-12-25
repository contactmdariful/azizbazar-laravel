// Pure, framework-free helpers for reading and mutating the block tree.
//
// The tree is intentionally NOT a general recursive structure (unlike Zabely's
// section -> column -> widget model): it stays a flat top-level array, with one
// extra level of nesting only inside a 'columns' block's `props.columns[i].blocks`
// or a 'tabs' block's `props.tabs[i].blocks` (see CONTAINER_TYPES in types.ts).
// These helpers let the builder treat "a block, wherever it lives" uniformly --
// select it, edit its content/style, duplicate it, remove it, or drag it to a new
// position -- without the rest of the UI needing to know whether that position is
// top-level or inside a specific column/tab.
import { Block, BlockType, CONTAINER_TYPES } from './types';

export type ContainerKey = 'columns' | 'tabs';
export type Location = { level: 'top' } | { level: 'nested'; containerId: string; key: ContainerKey; index: number };

function newId(): string {
  return `b${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
}

function getNestedArray(block: Block, key: ContainerKey, index: number): Block[] {
  const list = key === 'columns' ? block.props.columns : block.props.tabs;
  return (list?.[index]?.blocks as Block[]) || [];
}

function setNestedArray(block: Block, key: ContainerKey, index: number, blocks: Block[]): Block {
  const list = [...((key === 'columns' ? block.props.columns : block.props.tabs) || [])];
  list[index] = { ...list[index], blocks };
  return { ...block, props: { ...block.props, [key]: list } };
}

/** Where is this block id right now -- top-level, or inside a specific column/tab? Null if not found. */
export function locateBlock(tree: Block[], id: string): Location | null {
  if (tree.some((b) => b.id === id)) return { level: 'top' };
  for (const b of tree) {
    if (b.type === 'columns') {
      const cols = b.props.columns || [];
      for (let i = 0; i < cols.length; i++) if ((cols[i].blocks || []).some((x: Block) => x.id === id)) return { level: 'nested', containerId: b.id, key: 'columns', index: i };
    }
    if (b.type === 'tabs') {
      const tabs = b.props.tabs || [];
      for (let i = 0; i < tabs.length; i++) if ((tabs[i].blocks || []).some((x: Block) => x.id === id)) return { level: 'nested', containerId: b.id, key: 'tabs', index: i };
    }
  }
  return null;
}

/** Find a block by id, wherever it lives in the tree. */
export function findBlock(tree: Block[], id: string): Block | null {
  const top = tree.find((b) => b.id === id);
  if (top) return top;
  for (const b of tree) {
    if (b.type === 'columns') for (const c of b.props.columns || []) { const f = (c.blocks || []).find((x: Block) => x.id === id); if (f) return f; }
    if (b.type === 'tabs') for (const t of b.props.tabs || []) { const f = (t.blocks || []).find((x: Block) => x.id === id); if (f) return f; }
  }
  return null;
}

/** Remove a block by id from wherever it is. Returns [newTree, removedBlock] (removedBlock is null if not found). */
export function removeBlockById(tree: Block[], id: string): [Block[], Block | null] {
  const topIdx = tree.findIndex((b) => b.id === id);
  if (topIdx >= 0) { const removed = tree[topIdx]; const next = [...tree]; next.splice(topIdx, 1); return [next, removed]; }
  let removed: Block | null = null;
  const next = tree.map((b) => {
    if (removed) return b;
    if (b.type === 'columns') {
      const cols = b.props.columns || [];
      for (let i = 0; i < cols.length; i++) {
        const arr: Block[] = cols[i].blocks || [];
        const j = arr.findIndex((x) => x.id === id);
        if (j >= 0) { removed = arr[j]; const na = [...arr]; na.splice(j, 1); return setNestedArray(b, 'columns', i, na); }
      }
    }
    if (b.type === 'tabs') {
      const tabs = b.props.tabs || [];
      for (let i = 0; i < tabs.length; i++) {
        const arr: Block[] = tabs[i].blocks || [];
        const j = arr.findIndex((x) => x.id === id);
        if (j >= 0) { removed = arr[j]; const na = [...arr]; na.splice(j, 1); return setNestedArray(b, 'tabs', i, na); }
      }
    }
    return b;
  });
  return [next, removed];
}

/** Insert `block` at `loc`, immediately before `beforeId` (or appended if `beforeId` is null/not found).
 *  A container block type (columns/tabs) is never inserted into a nested location -- containers cannot
 *  nest inside containers, so such a call is a no-op (returns `tree` unchanged). */
export function insertBlockAt(tree: Block[], loc: Location, block: Block, beforeId: string | null): Block[] {
  if (loc.level === 'top') {
    if (!beforeId) return [...tree, block];
    const i = tree.findIndex((b) => b.id === beforeId);
    return i < 0 ? [...tree, block] : [...tree.slice(0, i), block, ...tree.slice(i)];
  }
  if (CONTAINER_TYPES.includes(block.type)) return tree;
  return tree.map((b) => {
    if (b.id !== loc.containerId) return b;
    const arr = getNestedArray(b, loc.key, loc.index);
    const i = beforeId ? arr.findIndex((x) => x.id === beforeId) : -1;
    const next = i < 0 ? [...arr, block] : [...arr.slice(0, i), block, ...arr.slice(i)];
    return setNestedArray(b, loc.key, loc.index, next);
  });
}

/** Move an existing block (by id, from wherever it is) to `toLoc`, before `beforeId` (or appended).
 *  Covers every direction: top-to-top reorder, into a column/tab, out of one back to top-level, and
 *  between two different columns/tabs. No-op if the block isn't found, if dropped onto itself, or if
 *  the move would nest a container inside another container. */
export function moveBlockTo(tree: Block[], id: string, toLoc: Location, beforeId: string | null): Block[] {
  if (id === beforeId) return tree;
  const [afterRemove, removed] = removeBlockById(tree, id);
  if (!removed) return tree;
  return insertBlockAt(afterRemove, toLoc, removed, beforeId);
}

export function updateBlockById(tree: Block[], id: string, patch: Partial<Block>): Block[] {
  const topIdx = tree.findIndex((b) => b.id === id);
  if (topIdx >= 0) { const next = [...tree]; next[topIdx] = { ...next[topIdx], ...patch }; return next; }
  return tree.map((b) => {
    if (b.type === 'columns') {
      const cols = b.props.columns || [];
      for (let i = 0; i < cols.length; i++) {
        const arr: Block[] = cols[i].blocks || [];
        if (arr.some((x) => x.id === id)) return setNestedArray(b, 'columns', i, arr.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      }
    }
    if (b.type === 'tabs') {
      const tabs = b.props.tabs || [];
      for (let i = 0; i < tabs.length; i++) {
        const arr: Block[] = tabs[i].blocks || [];
        if (arr.some((x) => x.id === id)) return setNestedArray(b, 'tabs', i, arr.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      }
    }
    return b;
  });
}

/** Duplicate a block in place (right after the original), wherever it lives. */
export function duplicateBlockById(tree: Block[], id: string): Block[] {
  const loc = locateBlock(tree, id);
  if (!loc) return tree;
  const clone = (b: Block): Block => ({ ...b, id: newId(), props: JSON.parse(JSON.stringify(b.props)), style: JSON.parse(JSON.stringify(b.style)) });
  if (loc.level === 'top') {
    const i = tree.findIndex((b) => b.id === id);
    if (i < 0) return tree;
    const copy = clone(tree[i]);
    return [...tree.slice(0, i + 1), copy, ...tree.slice(i + 1)];
  }
  return tree.map((b) => {
    if (b.id !== loc.containerId) return b;
    const arr = getNestedArray(b, loc.key, loc.index);
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return b;
    const copy = clone(arr[i]);
    return setNestedArray(b, loc.key, loc.index, [...arr.slice(0, i + 1), copy, ...arr.slice(i + 1)]);
  });
}

/** Deep-clone a block for insertion from an EXTERNAL source — currently only the Phase 6
 *  "My blocks" reusable-section library (ধাপ ৬) — regenerating the block's own id AND, recursively,
 *  every nested child id inside a columns/tabs container. This is deliberately a different (and
 *  stronger) guarantee than `duplicateBlockById` above, which only regenerates the duplicated
 *  block's own id and deep-clones its props/style as-is (nested children keep their original ids,
 *  which is fine there since a block only has one copy on the page at a time before duplicating).
 *  A "My block" is meant to be inserted an unlimited number of times, on this page or any other, so
 *  every level must get a fresh id or two inserted copies (or an inserted copy alongside the
 *  original page it was first saved from) would collide. */
export function cloneBlockWithNewIds(block: Block): Block {
  const cloned: Block = { ...block, id: newId(), props: JSON.parse(JSON.stringify(block.props)), style: JSON.parse(JSON.stringify(block.style)) };
  if (cloned.type === 'columns' && Array.isArray(cloned.props.columns)) {
    cloned.props = { ...cloned.props, columns: cloned.props.columns.map((c: { blocks?: Block[] }) => ({ ...c, blocks: (c.blocks || []).map(cloneBlockWithNewIds) })) };
  }
  if (cloned.type === 'tabs' && Array.isArray(cloned.props.tabs)) {
    cloned.props = { ...cloned.props, tabs: cloned.props.tabs.map((t: { blocks?: Block[] }) => ({ ...t, blocks: (t.blocks || []).map(cloneBlockWithNewIds) })) };
  }
  return cloned;
}

export function newBlockId(): string {
  return newId();
}

/** The sibling array a block currently lives in (top-level tree, or a specific column's/tab's
 *  own block list) -- used by moveBlockUp/Down to swap a block with its immediate neighbour
 *  without the caller needing to know which level it's at. */
function siblingsAt(tree: Block[], loc: Location): Block[] {
  if (loc.level === 'top') return tree;
  const container = tree.find((b) => b.id === loc.containerId);
  return container ? getNestedArray(container, loc.key, loc.index) : [];
}

/** Swap a block with the sibling immediately before/after it, wherever it lives (top-level or
 *  nested in a column/tab). A no-op at either end of its sibling list. */
function moveWithinSiblings(tree: Block[], id: string, direction: -1 | 1): Block[] {
  const loc = locateBlock(tree, id);
  if (!loc) return tree;
  const siblings = siblingsAt(tree, loc);
  const i = siblings.findIndex((b) => b.id === id);
  if (i < 0) return tree;
  const targetIndex = i + direction;
  if (targetIndex < 0 || targetIndex >= siblings.length) return tree; // already at an end
  // Moving "down" (direction +1) must land just after the next sibling, i.e. before the one
  // after that (or appended, if the next sibling is last) -- moveBlockTo always inserts BEFORE
  // beforeId, so swapping with the very next item means targeting two slots ahead.
  const beforeId = direction === -1 ? siblings[targetIndex].id : (siblings[targetIndex + 1]?.id ?? null);
  return moveBlockTo(tree, id, loc, beforeId);
}

export function moveBlockUp(tree: Block[], id: string): Block[] {
  return moveWithinSiblings(tree, id, -1);
}

export function moveBlockDown(tree: Block[], id: string): Block[] {
  return moveWithinSiblings(tree, id, 1);
}

/** Every block in the tree, top-level and nested, flattened -- used by the pre-publish audit to
 *  check for the presence of a type (e.g. 'orderform') anywhere on the page regardless of nesting. */
export function flattenTree(tree: Block[]): Block[] {
  const out: Block[] = [];
  for (const b of tree) {
    out.push(b);
    if (b.type === 'columns') for (const c of b.props.columns || []) out.push(...flattenTree((c as { blocks?: Block[] }).blocks || []));
    if (b.type === 'tabs') for (const t of b.props.tabs || []) out.push(...flattenTree((t as { blocks?: Block[] }).blocks || []));
  }
  return out;
}
