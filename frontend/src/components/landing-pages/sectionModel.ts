// Zabely parity (ধাপ ৩২+, "full builder-architecture clone", user's explicit choice over a
// template-only swap): Section -> Column (12-grid span) -> Widget data model, ported field-for-
// field from Zabely's own `frontend/src/lib/lp/model.ts` (read-only reference repo).
//
// This is DELIBERATELY NOT WIRED into the existing builder/renderer/public page yet -- it is a
// new, additive, unused-so-far module. Aziz Bazar's `landing_pages.tree` column is already
// schemaless JSON (see backend/database/migrations/2026_12_23_000001_create_landing_pages_tables.php),
// so a v2, section-based page can be stored in the exact same column as today's flat block-tree
// (v1) pages, discriminated by `isSectionContent()` below -- exactly the pattern Zabely's own
// `isV2()` helper uses. That coexistence is what lets this be built, tested and committed in safe,
// reviewable slices instead of one big-bang schema replacement on a live, revenue-generating site:
// this slice is the data model and its pure operations only. Wiring an actual Section-based editor
// UI and public renderer on top of it, migrating/porting Zabely's template catalog to it, and
// retiring Aziz Bazar's current flat-block templates are later, separate slices.
//
// Naming: kept distinct from the existing flat-tree `Block`/`BlockType` (types.ts) so neither model
// is ever confused with the other at the type level; existing pages/components are completely
// unaffected by this file's existence.

export type WidgetType =
  | 'heading' | 'text' | 'image' | 'video' | 'button' | 'icon-box' | 'icon-list' | 'gallery' | 'review' | 'faq'
  | 'price' | 'countdown' | 'badge' | 'spacer' | 'divider' | 'compare' | 'checkout' | 'html'
  | 'slider' | 'reviews' | 'marquee' | 'stockbar' | 'table' | 'pricetiles' | 'cards' | 'matrix'
  | 'counter' | 'steps' | 'tabs' | 'popup' | 'vreviews';

/** Per-field style. Desktop is the base; `t` (tablet, 720-1023px) and `m` (mobile, under 720px)
 *  hold per-device overrides -- the OPPOSITE direction from Aziz Bazar's existing mobile-first
 *  base/tablet/desktop `BlockStyle` (types.ts), matching Zabely's own scheme exactly for this model. */
export interface SectionStyle {
  color?: string; size?: number; weight?: number; align?: 'left' | 'center' | 'right'; italic?: boolean;
  lineHeight?: number; letterSpacing?: number; font?: 'inherit' | 'hind' | 'serif' | 'sans' | 'display' | 'anek' | 'tiro' | 'galada' | 'mina';
  bg?: string; bgImage?: string; bgBlur?: number; gap?: number; overlay?: number;
  padT?: number; padR?: number; padB?: number; padL?: number; marT?: number; marB?: number;
  radius?: number; borderW?: number; borderColor?: string; shadow?: 0 | 1 | 2 | 3;
  maxW?: number; hide?: boolean; minH?: number;
  accent?: string; accentText?: string; surface?: string;
  span?: number; cols?: number;
  ratio?: string; layout?: 'row' | 'stack'; opacity?: number;
  gradA?: string; gradB?: string; gradC?: string; gradAngle?: number; gradType?: 'linear' | 'radial'; textGrad?: boolean;
  anim?: 'fade' | 'up' | 'down' | 'left' | 'right' | 'zoom' | 'flip' | 'bounce' | 'blur' | 'rise' | 'rotate'; animDur?: number; animDelay?: number;
  stagger?: boolean;
  parallax?: boolean;
  loop?: 'pulse' | 'float' | 'shake' | 'glow' | 'swing' | 'spin' | 'cta' | 'heartbeat' | 'wobble'; hover?: 'lift' | 'scale' | 'glow' | 'tilt' | 'shine';
  deco?: 'hero' | 'dots' | 'load' | 'offer';
  t?: Omit<SectionStyle, 't' | 'm'>; m?: Omit<SectionStyle, 't' | 'm'>;
}
export type SectionDevice = 'desktop' | 'tablet' | 'mobile';

export interface SectionWidget { id: string; type: WidgetType; props: Record<string, any>; style: SectionStyle }
export interface SectionColumn { id: string; span: number; valign?: 'start' | 'center' | 'end'; widgets: SectionWidget[]; style: SectionStyle }
export interface Section {
  id: string; name?: string; columns: SectionColumn[]; style: SectionStyle;
  maxW: number; gap: number; reverseM?: boolean;
}

export interface SectionTheme {
  bg: string; surface: string; text: string; muted: string; accent: string; accentText: string; deep: string;
  font: 'hind' | 'serif' | 'sans' | 'display' | 'anek' | 'tiro' | 'galada' | 'mina'; radius: number; dark?: boolean;
}

/** The v2 page-content shape stored in `landing_pages.tree` when a page uses the section model.
 *  A v1 page's `tree` is a plain `Block[]` array (types.ts); this is always `{ v: 2, ... }` instead
 *  -- `isSectionContent()` below is how any reader tells the two apart. */
export interface SectionPageContent { v: 2; theme: SectionTheme; sections: Section[]; pageStyle?: SectionStyle }

export const SECTION_TOKENS = ['bg', 'surface', 'text', 'muted', 'accent', 'accentText', 'deep', 'white', 'black'] as const;
export type SectionToken = (typeof SECTION_TOKENS)[number];

export function newSectionId(): string {
  return `s${Date.now()}${Math.random().toString(36).slice(2, 9)}`;
}

export const WIDGET_LABELS: Record<WidgetType, string> = {
  heading: 'Heading', text: 'Text', image: 'Image', video: 'Video', button: 'Button', 'icon-box': 'Icon box', 'icon-list': 'Icon list',
  gallery: 'Gallery', review: 'Review', faq: 'FAQ', price: 'Price', countdown: 'Countdown', badge: 'Badge', spacer: 'Spacer',
  divider: 'Divider', compare: 'Before / After', checkout: 'Order form', html: 'Custom HTML',
  slider: 'Image slider', reviews: 'Reviews', marquee: 'Scrolling text', stockbar: 'Stock bar', table: 'Table', pricetiles: 'Price tiles', cards: 'Photo cards', matrix: 'Comparison table',
  counter: 'Number counter', steps: 'Steps / timeline', tabs: 'Tabs', popup: 'Popup offer', vreviews: 'Video reviews',
};

/** Discriminates a v2 (section-model) `tree`/page-content value from a v1 (flat `Block[]`) one. A
 *  page record read with `tree` still a JSON *string* should be `JSON.parse`d before this check. */
export const isSectionContent = (c: any): c is SectionPageContent => !!c && c.v === 2 && Array.isArray(c.sections);

export function findSectionWidget(c: SectionPageContent, id: string) {
  for (const s of c.sections) for (const col of s.columns) {
    const i = col.widgets.findIndex((w) => w.id === id);
    if (i >= 0) return { section: s, column: col, widget: col.widgets[i], index: i };
  }
  return null;
}
export function findSectionColumn(c: SectionPageContent, id: string) {
  for (const s of c.sections) { const i = s.columns.findIndex((x) => x.id === id); if (i >= 0) return { section: s, column: s.columns[i], index: i }; }
  return null;
}
export const findSectionById = (c: SectionPageContent, id: string) => c.sections.find((s) => s.id === id) ?? null;
