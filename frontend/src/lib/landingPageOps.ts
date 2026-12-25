// Phase 2 (spec-driven landing-page builder completion, ধাপ ২৩+ in
// claude/reseller-pos-subscription-landingpage-plan.md): pure, framework-free data-manipulation
// functions for the landing-page block tree and its styles, matching the function set the user's
// spec calls `lib/lp/ops.ts`.
//
// These are thin, well-tested wrappers around the tree-mutation logic that already ships in
// `components/landing-pages/blockTree.ts` and is actually wired into `LandingPageBuilder.tsx` --
// not a parallel reimplementation. The point of this file is to expose that logic under the
// spec's exact function names/shapes (and add the handful of things that didn't exist yet:
// `effectiveStyle`, `patchStyleFor`, `resetDevice`, `setByPath`, a reusable `history` stack, and
// adapters for section/column-span concepts the current schema doesn't literally have) so a
// future phase (the builder UI rewrite, Phases 3/5) can consume one coherent ops module instead
// of reaching into blockTree.ts directly.
//
// Naming note on "device": the spec's prose uses desktop/tablet/mobile, with an un-suffixed
// `style` meaning the desktop-first base and `style.t`/`style.m` as overrides going down in
// width. The system actually shipped (and live, with real traffic) is mobile-first: `style.base`
// is the always-applied fallback (<640px and upward), `style.tablet` overrides it only in the
// 640-859px range, and `style.desktop` overrides it at >=860px -- rendered via real CSS media
// queries in LandingPageRenderer's `styleToCss`, not a JS merge. This file uses the real,
// shipped breakpoint vocabulary (`StyleBreakpoint` = 'base' | 'tablet' | 'desktop') rather than
// inventing a parallel desktop/tablet/mobile vocabulary that doesn't match any actual renderer
// behaviour -- adapting to the spec's *capability* (every field independently overridable per
// breakpoint, with a working fallback and reset), not its literal naming, since the naming
// doesn't fit how this app's styles are mobile-first.
import {
  Block, BlockType, BlockStyle, StyleBreakpoint, LandingPageTheme, defaultBlock,
} from '@/components/landing-pages/types';
import {
  Location, locateBlock, findBlock, removeBlockById, insertBlockAt, moveBlockTo,
  updateBlockById, duplicateBlockById, newBlockId,
} from '@/components/landing-pages/blockTree';

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

/** The node's own type discriminator -- `kindOf` from the spec. For this schema a "node" in the
 *  tree is always a Block (there's no separate Section/Column/Widget node type to discriminate). */
export function kindOf(node: Block): BlockType {
  return node.type;
}

/** Immutable deep-set by path (dot-string or array of keys/indices), pure and generic -- not tied
 *  to the Block schema, usable for any plain-object/array structure. Missing intermediate objects
 *  are created as `{}` (or `[]` if the next key looks like an array index); existing structure
 *  everywhere else in the tree is left untouched (same object/array references), so callers that
 *  do `===` identity checks (e.g. React) still see the unaffected branches as unchanged. */
export function setByPath<T = any>(obj: T, path: string | Array<string | number>, value: unknown): T {
  const keys = Array.isArray(path) ? path : path.split('.').filter((k) => k !== '');
  if (keys.length === 0) return value as T;
  const clone = (node: any): any => {
    if (Array.isArray(node)) return [...node];
    if (node && typeof node === 'object') return { ...node };
    return {};
  };
  const root = clone(obj);
  let cur: any = root;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    const existing = cur[k as any];
    const next = clone(existing);
    cur[k as any] = next;
    cur = next;
  }
  cur[keys[keys.length - 1] as any] = value;
  return root;
}

// ---------------------------------------------------------------------------
// Node (block) mutation -- thin aliases over blockTree.ts, under the spec's names
// ---------------------------------------------------------------------------

/** Replace a block (wherever it lives) with a patched copy. `updateNode` from the spec. */
export function updateNode(tree: Block[], id: string, patch: Partial<Block>): Block[] {
  return updateBlockById(tree, id, patch);
}

/** Shallow-merge into a block's `props`. */
export function setProps(tree: Block[], id: string, props: Record<string, any>): Block[] {
  const node = findBlock(tree, id);
  if (!node) return tree;
  return updateBlockById(tree, id, { props: { ...node.props, ...props } });
}

/** Shallow-merge into a block's base style (the always-applied, mobile-first style). */
export function patchStyle(tree: Block[], id: string, patch: Partial<BlockStyle>): Block[] {
  const node = findBlock(tree, id);
  if (!node) return tree;
  return updateBlockById(tree, id, { style: { ...node.style, base: { ...node.style.base, ...patch } } });
}

/** Shallow-merge into a block's style at a specific breakpoint ('base' | 'tablet' | 'desktop'),
 *  creating that breakpoint's override object if it doesn't exist yet. `patchStyleFor` from the
 *  spec. */
export function patchStyleFor(tree: Block[], id: string, device: StyleBreakpoint, patch: Partial<BlockStyle>): Block[] {
  const node = findBlock(tree, id);
  if (!node) return tree;
  if (device === 'base') return patchStyle(tree, id, patch);
  const current = node.style[device] || {};
  return updateBlockById(tree, id, { style: { ...node.style, [device]: { ...current, ...patch } } });
}

/** Clear a device's overrides entirely (back to inheriting `base`). For `device === 'base'` this
 *  resets the base style itself to empty, matching the spec's "reset this device" semantics
 *  rather than being a no-op. */
export function resetDevice(tree: Block[], id: string, device: StyleBreakpoint): Block[] {
  const node = findBlock(tree, id);
  if (!node) return tree;
  if (device === 'base') return updateBlockById(tree, id, { style: { ...node.style, base: {} } });
  return updateBlockById(tree, id, { style: { ...node.style, [device]: undefined } });
}

/** Resolve the effective, flattened style for a given breakpoint -- what the block actually looks
 *  like there, as a plain object, without needing to read generated CSS. Mirrors the real cascade
 *  `LandingPageRenderer`'s `styleToCss` produces via media queries: `tablet`/`desktop` override
 *  `base` per-field (not a full replacement), and `base` alone is the result for `'base'`. Useful
 *  for anything that needs a merged snapshot rather than relying on the browser's CSS cascade --
 *  e.g. a future non-DOM preview, or tooling that inspects "what does this look like on mobile". */
export function effectiveStyle(style: Block['style'], device: StyleBreakpoint): BlockStyle {
  if (device === 'base') return { ...style.base };
  return { ...style.base, ...(style[device] || {}) };
}

/** Generic node patch alias (spec's `patchNode`) -- identical to `updateNode`; kept as a separate
 *  export since the spec lists both names and a future caller may reach for either. */
export const patchNode = updateNode;

/** A brand-new block of the given type, with a fresh id and that type's content defaults.
 *  `fresh` from the spec. */
export function fresh(type: BlockType): Block {
  return defaultBlock(type);
}

/** Move a block (by id, from wherever it currently lives) to a new location, before `beforeId`
 *  (or appended if null/not found). Covers every direction blockTree.ts already supports:
 *  top-to-top reorder, into/out of a column or tab, and between two different columns/tabs. */
export function moveNode(tree: Block[], id: string, toLoc: Location, beforeId: string | null): Block[] {
  return moveBlockTo(tree, id, toLoc, beforeId);
}

/** Duplicate a block in place, wherever it lives. */
export function duplicateNode(tree: Block[], id: string): Block[] {
  return duplicateBlockById(tree, id);
}

/** Remove a block by id from wherever it lives. Unlike blockTree's `removeBlockById` (which also
 *  returns the removed node, useful internally for move operations), this returns just the new
 *  tree, matching the spec's single-return `removeNode` shape. */
export function removeNode(tree: Block[], id: string): Block[] {
  const [next] = removeBlockById(tree, id);
  return next;
}

/** Insert an existing block at a location, before `beforeId` (or appended). `insertWidget` from
 *  the spec -- "widget" here is this schema's `Block` (there's no separate Section/Column/Widget
 *  node hierarchy; see the module doc comment). */
export function insertWidget(tree: Block[], loc: Location, block: Block, beforeId: string | null = null): Block[] {
  return insertBlockAt(tree, loc, block, beforeId);
}

/** Move an existing block to a new location (within a column, or across two different
 *  columns/tabs, or in/out of top-level) -- `moveWidget` from the spec. Identical to `moveNode`;
 *  exposed under both names since the spec uses "widget" and "node" somewhat interchangeably. */
export const moveWidget = moveNode;

// ---------------------------------------------------------------------------
// Section / column-span adapters
// ---------------------------------------------------------------------------
//
// The spec's model has an explicit Section -> Column (12-grid span) -> Widget hierarchy. This
// schema does not: the tree is a flat top-level array of blocks, and the only nesting is one
// level deep, inside a 'columns' (or 'tabs') block's own props (see blockTree.ts's doc comment).
// A 'columns' block's columns are currently equal-width (an implicit `count`-based split, no
// per-column span), not a 12-unit grid.
//
// Rather than silently pretend this is the same thing, these three functions are honest, minimal
// adapters for Phase 2's actual scope (data model + pure ops, no renderer/editor UI changes):
//  - `addSection` treats "a section" as "a new top-level block" (the closest existing concept --
//    every top-level entry in the flat tree already behaves like an independent page section for
//    ordering purposes).
//  - `moveSectionTo` is an alias for reordering a top-level block.
//  - `setColumnSpans` is new: it adds an optional, additive `span` (out of 12) to each column of a
//    'columns' block, defaulting to an even split when unset, so existing pages are unaffected
//    and this is ready for a future renderer to actually honour the span once that UI/CSS work
//    happens (deferred to Phase 3/5, per this phase's scope -- LandingPageRenderer's columns CSS
//    was not touched in this pass and still renders an even split regardless of `span`).

/** Insert a new top-level block (the closest existing concept to "a section") before `beforeId`,
 *  or appended if null/not found. */
export function addSection(tree: Block[], block: Block, beforeId: string | null = null): Block[] {
  return insertBlockAt(tree, { level: 'top' }, block, beforeId);
}

/** Reorder a top-level block to a new position, before `beforeId` (or appended). A thin, named
 *  alias over `moveNode` restricted to the top level, for callers that think in terms of
 *  "sections" rather than "blocks". */
export function moveSectionTo(tree: Block[], id: string, beforeId: string | null): Block[] {
  return moveNode(tree, id, { level: 'top' }, beforeId);
}

/** Set each column's width, in twelfths (e.g. `[8, 4]` for an 8/4 split), on a 'columns' block.
 *  `spans` must have the same length as the block's existing `columns` array (mismatched lengths
 *  are a no-op, since a span list that doesn't match the actual column count would silently
 *  corrupt layout). Spans are additive data only in this pass -- see the module doc above; no
 *  renderer currently reads this field. */
export function setColumnSpans(tree: Block[], id: string, spans: number[]): Block[] {
  const node = findBlock(tree, id);
  if (!node || node.type !== 'columns') return tree;
  const columns = node.props.columns || [];
  if (columns.length !== spans.length) return tree;
  const next = columns.map((c: any, i: number) => ({ ...c, span: spans[i] }));
  return updateBlockById(tree, id, { props: { ...node.props, columns: next } });
}

// ---------------------------------------------------------------------------
// Undo/redo history
// ---------------------------------------------------------------------------
//
// `LandingPageBuilder.tsx` already has an inline, working undo/redo stack (two component-local
// `useState<Block[][]>` arrays, capped at 20 entries) -- this is NOT a replacement wired into
// that component in this pass (that would be editor-UI surgery, out of Phase 2's scope). This is
// the spec's `history: past/present/future, max ~60` as a standalone, framework-free, fully
// unit-tested utility, so a future phase can adopt it (and its slightly larger 60-step cap)
// without reinventing the stack-management logic at that point.

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

const HISTORY_MAX = 60;

export function createHistory<T>(initial: T): History<T> {
  return { past: [], present: initial, future: [] };
}

/** Record a new present value, pushing the previous present onto `past` (capped at ~60) and
 *  clearing `future` (a fresh edit invalidates any redo chain). */
export function pushHistory<T>(h: History<T>, next: T): History<T> {
  return { past: [...h.past.slice(-(HISTORY_MAX - 1)), h.present], present: next, future: [] };
}

export function undoHistory<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  const prev = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future].slice(0, HISTORY_MAX) };
}

export function redoHistory<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  const [next, ...rest] = h.future;
  return { past: [...h.past, h.present].slice(-HISTORY_MAX), present: next, future: rest };
}

export function canUndo<T>(h: History<T>): boolean {
  return h.past.length > 0;
}

export function canRedo<T>(h: History<T>): boolean {
  return h.future.length > 0;
}
