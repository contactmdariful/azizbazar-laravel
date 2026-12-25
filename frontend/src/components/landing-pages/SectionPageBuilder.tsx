// The editor page component that wires SectionPageRenderer's edit hooks to real state mutations --
// undo/redo history, selection, and the already-tested pure ops in sectionOps.ts. Ported in spirit
// from Zabely's LandingPageEditor.tsx (322 lines), but intentionally much smaller for this first
// slice: a left-hand Undo/Redo + Add-section + Add-widget palette, keyboard shortcuts (Ctrl+Z /
// Ctrl+Shift+Z / Ctrl+Y for undo/redo, Delete/Backspace to remove the selected node when not
// typing), and the canvas itself.
//
// Deliberately NOT in this slice (each is its own, later piece, same as the widget porting):
//  - A Layers tree panel (can likely adapt the existing v1 LayersPanel.tsx pattern).
//  - A Settings/Inspector panel per widget type -- Zabely's own equivalent is 354 lines on its own.
//  - Page-level settings (theme colours, font, SEO, custom CSS), device-width preview, Publish and
//    History (version-restore) dialogs, and the AI tab.
//  - Wiring this into Aziz Bazar's actual admin routes/pages and the live public page -- that is
//    its own, separate, more carefully isolated slice once this editor itself is solid.
//
// The Add-"palette" here is a plain button list covering a representative subset of widget types,
// not yet every one of the 31 with icons and categories (also a later slice); each button both
// click-inserts into the current target column and is drag-droppable (matching the renderer's own
// drag/drop handling) so it already composes correctly with the full set once the real palette
// lands.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Monitor, Smartphone, Tablet } from 'lucide-react';
import SectionPageRenderer from './SectionPageRenderer';
import type { SectionEditHooks } from './SectionPageRenderer';
import { SectionLayersPanel } from './SectionLayersPanel';
import SectionInspector from './SectionInspector';
import SectionThemePanel from './SectionThemePanel';
import { findSectionColumn, findSectionWidget, WIDGET_LABELS } from './sectionModel';
import type { SectionPageContent, SectionTheme, WidgetType } from './sectionModel';
import type { LpProduct } from './LandingPageRenderer';
import {
  addSection, duplicateSectionNode, insertSectionWidget, moveSectionNode, moveSectionWidget,
  patchPageTheme, removeSectionNode, sectionHist, setSectionProps,
} from './sectionOps';
import type { SectionHistory } from './sectionOps';
import { newEmptySection, newSectionWidget } from './sectionPresets';

export interface SectionPageBuilderProps {
  initialContent: SectionPageContent;
  onSave?: (content: SectionPageContent) => void | Promise<void>;
  /** Fires on every content change (every edit, not just explicit Saves) -- lets a host page (e.g.
   *  SectionPageBuilderPage's own top-bar Save/Publish/Unpublish buttons) keep a live ref of the
   *  current content without this component needing to become a fully controlled one. */
  onChange?: (content: SectionPageContent) => void;
  /** Widget types shown in the quick Add palette. Defaults to a small, representative subset --
   *  the full categorized palette (all 31 types, icons) is a later slice. */
  paletteTypes?: WidgetType[];
  /** Attached products, for the canvas's own `price`/`checkout` widgets to preview against -- the
   *  host page (SectionPageBuilderPage) owns the actual product-picker UI and set_products save. */
  products?: LpProduct[];
  comboPrice?: number | null;
}

const DEFAULT_PALETTE: WidgetType[] = ['heading', 'text', 'image', 'button', 'spacer', 'divider'];

// Preview-only canvas widths -- these never affect the stored content or the public page, they
// just constrain SectionPageRenderer's root width so its container-query breakpoints (@container,
// not @media -- see sectionDeviceRules) kick in exactly as they would at that real device width.
// Mirrors LandingPageBuilder.tsx's own PREVIEW_DEVICES widths (375/768), but no iframe/viewport is
// needed here since v2 pages carry no raw custom CSS/HTML to sandbox -- plain container width does
// the same job natively.
const PREVIEW_DEVICES = {
  mobile: { width: 375, icon: Smartphone, label: 'Mobile' },
  tablet: { width: 768, icon: Tablet, label: 'Tablet' },
  desktop: { width: undefined, icon: Monitor, label: 'Desktop' },
} as const;
type PreviewDevice = keyof typeof PREVIEW_DEVICES;

export default function SectionPageBuilder({ initialContent, onSave, onChange, paletteTypes = DEFAULT_PALETTE, products, comboPrice }: SectionPageBuilderProps) {
  const [hist, setHist] = useState<SectionHistory>(() => sectionHist.init(initialContent));
  const [selected, setSelected] = useState<string | null>(null);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>('desktop');
  const content = hist.present;

  const apply = useCallback((next: SectionPageContent) => setHist((h) => sectionHist.push(h, next)), []);

  useEffect(() => { onChange?.(content); }, [content, onChange]);

  const onSelect = useCallback((id: string) => setSelected(id), []);

  // Generalized prop setter -- `value` is `unknown` so the Settings panel can commit a number
  // (spacer height), not just the plain strings the canvas's own inline text editing ever produces.
  // SectionEditHooks.onText itself is typed to take only a string; a function whose own parameter
  // is unknown still satisfies that narrower contract (it accepts every string too), so it's used
  // for both without a second, separate handler.
  const setProp = useCallback((widgetId: string, path: string, value: unknown) => {
    setHist((h) => sectionHist.push(h, setSectionProps(h.present, widgetId, path, value)));
  }, []);
  const onText: SectionEditHooks['onText'] = setProp;

  const setTheme = useCallback((patch: Partial<SectionTheme>) => {
    setHist((h) => sectionHist.push(h, patchPageTheme(h.present, patch)));
  }, []);

  const onAction = useCallback((id: string, action: 'up' | 'down' | 'dup' | 'del') => {
    setHist((h) => {
      if (action === 'up' || action === 'down') return sectionHist.push(h, moveSectionNode(h.present, id, action));
      if (action === 'dup') {
        const { content: next, newId } = duplicateSectionNode(h.present, id);
        queueMicrotask(() => setSelected(newId));
        return sectionHist.push(h, next);
      }
      // 'del'
      queueMicrotask(() => setSelected((s) => (s === id ? null : s)));
      return sectionHist.push(h, removeSectionNode(h.present, id));
    });
  }, []);

  const onDrop = useCallback((colId: string, index: number, data: { kind: 'new'; type: string } | { kind: 'move'; id: string }) => {
    setHist((h) => {
      if (data.kind === 'new') return sectionHist.push(h, insertSectionWidget(h.present, colId, index, newSectionWidget(data.type as WidgetType)));
      return sectionHist.push(h, moveSectionWidget(h.present, data.id, colId, index));
    });
  }, []);

  // Where a palette click inserts: the column of the currently selected node (the column itself,
  // or a selected widget's parent column), falling back to the last column of the last section.
  const targetColumnId = useMemo((): string | null => {
    if (selected) {
      const col = findSectionColumn(content, selected);
      if (col) return col.column.id;
      const w = findSectionWidget(content, selected);
      if (w) return w.column.id;
    }
    const last = content.sections[content.sections.length - 1];
    const lastCol = last?.columns[last.columns.length - 1];
    return lastCol?.id ?? null;
  }, [content, selected]);

  const addWidget = useCallback((type: WidgetType) => {
    if (!targetColumnId) return;
    const col = findSectionColumn(content, targetColumnId);
    const index = col ? col.column.widgets.length : 0;
    const w = newSectionWidget(type);
    apply(insertSectionWidget(content, targetColumnId, index, w));
    setSelected(w.id);
  }, [apply, content, targetColumnId]);

  const addSectionAtEnd = useCallback(() => {
    const s = newEmptySection([12]);
    apply(addSection(content, s));
    setSelected(s.id);
  }, [apply, content]);

  const undo = useCallback(() => setHist((h) => sectionHist.undo(h)), []);
  const redo = useCallback(() => setHist((h) => sectionHist.redo(h)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // e.target is the Window object itself when the shortcut fires with nothing focused (no
      // getAttribute/tagName there), so only treat it as "typing" when it's really an element.
      const t = e.target instanceof HTMLElement ? e.target : null;
      // jsdom doesn't reliably compute `isContentEditable`, so check the attribute too.
      const typing = !!t && (t.isContentEditable || t.getAttribute('contenteditable') === 'true' || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (!typing && selected && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        onAction(selected, 'del');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, undo, redo, onAction]);

  const hooks = useMemo<SectionEditHooks>(() => ({ selected, onSelect, onText, onAction, onDrop }), [selected, onSelect, onText, onAction, onDrop]);

  return (
    <div className="lp2-builder" style={{ display: 'grid', gridTemplateColumns: '220px 1fr 260px', minHeight: 400 }}>
      <aside style={{ borderRight: '1px solid #e5e7eb', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={undo} disabled={!hist.past.length}>Undo</button>
          <button type="button" onClick={redo} disabled={!hist.future.length}>Redo</button>
        </div>
        <button type="button" onClick={addSectionAtEnd}>+ Section</button>
        <div style={{ display: 'grid', gap: 6 }}>
          {paletteTypes.map((type) => (
            <button
              key={type}
              type="button"
              draggable
              onDragStart={(e) => { e.dataTransfer.setData('text/lp2', JSON.stringify({ kind: 'new', type })); e.dataTransfer.effectAllowed = 'copy'; }}
              onClick={() => addWidget(type)}
            >
              + {WIDGET_LABELS[type] || type}
            </button>
          ))}
        </div>
        <div style={{ flex: 1, overflow: 'auto', borderTop: '1px solid #e5e7eb', paddingTop: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', marginBottom: 4 }}>Layers</div>
          <SectionLayersPanel sections={content.sections} selectedId={selected} onSelect={onSelect} onRemove={(id) => onAction(id, 'del')} />
        </div>
        {onSave && <button type="button" onClick={() => onSave(content)}>Save</button>}
      </aside>
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 4, justifyContent: 'center', padding: '8px 0', borderBottom: '1px solid #e5e7eb' }}>
          {(Object.keys(PREVIEW_DEVICES) as PreviewDevice[]).map((d) => {
            const Icon = PREVIEW_DEVICES[d].icon;
            return (
              <button
                key={d}
                type="button"
                title={PREVIEW_DEVICES[d].label}
                aria-label={PREVIEW_DEVICES[d].label}
                aria-pressed={previewDevice === d}
                onClick={() => setPreviewDevice(d)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', fontSize: 11, borderRadius: 6,
                  border: '1px solid #e5e7eb', background: previewDevice === d ? '#111827' : '#fff', color: previewDevice === d ? '#fff' : '#111827', cursor: 'pointer',
                }}
              >
                <Icon size={14} />
              </button>
            );
          })}
        </div>
        <div style={{ flex: 1, overflow: 'auto', display: 'flex', justifyContent: 'center' }} onClick={() => setSelected(null)}>
          <SectionPageRenderer content={content} edit={hooks} width={PREVIEW_DEVICES[previewDevice].width} products={products} comboPrice={comboPrice} />
        </div>
      </div>
      <aside style={{ borderLeft: '1px solid #e5e7eb', padding: 12, overflow: 'auto' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', marginBottom: 8 }}>{selected ? 'Settings' : 'Theme'}</div>
        {selected
          ? <SectionInspector content={content} selectedId={selected} onProp={setProp} />
          : <SectionThemePanel theme={content.theme} onChange={setTheme} />}
      </aside>
    </div>
  );
}
