// Pure operations on the Section/Column/Widget model (sectionModel.ts), ported field-for-field
// from Zabely's `frontend/src/lib/lp/ops.ts` (read-only reference repo). See sectionModel.ts for
// why this exists as its own, not-yet-wired module.
import {
  type SectionColumn, type SectionDevice, type SectionPageContent, type SectionStyle, type SectionWidget,
  type Section, newSectionId,
} from './sectionModel';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export type SectionNodeKind = 'section' | 'column' | 'widget';

export function sectionKindOf(c: SectionPageContent, id: string): SectionNodeKind | null {
  for (const s of c.sections) {
    if (s.id === id) return 'section';
    for (const col of s.columns) { if (col.id === id) return 'column'; if (col.widgets.some((w) => w.id === id)) return 'widget'; }
  }
  return null;
}

/** Sets obj[a][0][b] from "a.0.b". Returns a copy. */
export function setByPath<T>(obj: T, path: string, value: unknown): T {
  const out: any = clone(obj); const keys = path.split('.'); let cur = out;
  for (let i = 0; i < keys.length - 1; i++) { cur[keys[i]] ??= /^\d+$/.test(keys[i + 1]) ? [] : {}; cur = cur[keys[i]]; }
  cur[keys[keys.length - 1]] = value;
  return out;
}

export function updateSectionNode(c: SectionPageContent, id: string, fn: (n: any) => any): SectionPageContent {
  return {
    ...c,
    sections: c.sections.map((s) => (s.id === id ? fn(s) : {
      ...s,
      columns: s.columns.map((col) => (col.id === id ? fn(col) : { ...col, widgets: col.widgets.map((w) => (w.id === id ? fn(w) : w)) })),
    })),
  };
}
export const setSectionProps = (c: SectionPageContent, id: string, path: string, value: unknown) =>
  updateSectionNode(c, id, (n) => ({ ...n, props: setByPath(n.props ?? {}, path, value) }));

export const patchSectionStyle = (c: SectionPageContent, id: string, patch: Partial<SectionStyle>) =>
  updateSectionNode(c, id, (n) => {
    const style: any = { ...n.style, ...patch };
    for (const k of Object.keys(style)) if (style[k] === undefined || style[k] === '') delete style[k];
    return { ...n, style };
  });

/** Edits a style for one device only. Desktop edits the base; tablet / mobile edit that device's own overrides. */
export const patchSectionStyleFor = (c: SectionPageContent, id: string, patch: Partial<SectionStyle>, device: SectionDevice) =>
  updateSectionNode(c, id, (n) => {
    const clean = (o: any) => { for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '') delete o[k]; return o; };
    if (device === 'desktop') return { ...n, style: clean({ ...n.style, ...patch }) };
    const key = device === 'tablet' ? 't' : 'm';
    const over = clean({ ...(n.style[key] || {}), ...patch });
    const style: any = { ...n.style, [key]: over };
    if (!Object.keys(over).length) delete style[key];
    return { ...n, style };
  });

export const resetSectionDevice = (c: SectionPageContent, id: string, device: SectionDevice) =>
  updateSectionNode(c, id, (n) => { const style: any = { ...n.style }; delete style[device === 'tablet' ? 't' : 'm']; return { ...n, style }; });

/** The style a device really shows: the base plus that device's own overrides. */
export const effectiveSectionStyle = (s: SectionStyle, device: SectionDevice): SectionStyle => {
  if (device === 'desktop') { const { t, m, ...rest } = s; return rest; }
  const { t, m, ...base } = s; return { ...base, ...(device === 'tablet' ? t : m) };
};
export const patchSectionNode = (c: SectionPageContent, id: string, patch: Record<string, unknown>) =>
  updateSectionNode(c, id, (n) => ({ ...n, ...patch }));

/** Patches one or more page-level theme tokens (colours, font, radius) -- the page-level equivalent
 *  of setSectionProps, used by the Theme panel shown when nothing on the canvas is selected. */
export const patchPageTheme = (c: SectionPageContent, patch: Partial<SectionPageContent['theme']>): SectionPageContent =>
  ({ ...c, theme: { ...c.theme, ...patch } });

/** Patches the page's own background (image/colour/gradient/overlay/blur -- any SectionStyle field),
 *  read by SectionPageRenderer at the page root (`content.pageStyle`), applied under every section's
 *  own background. Same Theme panel as patchPageTheme, shown when nothing on the canvas is selected. */
export const patchPageStyle = (c: SectionPageContent, patch: Partial<SectionStyle>): SectionPageContent => {
  const style: any = { ...c.pageStyle, ...patch };
  for (const k of Object.keys(style)) if (style[k] === undefined || style[k] === '') delete style[k];
  return { ...c, pageStyle: Object.keys(style).length ? style : undefined };
};

export const freshSectionNode = <T extends Section | SectionColumn | SectionWidget>(n: T): T => {
  const x: any = clone(n); x.id = newSectionId();
  if (x.columns) x.columns.forEach((c: any, i: number) => (x.columns[i] = freshSectionNode(c)));
  if (x.widgets) x.widgets.forEach((w: any, i: number) => (x.widgets[i] = freshSectionNode(w)));
  return x;
};

function sectionListOf(c: SectionPageContent, id: string): { arr: any[]; set: (a: any[]) => SectionPageContent } | null {
  if (c.sections.some((s) => s.id === id)) return { arr: c.sections, set: (a) => ({ ...c, sections: a }) };
  for (const s of c.sections) {
    if (s.columns.some((col) => col.id === id)) return { arr: s.columns, set: (a) => updateSectionNode(c, s.id, (n) => ({ ...n, columns: a })) };
    for (const col of s.columns) if (col.widgets.some((w) => w.id === id)) return { arr: col.widgets, set: (a) => updateSectionNode(c, col.id, (n) => ({ ...n, widgets: a })) };
  }
  return null;
}

export function moveSectionNode(c: SectionPageContent, id: string, dir: 'up' | 'down'): SectionPageContent {
  const l = sectionListOf(c, id); if (!l) return c;
  const i = l.arr.findIndex((n) => n.id === id), j = dir === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= l.arr.length) return c;
  const a = [...l.arr]; [a[i], a[j]] = [a[j], a[i]]; return l.set(a);
}
export function duplicateSectionNode(c: SectionPageContent, id: string): { content: SectionPageContent; newId: string } {
  const l = sectionListOf(c, id); if (!l) return { content: c, newId: id };
  const i = l.arr.findIndex((n) => n.id === id), copy = freshSectionNode(l.arr[i]);
  const a = [...l.arr]; a.splice(i + 1, 0, copy); return { content: l.set(a), newId: copy.id };
}
export function removeSectionNode(c: SectionPageContent, id: string): SectionPageContent {
  const l = sectionListOf(c, id); if (!l) return c;
  if (l.arr.length === 1 && sectionKindOf(c, id) === 'column') return c; // a section keeps at least one column
  return l.set(l.arr.filter((n) => n.id !== id));
}
export function insertSectionWidget(c: SectionPageContent, colId: string, index: number, w: SectionWidget): SectionPageContent {
  return updateSectionNode(c, colId, (col) => { const a = [...col.widgets]; a.splice(Math.min(index, a.length), 0, w); return { ...col, widgets: a }; });
}
export function moveSectionWidget(c: SectionPageContent, id: string, colId: string, index: number): SectionPageContent {
  let w: SectionWidget | undefined; let from = -1, fromCol = '';
  for (const s of c.sections) for (const col of s.columns) { const i = col.widgets.findIndex((x) => x.id === id); if (i >= 0) { w = col.widgets[i]; from = i; fromCol = col.id; } }
  if (!w) return c;
  const without = removeSectionNode(c, id);
  const idx = fromCol === colId && from < index ? index - 1 : index;
  return insertSectionWidget(without, colId, idx, w);
}
export function addSection(c: SectionPageContent, s: Section, afterId?: string | null): SectionPageContent {
  const at = afterId ? c.sections.findIndex((x) => x.id === afterId) : -1;
  const a = [...c.sections]; a.splice(at >= 0 ? at + 1 : a.length, 0, s); return { ...c, sections: a };
}
/** The section a node belongs to. */
export function sectionOfNode(c: SectionPageContent, id: string): Section | null {
  return c.sections.find((s) => s.id === id || s.columns.some((col) => col.id === id || col.widgets.some((w) => w.id === id))) ?? null;
}
/** Re-spreads a section's columns to `spans`, keeping existing widgets (extra widgets go to the last column). */
export function setColumnSpans(c: SectionPageContent, sectionId: string, spans: number[]): SectionPageContent {
  return updateSectionNode(c, sectionId, (s: Section) => {
    const cols: SectionColumn[] = spans.map((span, i) => (s.columns[i] ? { ...s.columns[i], span } : { id: newSectionId(), span, widgets: [], style: {} }));
    const extra = s.columns.slice(spans.length).flatMap((x) => x.widgets);
    if (extra.length) cols[cols.length - 1] = { ...cols[cols.length - 1], widgets: [...cols[cols.length - 1].widgets, ...extra] };
    return { ...s, columns: cols };
  });
}

/** Undo / redo history for the editor. */
export interface SectionHistory { past: SectionPageContent[]; present: SectionPageContent; future: SectionPageContent[] }
export const sectionHist = {
  init: (c: SectionPageContent): SectionHistory => ({ past: [], present: c, future: [] }),
  push: (h: SectionHistory, c: SectionPageContent): SectionHistory => (c === h.present ? h : { past: [...h.past.slice(-60), h.present], present: c, future: [] }),
  undo: (h: SectionHistory): SectionHistory => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h),
  redo: (h: SectionHistory): SectionHistory => (h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h),
};

/** A copy of a section with new ids everywhere, ready to insert (saved blocks, pasted sections). */
export const freshSection = (s: Section): Section => freshSectionNode(s);
export function moveSectionTo(c: SectionPageContent, id: string, to: number): SectionPageContent {
  const from = c.sections.findIndex((s) => s.id === id); if (from < 0) return c;
  const a = [...c.sections]; const [s] = a.splice(from, 1);
  a.splice(Math.max(0, Math.min(a.length, to)), 0, s);
  return { ...c, sections: a };
}
