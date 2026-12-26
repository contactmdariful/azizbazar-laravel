// The editor page component that wires SectionPageRenderer's edit hooks to real state mutations --
// undo/redo history, selection, and the already-tested pure ops in sectionOps.ts. Ported in spirit
// from Zabely's LandingPageEditor.tsx (322 lines): a left-hand Undo/Redo + Add-section + categorized
// Add-widget palette + Layers tree, keyboard shortcuts (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y for undo/redo,
// Delete/Backspace to remove the selected node when not typing), a device-width preview canvas, and
// a right-hand Settings/Theme panel (SectionInspector / SectionThemePanel).
//
// Page-level settings (SEO, custom CSS, Publish/History dialogs, the AI tab) and routing this into
// the admin shell live in SectionPageBuilderPage.tsx, which wraps this component.
//
// The Add-palette is a categorized icon-card grid (BASIC / PRODUCT / CONTENT), matching Zabely's own
// grouping, and covers the full 31-type WidgetType union. Each card both click-inserts into the
// current target column and is drag-droppable (matching the renderer's own drag/drop handling).
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Monitor, Smartphone, Tablet, Heading as HeadingIcon, Type, Image as ImageIcon, MousePointerClick, Tag,
  MoveVertical, Minus, DollarSign, Clock, ShoppingCart, SplitSquareHorizontal, BarChart3, LayoutGrid,
  Video, Box, ListChecks, Images, MessageSquareQuote, MessagesSquare, HelpCircle, GalleryHorizontal,
  ArrowLeftRight, Table2, LayoutPanelTop, Columns3, Hash, ListOrdered, PanelsTopLeft, MessageCircleWarning,
  Clapperboard, Code2, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import SectionPageRenderer from './SectionPageRenderer';
import type { SectionEditHooks } from './SectionPageRenderer';
import { SectionLayersPanel } from './SectionLayersPanel';
import SectionInspector from './SectionInspector';
import SectionThemePanel from './SectionThemePanel';
import { findSectionColumn, findSectionWidget, WIDGET_LABELS } from './sectionModel';
import type { SectionDevice, SectionPageContent, SectionStyle, SectionTheme, WidgetType } from './sectionModel';
import type { LpProduct } from './LandingPageRenderer';
import {
  addSection, duplicateSectionNode, insertSectionWidget, moveSectionNode, moveSectionWidget,
  patchPageStyle, patchPageTheme, patchSectionNode, patchSectionStyleFor, removeSectionNode, sectionHist, setColumnSpans, setSectionProps,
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
  /** Widget types shown in the Add palette, grouped into BASIC/PRODUCT/CONTENT. Defaults to the
   *  full 31-type set (every WidgetType) -- pass a subset to show fewer. */
  paletteTypes?: WidgetType[];
  /** Attached products, for the canvas's own `price`/`checkout` widgets to preview against -- the
   *  host page (SectionPageBuilderPage) owns the actual product-picker UI and set_products save. */
  products?: LpProduct[];
  comboPrice?: number | null;
}

const DEFAULT_PALETTE: WidgetType[] = [
  'heading', 'text', 'image', 'button', 'badge', 'spacer', 'divider',
  'price', 'countdown', 'checkout', 'compare', 'stockbar', 'pricetiles',
  'video', 'icon-box', 'icon-list', 'gallery', 'review', 'reviews', 'faq', 'slider', 'marquee',
  'table', 'cards', 'matrix', 'counter', 'steps', 'tabs', 'popup', 'vreviews', 'html',
];

// Grouped the same way Zabely's own Add panel groups its widgets -- BASIC / PRODUCT / CONTENT --
// so the palette reads as the same three sections instead of one long flat list.
const WIDGET_CATEGORIES: { label: string; types: WidgetType[] }[] = [
  { label: 'BASIC', types: ['heading', 'text', 'image', 'button', 'badge', 'spacer', 'divider'] },
  { label: 'PRODUCT', types: ['price', 'countdown', 'checkout', 'compare', 'stockbar', 'pricetiles'] },
  {
    label: 'CONTENT',
    types: [
      'video', 'icon-box', 'icon-list', 'gallery', 'review', 'reviews', 'faq', 'slider', 'marquee',
      'table', 'cards', 'matrix', 'counter', 'steps', 'tabs', 'popup', 'vreviews', 'html',
    ],
  },
];

const WIDGET_ICONS: Partial<Record<WidgetType, LucideIcon>> = {
  heading: HeadingIcon, text: Type, image: ImageIcon, button: MousePointerClick, badge: Tag,
  spacer: MoveVertical, divider: Minus,
  price: DollarSign, countdown: Clock, checkout: ShoppingCart, compare: SplitSquareHorizontal,
  stockbar: BarChart3, pricetiles: LayoutGrid,
  video: Video, 'icon-box': Box, 'icon-list': ListChecks, gallery: Images, review: MessageSquareQuote,
  reviews: MessagesSquare, faq: HelpCircle, slider: GalleryHorizontal, marquee: ArrowLeftRight,
  table: Table2, cards: LayoutPanelTop, matrix: Columns3, counter: Hash, steps: ListOrdered,
  tabs: PanelsTopLeft, popup: MessageCircleWarning, vreviews: Clapperboard, html: Code2,
};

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

  // Backs the Inspector's Style tab -- edits the currently-previewed device's style (desktop base,
  // or that device's own override), matching the device switcher below exactly. Works for a widget,
  // column or section id alike (patchSectionStyleFor/updateSectionNode match any of the three).
  const setStyle = useCallback((nodeId: string, patch: Partial<SectionStyle>, device: SectionDevice) => {
    setHist((h) => sectionHist.push(h, patchSectionStyleFor(h.present, nodeId, patch, device)));
  }, []);

  // Backs the Inspector's Content tab for a selected section/column (max width, column gap, reverse
  // on mobile, vertical align) -- a thin wrapper over patchSectionNode, same history/undo wiring as
  // every other edit here.
  const setNodeField = useCallback((nodeId: string, patch: Record<string, unknown>) => {
    setHist((h) => sectionHist.push(h, patchSectionNode(h.present, nodeId, patch)));
  }, []);

  // Backs the Inspector's section-level "Columns" layout-preset grid -- re-spreads a section to a
  // new set of 12-grid column spans, adding/removing columns as needed while keeping existing
  // widgets (overflow widgets move onto the new last column; see setColumnSpans in sectionOps.ts).
  const setSpans = useCallback((sectionId: string, spans: number[]) => {
    setHist((h) => sectionHist.push(h, setColumnSpans(h.present, sectionId, spans)));
  }, []);

  const setTheme = useCallback((patch: Partial<SectionTheme>) => {
    setHist((h) => sectionHist.push(h, patchPageTheme(h.present, patch)));
  }, []);

  const setPageStyle = useCallback((patch: Partial<SectionStyle>) => {
    setHist((h) => sectionHist.push(h, patchPageStyle(h.present, patch)));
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
    <div className="lp2-builder grid min-h-[400px]" style={{ gridTemplateColumns: '272px 1fr 260px' }}>
      <aside className="flex min-h-0 flex-col gap-3 border-r border-border p-3">
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={undo} disabled={!hist.past.length}>Undo</Button>
          <Button type="button" variant="outline" size="sm" onClick={redo} disabled={!hist.future.length}>Redo</Button>
        </div>
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={addSectionAtEnd}>+ Section</Button>
        <div className="min-h-0 flex-1 overflow-auto">
          {WIDGET_CATEGORIES.map(({ label: catLabel, types }) => {
            const shown = types.filter((t) => paletteTypes.includes(t));
            if (!shown.length) return null;
            return (
              <div key={catLabel} className="mb-3">
                <div className="mb-1.5 text-[10px] font-bold tracking-wide text-muted-foreground">{catLabel}</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {shown.map((type) => {
                    const label = WIDGET_LABELS[type] || type;
                    const Icon = WIDGET_ICONS[type];
                    return (
                      <button
                        key={type}
                        type="button"
                        draggable
                        title={label}
                        aria-label={`Add ${label}`}
                        onDragStart={(e) => { e.dataTransfer.setData('text/lp2', JSON.stringify({ kind: 'new', type })); e.dataTransfer.effectAllowed = 'copy'; }}
                        onClick={() => addWidget(type)}
                        className="flex flex-col items-center gap-1 rounded-md border border-border bg-background p-2 text-[10px] leading-tight text-foreground transition-colors hover:border-primary/40 hover:bg-accent"
                      >
                        {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                        <span className="w-full truncate text-center">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <div data-testid="lp2-layers" className="flex-none overflow-auto border-t border-border pt-2" style={{ maxHeight: '35%' }}>
          <div className="mb-1 text-[11px] font-bold text-muted-foreground">Layers</div>
          <SectionLayersPanel sections={content.sections} selectedId={selected} onSelect={onSelect} onRemove={(id) => onAction(id, 'del')} />
        </div>
        {onSave && <Button type="button" size="sm" className="w-full" onClick={() => onSave(content)}>Save</Button>}
      </aside>
      <div className="flex min-h-0 flex-col">
        <div className="flex justify-center gap-1 border-b border-border py-2">
          {(Object.keys(PREVIEW_DEVICES) as PreviewDevice[]).map((d) => {
            const Icon = PREVIEW_DEVICES[d].icon;
            const active = previewDevice === d;
            return (
              <Button
                key={d}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="icon"
                className="h-8 w-8 rounded-md"
                title={PREVIEW_DEVICES[d].label}
                aria-label={PREVIEW_DEVICES[d].label}
                aria-pressed={active}
                onClick={() => setPreviewDevice(d)}
              >
                <Icon size={14} />
              </Button>
            );
          })}
        </div>
        <div className="flex flex-1 justify-center overflow-auto" onClick={() => setSelected(null)}>
          <SectionPageRenderer content={content} edit={hooks} width={PREVIEW_DEVICES[previewDevice].width} products={products} comboPrice={comboPrice} />
        </div>
      </div>
      <aside className="overflow-auto border-l border-border p-3">
        <div className="mb-2 text-[11px] font-bold text-muted-foreground">{selected ? 'Settings' : 'Theme'}</div>
        {selected
          ? <SectionInspector content={content} selectedId={selected} onProp={setProp} onStyle={setStyle} onNodeField={setNodeField} onSetSpans={setSpans} device={previewDevice} />
          : <SectionThemePanel theme={content.theme} onChange={setTheme} pageStyle={content.pageStyle} onPageStyleChange={setPageStyle} />}
      </aside>
    </div>
  );
}
