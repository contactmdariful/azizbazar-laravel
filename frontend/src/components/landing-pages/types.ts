// Phase 7: Landing Page builder — shared types for the component tree stored on
// landing_pages.tree and rendered by LandingPageRenderer, edited by LandingPageBuilder.

export type BlockType =
  | 'hero' | 'text' | 'image' | 'button' | 'countdown' | 'price'
  | 'testimonial' | 'faq' | 'trustbadges' | 'productcard' | 'orderform' | 'spacer';

export interface BlockStyle {
  color?: string;
  background?: string;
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
};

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
