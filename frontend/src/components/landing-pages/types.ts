// Phase 7: Landing Page builder — shared types for the component tree stored on
// landing_pages.tree and rendered by LandingPageRenderer, edited by LandingPageBuilder.

export type BlockType =
  | 'hero' | 'text' | 'image' | 'button' | 'countdown' | 'price'
  | 'testimonial' | 'faq' | 'trustbadges' | 'productcard' | 'orderform' | 'spacer'
  // Sub-phase 2 additions — layout primitives, media, content, social proof, commerce-adjacent:
  | 'columns' | 'divider' | 'gallery' | 'video' | 'iconbox' | 'stats' | 'tabs'
  | 'testimonialcarousel' | 'socialproofbar' | 'sharebar' | 'pricingtable' | 'stickycta'
  // Sub-phase 3 additions — Zabely parity (Performance, Templates and builder-palette audit):
  | 'badge' | 'beforeafter' | 'statgauge' | 'problemsolution' | 'numberedfeatures' | 'comparisontable';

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
}

// Page-level reusable colour tokens ("Theme colours") — set once per page, then quick-applied
// into any block's color/background field from the builder's Style tab. A one-click fill, not a
// live binding: changing a token here does not retroactively repaint blocks that already used it
// (see the 2026_12_24_000008 migration note for why a true live-bound token system is deferred).
export interface LandingPageTheme {
  primary?: string;
  background?: string;
  text?: string;
  muted?: string;
}

export const THEME_TOKEN_LABELS: Record<keyof LandingPageTheme, string> = {
  primary: 'Primary',
  background: 'Background',
  text: 'Text',
  muted: 'Muted',
};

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
};

// Grouped palette (matches Zabely's BASIC/PRODUCT/CONTENT grouping) — purely a display grouping for
// the builder's "Add block" panel; the tree itself stays a flat, ungrouped array of block types.
export const BLOCK_GROUPS: { label: string; types: BlockType[] }[] = [
  { label: 'BASIC', types: ['hero', 'text', 'image', 'button', 'spacer', 'divider', 'columns', 'tabs', 'video', 'gallery'] },
  { label: 'PRODUCT', types: ['productcard', 'orderform', 'price', 'pricingtable', 'countdown', 'stickycta'] },
  { label: 'CONTENT', types: [
    'testimonial', 'testimonialcarousel', 'faq', 'trustbadges', 'iconbox', 'stats', 'socialproofbar', 'sharebar',
    'badge', 'beforeafter', 'statgauge', 'problemsolution', 'numberedfeatures', 'comparisontable',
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
    case 'countdown': return { minutes: 30, label: 'অফারটি শেষ হচ্ছে' };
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
