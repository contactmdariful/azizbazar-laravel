// Phase 7: Landing Page builder — shared types for the component tree stored on
// landing_pages.tree and rendered by LandingPageRenderer, edited by LandingPageBuilder.

export type BlockType =
  | 'hero' | 'text' | 'image' | 'button' | 'countdown' | 'price'
  | 'testimonial' | 'faq' | 'trustbadges' | 'productcard' | 'orderform' | 'spacer'
  // Sub-phase 2 additions — layout primitives, media, content, social proof, commerce-adjacent:
  | 'columns' | 'divider' | 'gallery' | 'video' | 'iconbox' | 'stats' | 'tabs'
  | 'testimonialcarousel' | 'socialproofbar' | 'sharebar' | 'pricingtable' | 'stickycta';

export interface BlockStyle {
  color?: string;
  background?: string;
  backgroundImage?: string; // url()
  backgroundOverlay?: string; // rgba overlay drawn over backgroundImage
  fontSize?: number; // px
  fontWeight?: number;
  textAlign?: 'left' | 'center' | 'right';
  paddingY?: number; // px
  paddingX?: number; // px
  maxWidth?: number; // px
  borderRadius?: number; // px
}

export interface Block {
  id: string;
  type: BlockType;
  props: Record<string, any>;
  // "base" applies everywhere (mobile-first); "desktop" overrides it at >=860px.
  style: { base: BlockStyle; desktop?: BlockStyle };
}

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
};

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
    default: return {};
  }
}

export function defaultBlock(type: BlockType): Block {
  return { id: `b${Date.now()}${Math.random().toString(36).slice(2, 7)}`, type, props: defaultPropsFor(type), style: { base: { textAlign: 'center' } } };
}

export function defaultTree(): Block[] {
  return [
    defaultBlock('hero'),
    { ...defaultBlock('productcard') },
    { ...defaultBlock('price') },
    { ...defaultBlock('countdown') },
    { ...defaultBlock('trustbadges') },
    { ...defaultBlock('orderform') },
  ];
}
