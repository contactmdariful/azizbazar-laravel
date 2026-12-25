// Phase 7: Landing Page builder — shared types for the component tree stored on
// landing_pages.tree and rendered by LandingPageRenderer, edited by LandingPageBuilder.

export type BlockType =
  | 'hero' | 'text' | 'image' | 'button' | 'countdown' | 'price'
  | 'testimonial' | 'faq' | 'trustbadges' | 'productcard' | 'orderform' | 'spacer'
  // Sub-phase 2 additions — layout primitives, media, content, social proof, commerce-adjacent:
  | 'columns' | 'divider' | 'gallery' | 'video' | 'iconbox' | 'stats' | 'tabs'
  | 'testimonialcarousel' | 'socialproofbar' | 'sharebar' | 'pricingtable' | 'stickycta'
  // Sub-phase 3 additions — Zabely parity (Performance, Templates and builder-palette audit):
  | 'badge' | 'beforeafter' | 'statgauge' | 'problemsolution' | 'numberedfeatures' | 'comparisontable'
  // Phase 3 (spec-driven completion, ধাপ ৩ — renderer) addition:
  | 'popupoffer';

export interface BlockStyle {
  // color/background/borderColor hold either a literal hex/rgba string, or the reference
  // `token:<key>` (key is a LandingPageTheme property, e.g. "token:primary"). A token reference
  // is resolved against the page's theme at render time (see styleToCss in LandingPageRenderer),
  // both in the builder preview and on the published page, so changing a theme colour later
  // repaints every block bound to it. Literal values are untouched by theme edits — token
  // binding is an opt-in per field, picked from the Style tab's colour dropdown, never a forced
  // migration of blocks that already store a literal colour.
  color?: string;
  background?: string;
  backgroundImage?: string; // url()
  backgroundOverlay?: string; // rgba overlay drawn over backgroundImage
  fontSize?: number; // px
  fontWeight?: number;
  fontFamily?: string; // CSS font stack, e.g. "'Hind Siliguri', sans-serif"
  textAlign?: 'left' | 'center' | 'right';
  paddingY?: number; // px
  paddingX?: number; // px
  marginY?: number; // px
  marginX?: number; // px
  maxWidth?: number; // px
  borderRadius?: number; // px
  borderWidth?: number; // px
  borderColor?: string;
  boxShadow?: 'none' | 'sm' | 'md' | 'lg';
  opacity?: number; // 0-100
  // Phase 3 (spec-driven completion, ধাপ ৩ — renderer): scroll-triggered entrance animation, fires
  // once via IntersectionObserver when the block first scrolls into view, and is skipped entirely
  // when the visitor's OS/browser has `prefers-reduced-motion: reduce` set. Purely additive/optional
  // -- a block with no `anim` (every block saved before this change) renders exactly as before.
  anim?: 'fade' | 'up' | 'down' | 'left' | 'right' | 'zoom';
  animDur?: number; // ms, default 500
  animDelay?: number; // ms, default 0
  // Lightweight CSS-only hover feedback (desktop/mouse only -- scoped to `@media (hover:hover)` so
  // it never triggers an awkward "stuck" state on a touch device). Optional/additive.
  hoverEffect?: 'lift' | 'scale' | 'glow';
  // Background image "feels fixed" while the page scrolls (desktop/mouse only, same `hover:hover`
  // scoping as hoverEffect -- a touch device's browser chrome makes `background-attachment:fixed`
  // behave unreliably, so this is deliberately never applied there). Requires `backgroundImage`.
  parallax?: boolean;
}

// Page-level reusable colour tokens ("Theme colours") — live-bound (see the BlockStyle doc
// comment above): a block's color/background/borderColor field can hold `token:<key>` and is
// resolved against these values at render time, both in the builder preview and on the published
// page, so editing a token repaints every block bound to it.
//
// Phase 2 (spec-driven completion, ধাপ ২৩ in the plan doc) extended this from the original 4
// tokens (primary/background/text/muted) to the full token set the spec's `theme` shape calls
// for (bg/surface/text/muted/accent/accentText/deep/font/radius/dark). This is a purely additive
// type change — every existing page's theme JSON (old 4-key shape) is still valid, since every
// new field is optional and nothing reads/writes them yet outside this file. No renderer or
// editor UI change was made to actually offer/display the new fields in this pass (that's
// Phase 3/5's job) — this only makes sure the *data model* doesn't need another breaking change
// when that UI work happens. `primary`/`background` are kept (not renamed to the spec's
// `accent`/`bg`) so existing stored pages and the current Style-tab token picker keep working
// unchanged; `accent`/`bg` are added as distinct, additional, optional tokens rather than aliases,
// to avoid any ambiguity about which one a future renderer should read.
export interface LandingPageTheme {
  /** @deprecated kept for backward compatibility with pages saved before Phase 2; prefer `accent`
   *  for new work. Still fully live-bindable via `token:primary`. */
  primary?: string;
  /** @deprecated kept for backward compatibility; prefer `bg`. Still fully live-bindable via
   *  `token:background`. */
  background?: string;
  text?: string;
  muted?: string;
  /** Page/section surface colour (cards, panels) — distinct from the page background. */
  surface?: string;
  /** Primary brand/accent colour — the spec's `theme.accent`. */
  accent?: string;
  /** Text colour used on top of an `accent`-coloured surface (e.g. button label colour). */
  accentText?: string;
  /** A deeper/darker shade of the accent colour, for hover states, borders, etc. */
  deep?: string;
  /** Page-wide default font stack, e.g. "'Hind Siliguri', sans-serif". */
  font?: string;
  /** Page-wide default border radius (px) new blocks can inherit. */
  radius?: number;
  /** Whether this page's default colour scheme is dark. Informational only in this pass — no
   *  renderer logic reads it yet. */
  dark?: boolean;
}

export const THEME_TOKEN_LABELS: Record<keyof LandingPageTheme, string> = {
  primary: 'Primary',
  background: 'Background',
  text: 'Text',
  muted: 'Muted',
  surface: 'Surface',
  accent: 'Accent',
  accentText: 'Accent text',
  deep: 'Deep (accent shade)',
  font: 'Font',
  radius: 'Radius',
  dark: 'Dark mode',
};

/** Token keys that hold a colour value and can be bound to a block's colour fields via
 *  `token:<key>` — excludes the non-colour tokens (`font`, `radius`, `dark`). The Style tab's
 *  `ColorField` should offer only these, not the whole `LandingPageTheme` key set. */
export const THEME_COLOR_TOKEN_KEYS: Array<keyof LandingPageTheme> = [
  'primary', 'background', 'text', 'muted', 'surface', 'accent', 'accentText', 'deep',
];

export interface Block {
  id: string;
  type: BlockType;
  props: Record<string, any>;
  // "base" applies everywhere (mobile-first, <640px and as the fallback for every wider screen);
  // "tablet" overrides it only in the 640-859px range; "desktop" overrides base at >=860px (the
  // original two-level breakpoint — unchanged so pages saved before "tablet" existed keep
  // rendering identically). Each is independently optional: a block can have a tablet-only
  // override with no desktop override, or vice versa.
  style: { base: BlockStyle; tablet?: BlockStyle; desktop?: BlockStyle };
}

export type StyleBreakpoint = 'base' | 'tablet' | 'desktop';

export const BLOCK_LABELS: Record<BlockType, string> = {
  hero: 'Hero banner',
  text: 'Text',
  image: 'Image',
  button: 'Button / CTA',
  countdown: 'Countdown timer',
  price: 'Price & savings',
  testimonial: 'Testimonial',
  faq: 'FAQ',
  trustbadges: 'Trust badges',
  productcard: 'Product card (auto)',
  orderform: 'Order form (auto)',
  spacer: 'Spacer',
  columns: 'Columns (2–4)',
  divider: 'Divider',
  gallery: 'Image gallery',
  video: 'Video embed',
  iconbox: 'Icon + text box',
  stats: 'Stats counter',
  tabs: 'Tabs',
  testimonialcarousel: 'Testimonial carousel',
  socialproofbar: 'Social proof bar',
  sharebar: 'Share / follow icons',
  pricingtable: 'Pricing table',
  stickycta: 'Sticky CTA bar',
  badge: 'Badge',
  beforeafter: 'Before / After slider',
  statgauge: 'Stat gauge',
  problemsolution: 'Problem → Solution',
  numberedfeatures: 'Numbered feature list',
  comparisontable: 'Comparison table',
  popupoffer: 'Popup offer',
};

// Grouped palette (matches Zabely's BASIC/PRODUCT/CONTENT grouping) — purely a display grouping for
// the builder's "Add block" panel; the tree itself stays a flat, ungrouped array of block types.
export const BLOCK_GROUPS: { label: string; types: BlockType[] }[] = [
  { label: 'BASIC', types: ['hero', 'text', 'image', 'button', 'spacer', 'divider', 'columns', 'tabs', 'video', 'gallery'] },
  { label: 'PRODUCT', types: ['productcard', 'orderform', 'price', 'pricingtable', 'countdown', 'stickycta'] },
  { label: 'CONTENT', types: [
    'testimonial', 'testimonialcarousel', 'faq', 'trustbadges', 'iconbox', 'stats', 'socialproofbar', 'sharebar',
    'badge', 'beforeafter', 'statgauge', 'problemsolution', 'numberedfeatures', 'comparisontable', 'popupoffer',
  ] },
];

// Block types that hold nested child blocks inside their own props (a lightweight
// "container" system — the top-level tree stays a flat array, nesting is per-column
// inside props.columns[i].blocks, so the rest of the builder/renderer needs no schema change).
export const CONTAINER_TYPES: BlockType[] = ['columns', 'tabs'];

export function defaultPropsFor(type: BlockType): Record<string, any> {
  switch (type) {
    case 'hero': return { eyebrow: 'নতুন অফার', heading: 'আপনার হেডলাইন এখানে', subheading: 'একটি সংক্ষিপ্ত, আকর্ষণীয় সাবহেডলাইন লিখুন', imageUrl: '', ctaText: 'অর্ডার করুন', ctaHref: '#order' };
    case 'text': return { text: 'এখানে আপনার লেখা যোগ করুন।' };
    case 'image': return { url: '', alt: '' };
    case 'button': return { text: 'অর্ডার করুন', href: '#order' };
    // `mode: 'daily'` is the honest default for NEW countdown blocks: the same deadline (a fixed
    // clock time, every day) for every visitor, resetting daily -- never a fake "countdown from
    // when you happened to load the page" timer (see CountdownBlock in LandingPageRenderer.tsx for
    // why `minutes`-only blocks saved before this change keep their old per-visitor behaviour
    // unchanged under `mode: 'session'`).
    case 'countdown': return { mode: 'daily', dailyEndHour: 23, dailyEndMinute: 59, deadlineAt: '', minutes: 30, label: 'অফারটি শেষ হচ্ছে' };
    case 'price': return { originalPrice: null, salePrice: null, savingsLabel: 'আপনি বাঁচাচ্ছেন' };
    case 'testimonial': return { name: 'কাস্টমারের নাম', quote: 'দারুণ প্রোডাক্ট, আমি খুব সন্তুষ্ট!', rating: 5 };
    case 'faq': return { items: [{ q: 'ডেলিভারি কতদিনে পাবো?', a: 'ঢাকার ভিতরে ১-২ দিন, বাইরে ৩-৫ দিন।' }] };
    case 'trustbadges': return { items: ['ক্যাশ অন ডেলিভারি', '৭ দিনের রিটার্ন পলিসি', '১০০% অরিজিনাল প্রোডাক্ট'] };
    case 'productcard': return {};
    case 'orderform': return {};
    case 'spacer': return { height: 24 };
    case 'columns': return { count: 2, columns: [{ blocks: [] }, { blocks: [] }] };
    case 'divider': return { thickness: 1, widthPct: 100 };
    case 'gallery': return { images: [] as string[] };
    case 'video': return { url: '', ratio: '16:9' };
    case 'iconbox': return { icon: '✓', heading: 'ফিচারের নাম', text: 'সংক্ষিপ্ত বিবরণ এখানে লিখুন।' };
    case 'stats': return { items: [{ label: 'সন্তুষ্ট গ্রাহক', value: 5000, suffix: '+' }, { label: 'ডেলিভারি সফলতার হার', value: 98, suffix: '%' }] };
    case 'tabs': return { tabs: [{ label: 'ব্যবহারবিধি', blocks: [] }, { label: 'উপাদান', blocks: [] }] };
    case 'testimonialcarousel': return { items: [{ name: 'কাস্টমার ১', quote: 'অসাধারণ অভিজ্ঞতা!', rating: 5 }, { name: 'কাস্টমার ২', quote: 'আবার অর্ডার করব ইনশাআল্লাহ।', rating: 5 }] };
    case 'socialproofbar': return { label: 'যারা আমাদের উপর আস্থা রেখেছেন', items: ['প্রথম আলো', 'bdnews24', 'Daily Star'] };
    case 'sharebar': return { label: 'শেয়ার করুন', platforms: ['facebook', 'whatsapp', 'messenger'] };
    case 'pricingtable': return { tiers: [{ name: 'একটি প্যাকেট', price: 590, features: ['১টি প্রোডাক্ট', 'স্ট্যান্ডার্ড ডেলিভারি'], highlighted: false }, { name: 'কম্বো অফার', price: 990, features: ['২টি প্রোডাক্ট', 'ফ্রি ডেলিভারি', 'উপহার বক্স'], highlighted: true }] };
    case 'stickycta': return { text: 'এখনই অর্ডার করুন', href: '#order' };
    case 'badge': return { text: 'বেস্ট সেলার', icon: '🏆' };
    case 'beforeafter': return { beforeUrl: '', afterUrl: '', beforeLabel: 'আগে', afterLabel: 'পরে' };
    case 'statgauge': return { value: 88, suffix: '%', label: 'গ্রাহক সন্তুষ্টি' };
    case 'problemsolution': return {
      problemIcon: '😩', problemHeading: 'সমস্যা', problemText: 'যে সমস্যার কারণে গ্রাহকরা কষ্ট পাচ্ছেন তা এখানে লিখুন।',
      solutionIcon: '✅', solutionHeading: 'সমাধান', solutionText: 'আপনার প্রোডাক্ট কীভাবে এই সমস্যার সমাধান করে তা এখানে লিখুন।',
    };
    case 'numberedfeatures': return { items: [
      { number: '০১', category: 'উপাদান', heading: 'প্রথম ফিচার', text: 'সংক্ষিপ্ত বিবরণ এখানে লিখুন।' },
      { number: '০২', category: 'গুণগত মান', heading: 'দ্বিতীয় ফিচার', text: 'সংক্ষিপ্ত বিবরণ এখানে লিখুন।' },
      { number: '০৩', category: 'নিশ্চয়তা', heading: 'তৃতীয় ফিচার', text: 'সংক্ষিপ্ত বিবরণ এখানে লিখুন।' },
    ] };
    case 'comparisontable': return {
      columns: ['আমাদের প্রোডাক্ট', 'অন্যান্য'],
      rows: [
        { label: 'অরিজিনাল উপাদান', values: [true, false] },
        { label: '৭ দিনের রিটার্ন পলিসি', values: [true, false] },
        { label: 'ক্যাশ অন ডেলিভারি', values: [true, true] },
      ],
    };
    // trigger: 'delay' fires on every device after delaySec; 'scroll' fires at scrollPct down the
    // page (any device); 'exit' only ever fires on desktop/mouse pointers (there's no reliable
    // "about to leave" signal on a touch screen) and silently falls back to the delay trigger on a
    // touch device, per the spec. Shown once per visit (sessionStorage), closeable via ×/Esc/outside
    // tap, its button scrolls to #order.
    case 'popupoffer': return { trigger: 'delay', delaySec: 8, scrollPct: 60, heading: 'বিশেষ অফার!', text: 'সীমিত সময়ের জন্য এই অফার — এখনই লুফে নিন।', ctaText: 'অর্ডার করুন' };
    default: return {};
  }
}

export function defaultBlock(type: BlockType): Block {
  return { id: `b${Date.now()}${Math.random().toString(36).slice(2, 7)}`, type, props: defaultPropsFor(type), style: { base: { textAlign: 'center' } } };
}

// Zabely's own "Blank" template is genuinely minimal ("Start from an empty page with just the
// order form" -- frontend/src/lib/lp/presets.ts in the reference clone: `build: () =>
// [orderSection(), footer()]`). This used to be a 6-block starter kit (hero/productcard/price/
// countdown/trustbadges/orderform), which was never actually blank -- fixed to match: a page with
// a genuinely empty saved tree now falls back to just the order form, same as the seeded 'blank'
// landing_page_templates row (2026_12_24_000007) that `create_from_template` copies from.
export function defaultTree(): Block[] {
  return [{ ...defaultBlock('orderform') }];
}
