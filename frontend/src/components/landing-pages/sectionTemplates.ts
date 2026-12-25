// A starting-point template catalog for the Section-model (builder2) editor, ported from Zabely's
// own `frontend/src/lib/lp/presets.ts` (read-only reference repo) -- the exact same widget/section/
// theme shapes (sectionModel.ts was itself ported field-for-field from Zabely's model.ts), so this
// is a direct translation of the DSL and the 10 generically-reusable templates, not a redesign.
//
// Left out: Zabely's `luxesteel` template, which is that shop's own real ad page (named real
// product photos under `/lp-assets/luxesteel-*.webp` that only exist on Zabely's own server) --
// porting it here would either 404 those images or require fabricating Aziz Bazar product photos,
// neither of which is a "template" in the reusable-starting-point sense the other 10 are.
//
// Placeholder tokens Zabely leaves as literal text for a human to replace by hand (`{name}`,
// `{price}`, `{compare}`, `{off}`, `{imgN}`) are resolved here instead, since Aziz Bazar's editor has
// no interpolation step that would ever substitute them: text mentioning the product name/price is
// reworded to stay generic and ready to use as-is, and every `{imgN}` becomes an empty `src` --
// SectionPageRenderer's `image` widget already renders a friendly "Choose an image" placeholder box
// for that (see WidgetView's `image` case), which is a strictly better out-of-the-box result than a
// `<img src="{img0}">` that would actually 404.
import {
  newSectionId,
  type Section, type SectionColumn, type SectionPageContent, type SectionStyle, type SectionTheme, type SectionWidget, type WidgetType,
} from './sectionModel';

export const wd = (type: WidgetType, props: Record<string, any> = {}, style: SectionStyle = {}): SectionWidget => ({ id: newSectionId(), type, props, style });
export const cl = (span: number, widgets: SectionWidget[], style: SectionStyle = {}, valign?: SectionColumn['valign']): SectionColumn => ({ id: newSectionId(), span, widgets, style, valign });
export const sc = (columns: SectionColumn[], style: SectionStyle = {}, o: Partial<Pick<Section, 'maxW' | 'gap' | 'reverseM' | 'name'>> = {}): Section =>
  ({ id: newSectionId(), columns, style: { padT: 56, padB: 56, padL: 24, padR: 24, ...style }, maxW: 1100, gap: 32, ...o });

export const H = (text: string, style: SectionStyle = {}, tag = 'h2') => wd('heading', { text, tag }, { align: 'center', ...style });
export const T = (text: string, style: SectionStyle = {}) => wd('text', { text }, { align: 'center', ...style });
export const IMG = (style: SectionStyle = {}, extra: Record<string, any> = {}) => wd('image', { src: '', alt: '', ...extra }, { radius: 18, ...style });
export const CTA = (text = 'এখনই অর্ডার করুন', extra: Record<string, any> = {}) => wd('button', { text, action: 'order', icon: 'ShoppingBag', ...extra }, { align: 'center' });
export const box = (icon: string, title: string, text: string, extra: Record<string, any> = {}, style: SectionStyle = {}) => wd('icon-box', { icon, title, text, ...extra }, { align: extra.layout === 'row' ? 'left' : 'center', ...style });
export const card = (bg = 'surface'): SectionStyle => ({ bg, radius: 18, padT: 22, padB: 22, padL: 20, padR: 20, shadow: 1 });

export const REVIEW_ITEMS = [
  { name: 'রুবিনা আক্তার', place: 'ঢাকা', text: 'অর্ডার করার দুই দিনের মধ্যেই পেয়ে গেছি। প্রোডাক্টের মান ছবির মতোই, খুব ভালো লেগেছে।', stars: 5 },
  { name: 'তানভীর হোসেন', place: 'চট্টগ্রাম', text: 'দাম অনুযায়ী অনেক ভালো। প্যাকেজিং সুন্দর ছিল, আবারও নেব ইনশাআল্লাহ।', stars: 5 },
  { name: 'সুমাইয়া ইসলাম', place: 'সিলেট', text: 'বন্ধুকে দেখে অর্ডার করেছি, এখন নিজেই সবাইকে রেকমেন্ড করছি।', stars: 5 },
  { name: 'ফারহান আহমেদ', place: 'রাজশাহী', text: 'ডেলিভারি দ্রুত ছিল, ক্যাশ অন ডেলিভারি হওয়ায় ভরসা পেয়েছি।', stars: 5 },
];

export const TRUST = [
  { icon: 'Truck', text: 'সারা বাংলাদেশে হোম ডেলিভারি' },
  { icon: 'Banknote', text: 'ক্যাশ অন ডেলিভারি, পণ্য দেখে টাকা দিন' },
  { icon: 'ShieldCheck', text: 'পছন্দ না হলে রিটার্ন পলিসি অনুযায়ী ফেরত' },
];

const benefits3 = (items: [string, string, string][], style: SectionStyle = {}, layout?: string) =>
  sc(items.map(([i, t1, d]) => cl(4, [box(i, t1, d, layout ? { layout } : {})], card())), style, { gap: 20 });

const reviews = (bg?: string, title = 'আমাদের কাস্টমাররা যা বলছেন') => sc([cl(12, [
  H(title, {}, 'h2'),
  wd('reviews', { layout: 'slider', autoplay: true, interval: 5, arrows: true, dots: true, items: REVIEW_ITEMS.map((r) => ({ ...r, photo: '', image: '' })) }, { cols: 3, m: { cols: 1 } }),
])], bg ? { bg } : {}, { gap: 20 });

const faq = (extra: [string, string][] = []) => sc([cl(12, [
  H('সচরাচর জিজ্ঞাসা'),
  wd('faq', { items: [
    ['ডেলিভারি কতদিনে পাব?', 'ঢাকার ভেতরে সাধারণত ১-২ দিন, ঢাকার বাইরে ২-৪ দিনের মধ্যে ডেলিভারি দেওয়া হয়।'],
    ['কীভাবে টাকা দেব?', 'ক্যাশ অন ডেলিভারি, অর্থাৎ পণ্য হাতে পেয়ে ডেলিভারি ম্যানকে টাকা দেবেন। আগে কোনো টাকা দিতে হবে না।'],
    ['পছন্দ না হলে কী করব?', 'আমাদের রিটার্ন পলিসি অনুযায়ী পণ্য ফেরত বা পরিবর্তন করা যাবে। কোনো সমস্যা হলে কল করুন।'],
    ...extra,
  ].map(([q, a]) => ({ q, a })) }),
])], {}, { maxW: 760 });

export const orderSection = (title = 'অর্ডার করতে নিচের ফর্মটি পূরণ করুন', style: SectionStyle = {}, sub = 'কোনো অগ্রিম টাকা লাগবে না। পণ্য হাতে পেয়ে টাকা দিন।') => sc([cl(12, [
  H(title, { size: 32 }),
  T(sub, {}),
  wd('price', {}, { align: 'center', marT: 4, marB: 8 }),
  wd('checkout', {}),
  wd('icon-list', { items: TRUST, icon: 'CheckCircle2' }, { marT: 12 }),
])], { padT: 64, padB: 72, ...style }, { maxW: 680 });

export const footer = () => sc([cl(12, [wd('text', { text: '© সর্বস্বত্ব সংরক্ষিত' }, { align: 'center', size: 13, color: 'muted' })])], { padT: 20, padB: 90 });

export const heroSplit = (o: { badge?: string; title: string; text: string; flip?: boolean; style?: SectionStyle; titleStyle?: SectionStyle }) => sc([
  cl(7, [
    ...(o.badge ? [wd('badge', { text: o.badge, icon: 'Sparkles' })] : []),
    wd('heading', { text: o.title, tag: 'h1' }, { align: 'left', ...o.titleStyle }),
    wd('text', { text: o.text }, { align: 'left', color: 'muted' }),
    wd('price', {}, { align: 'left' }),
    wd('button', { text: 'এখনই অর্ডার করুন', action: 'order', icon: 'ShoppingBag' }, { align: 'left' }),
    wd('icon-list', { items: TRUST.slice(0, 2), icon: 'CheckCircle2' }, { marT: 6 }),
  ], {}, 'center'),
  cl(5, [IMG({ shadow: 2 }, { ratio: '1/1', eager: true })], {}, 'center'),
], { padT: 40, padB: 48, ...o.style }, { reverseM: !!o.flip, name: 'Hero' });

const heroCenter = (o: { title: string; text: string; badge?: string; style?: SectionStyle }) => sc([cl(12, [
  ...(o.badge ? [wd('badge', { text: o.badge, icon: 'Flame' }, { align: 'center' })] : []),
  wd('heading', { text: o.title, tag: 'h1' }, { align: 'center' }),
  wd('text', { text: o.text }, { align: 'center', color: 'muted', maxW: 640 }),
  IMG({ maxW: 560, shadow: 2 }, { ratio: '1/1', eager: true }),
  wd('price', {}, { align: 'center' }),
  CTA(),
])], { padT: 44, padB: 56, ...o.style }, { maxW: 820, name: 'Hero' });

const heroCover = (o: { title: string; text: string; badge?: string; overlay?: number; style?: SectionStyle }) => sc([cl(12, [
  ...(o.badge ? [wd('badge', { text: o.badge, icon: 'Crown' }, { align: 'center' })] : []),
  wd('heading', { text: o.title, tag: 'h1' }, { align: 'center', color: 'white' }),
  wd('text', { text: o.text }, { align: 'center', color: 'white', maxW: 600 }),
  wd('price', {}, { align: 'center', color: 'white' }),
  CTA(),
], {}, 'center')], { bgImage: '', overlay: o.overlay ?? 55, minH: 560, padT: 90, padB: 90, ...o.style }, { maxW: 760, name: 'Hero' });

const heroVideo = (o: { title: string; text: string; style?: SectionStyle }) => sc([cl(12, [
  wd('heading', { text: o.title, tag: 'h1' }, { align: 'center' }),
  wd('text', { text: o.text }, { align: 'center', color: 'muted' }),
  wd('video', { url: '' }),
  wd('price', {}, { align: 'center' }),
  CTA(),
])], { padT: 40, padB: 56, ...o.style }, { maxW: 860, name: 'Hero' });

const gallery = (cols = 3, title = 'আরও কাছ থেকে দেখুন', style: SectionStyle = {}) => sc([cl(12, [H(title), wd('gallery', { images: ['', '', ''], ratio: '1/1' }, { cols })])], style);

const t = (x: Partial<SectionTheme>, base: SectionTheme): SectionTheme => ({ ...base, ...x });
const LIGHT: SectionTheme = { bg: '#ffffff', surface: '#f6f7f9', text: '#111827', muted: '#4b5563', accent: '#16a34a', accentText: '#ffffff', deep: '#14532d', font: 'hind', radius: 14 };

export interface SectionTemplate { slug: string; name: string; description: string; theme: SectionTheme; build: () => Section[] }

/** For the template-picker grid's own lightweight thumbnail metadata (see SectionTemplatePicker.tsx) --
 *  mirrors LandingPages.php's templatesList() summary shape (background/color/heading/subheading)
 *  pulled from each template's own hero section instead of a separate swatch field. */
export function sectionTemplatePreview(tpl: SectionTemplate): { background: string; color: string; heading: string; subheading: string } {
  const hero = tpl.build()[0];
  const headingWidget = hero?.columns.flatMap((c) => c.widgets).find((w) => w.type === 'heading');
  const textWidget = hero?.columns.flatMap((c) => c.widgets).find((w) => w.type === 'text');
  return {
    background: tpl.theme.accent,
    color: tpl.theme.accentText,
    heading: String(headingWidget?.props?.text || tpl.name).slice(0, 80),
    subheading: String(textWidget?.props?.text || '').slice(0, 120),
  };
}

export const SECTION_TEMPLATES: SectionTemplate[] = [
  { slug: 'classic', name: 'Clean Classic', description: 'যেকোনো প্রোডাক্টের জন্য উজ্জ্বল, বিশ্বাসযোগ্য লেআউট। স্প্লিট হিরো, বেনিফিটস, গ্যালারি, রিভিউ।',
    theme: LIGHT,
    build: () => [
      heroSplit({ badge: 'সীমিত সময়ের অফার', title: 'আপনার প্রতিদিনের সেরা সঙ্গী', text: 'সেরা মান, সুন্দর ডিজাইন আর সাশ্রয়ী দাম। এখনই অর্ডার করুন, ঘরে বসেই পেয়ে যান।' }),
      benefits3([['BadgeCheck', 'সেরা মান', 'প্রতিটি পণ্য যাচাই করে পাঠানো হয়।'], ['Truck', 'দ্রুত ডেলিভারি', 'সারা বাংলাদেশে হোম ডেলিভারি।'], ['Banknote', 'ক্যাশ অন ডেলিভারি', 'পণ্য হাতে পেয়ে টাকা দিন।']]),
      gallery(3), reviews('surface'), faq(), orderSection(), footer()] },
  { slug: 'video', name: 'Video First', description: 'উপরে বড় একটি ভিডিও, তারপর বেনিফিটস। ডেমো বা আনবক্সিং ক্লিপ থাকলে সবচেয়ে ভালো।',
    theme: t({ bg: '#0b1220', surface: '#121b2e', text: '#f1f5f9', muted: '#94a3b8', accent: '#38bdf8', accentText: '#04121f', deep: '#0c4a6e', dark: true, radius: 16 }, LIGHT),
    build: () => [
      heroVideo({ title: 'দেখুন এটি কীভাবে কাজ করে', text: 'ভিডিওটি দেখুন, তারপর সিদ্ধান্ত নিন। অর্ডার করতে নিচে স্ক্রল করুন।' }),
      sc([cl(12, [H('কেন নেবেন?'), wd('icon-list', { items: [{ text: 'সহজে ব্যবহার করা যায়, কোনো ঝামেলা নেই' }, { text: 'টেকসই ও মজবুত, অনেকদিন চলে' }, { text: 'দামে সাশ্রয়ী, মানে সেরা' }, { text: 'ক্যাশ অন ডেলিভারি সুবিধা' }], icon: 'CheckCircle2' })])], {}, { maxW: 680 }),
      gallery(3, 'ছবিতে দেখুন'), reviews('surface'), faq(), orderSection(), footer()] },
  { slug: 'lookbook', name: 'Lookbook', description: 'বড় ছবির সাথে এলিগ্যান্ট সেরিফ স্টাইল। ফ্যাশন, ব্যাগ, অ্যাকসেসরিজের জন্য দারুণ।',
    theme: t({ bg: '#faf7f2', surface: '#ffffff', text: '#2a2118', muted: '#6b5d4d', accent: '#9a6b3f', accentText: '#ffffff', deep: '#3b2a1a', font: 'serif', radius: 4 }, LIGHT),
    build: () => [
      heroSplit({ title: 'বিশেষ সংগ্রহ', text: 'ভালো রুচির মানুষের জন্য বিশেষ সংগ্রহ। সরল ডিজাইন, নিখুঁত কারুকাজ।', flip: true, titleStyle: { letterSpacing: 1 } }),
      sc([cl(6, [IMG({ radius: 4 }, { ratio: '4/5' })]), cl(6, [H('নিখুঁত খুঁটিনাটি', { align: 'left' }), T('প্রতিটি সেলাই, প্রতিটি ফিনিশিং যত্ন নিয়ে করা। হাতে নিলেই পার্থক্য বুঝবেন।', { align: 'left', color: 'muted' }), CTA('অর্ডার করুন', {})], {}, 'center')]),
      sc([cl(4, [IMG({ radius: 4 }, { ratio: '3/4' })]), cl(4, [IMG({ radius: 4 }, { ratio: '3/4' })]), cl(4, [IMG({ radius: 4 }, { ratio: '3/4' })])], { padT: 8 }, { gap: 14 }),
      reviews(), faq(), orderSection('আপনার কালেকশনে যোগ করুন'), footer()] },
  { slug: 'dark', name: 'Midnight Premium', description: 'ফুল-ব্লিড কভার ইমেজ ও গোল্ড অ্যাকসেন্টসহ ডার্ক, লাক্সারিয়াস লুক।',
    theme: t({ bg: '#0a0a0a', surface: '#17140f', text: '#f5efe0', muted: '#b8ad94', accent: '#d4a63a', accentText: '#1a1405', deep: '#2b2108', dark: true, radius: 6 }, LIGHT),
    build: () => [
      heroCover({ badge: 'প্রিমিয়াম কালেকশন', title: 'প্রিমিয়াম কালেকশন', text: 'যারা সেরাটাই চান, তাদের জন্য।', overlay: 62 }),
      sc([cl(4, [box('Gem', 'প্রিমিয়াম মান', 'সেরা উপাদানে তৈরি।', {}, {})], card()), cl(4, [box('Award', 'নিশ্চিত গুণমান', 'কড়া কোয়ালিটি চেকের পর পাঠানো।')], card()), cl(4, [box('Gift', 'গিফট রেডি', 'সুন্দর প্যাকেজিংয়ে পাবেন।')], card())], {}, { gap: 20 }),
      gallery(3, 'বিস্তারিত'), reviews('surface'), faq(), orderSection('এখনই আপনার করে নিন'), footer()] },
  { slug: 'routine', name: 'Easy Steps', description: 'নম্বরযুক্ত ব্যবহার-পদ্ধতি। স্কিন কেয়ার, হেলথ ও হাউজহোল্ড প্রোডাক্টের জন্য ভালো।',
    theme: t({ bg: '#fff7f9', surface: '#ffffff', text: '#3a1c28', muted: '#7a5565', accent: '#d9467a', accentText: '#ffffff', deep: '#8a1f48', radius: 22 }, LIGHT),
    build: () => [
      heroCenter({ badge: 'নতুন', title: 'সহজ রুটিনে সেরা ফলাফল', text: 'প্রতিদিন মাত্র কয়েক মিনিট, ফলাফল নিজেই দেখুন।' }),
      sc([cl(12, [H('ব্যবহারের নিয়ম')]), ...[['১', 'প্যাকেট খুলুন', 'নির্দেশনা দেখে নিন।'], ['২', 'ব্যবহার করুন', 'প্রতিদিন নিয়ম মেনে ব্যবহার করুন।'], ['৩', 'ফলাফল দেখুন', 'কয়েকদিনেই পার্থক্য বুঝবেন।']].map(([n, a, b]) => cl(4, [wd('heading', { text: n, tag: 'h2' }, { align: 'center', color: 'accent', size: 56 }), box('Sparkles', a, b, {}, { align: 'center' })], card()))], {}, { gap: 18 }),
      sc([cl(6, [IMG({}, { ratio: '1/1' })]), cl(6, [H('কেন এই প্রোডাক্ট?', { align: 'left' }), wd('icon-list', { items: [{ text: 'সহজ ব্যবহার' }, { text: 'নিরাপদ উপাদান' }, { text: 'সাশ্রয়ী দাম' }, { text: 'ঘরে বসে ডেলিভারি' }], icon: 'Heart' })], {}, 'center')]),
      reviews('surface'), faq(), orderSection(), footer()] },
  { slug: 'combo', name: 'Flash Offer', description: 'কাউন্টডাউন ও বড় দামসহ জোরালো, জরুরি সেল পেজ। ছাড় ও কম্বোর জন্য।',
    theme: t({ bg: '#fff8e1', surface: '#ffffff', text: '#1f1300', muted: '#5b4a1d', accent: '#e11d1d', accentText: '#ffffff', deep: '#7a0a0a', radius: 12 }, LIGHT),
    build: () => [
      sc([cl(12, [wd('badge', { text: 'আজই শেষ হচ্ছে অফার!', icon: 'Flame' }, { align: 'center' }), wd('countdown', { hours: 12 }, { align: 'center' })])], { bg: 'deep', padT: 18, padB: 18, color: 'white' }, { name: 'Offer bar' }),
      heroSplit({ title: 'ফ্ল্যাশ সেল! সীমিত সময়ের জন্য বিশেষ দাম', text: 'অফার শেষ হওয়ার আগেই অর্ডার করুন।', style: {}, titleStyle: { color: 'accent' } }),
      benefits3([['Percent', 'বিশাল ছাড়', 'সীমিত সময়ের জন্য বিশেষ দাম।'], ['Truck', 'দ্রুত ডেলিভারি', 'অর্ডারের পর দ্রুত পাঠানো হয়।'], ['RefreshCcw', 'সহজ রিটার্ন', 'সমস্যা হলে পরিবর্তনের সুযোগ।']]),
      sc([cl(12, [H('স্টক সীমিত, দেরি করবেন না'), CTA('অফারটি লুফে নিন')])], { bg: 'accent', color: 'white' }),
      reviews(), faq(), orderSection('অফার ধরতে এখনই অর্ডার করুন', { bg: 'surface' }), footer()] },
  { slug: 'gift', name: 'Gift Box', description: 'নরম বেগুনি টোনসহ উষ্ণ, উপহারযোগ্য স্টাইল। গিফট, খেলনা, ডেকোরের জন্য।',
    theme: t({ bg: '#faf5ff', surface: '#ffffff', text: '#2e1065', muted: '#6b4f9c', accent: '#8b5cf6', accentText: '#ffffff', deep: '#4c1d95', radius: 24 }, LIGHT),
    build: () => [
      heroCenter({ badge: 'উপহারের জন্য সেরা', title: 'প্রিয়জনকে দিন একটি স্পেশাল উপহার', text: 'ছোট একটি উপহার, বড় একটি হাসি। সুন্দর প্যাকেজিংসহ।' }),
      sc([cl(4, [box('Gift', 'সুন্দর প্যাকেজিং', 'উপহার দেওয়ার জন্য একদম তৈরি।')], card()), cl(4, [box('Heart', 'ভালোবাসার ছোঁয়া', 'প্রিয়জনের মুখে হাসি ফোটান।')], card()), cl(4, [box('Truck', 'সরাসরি ঠিকানায়', 'আপনার প্রিয়জনের ঠিকানায় পাঠান।')], card())], {}, { gap: 20 }),
      gallery(3, 'ছবিতে দেখুন'), reviews('surface'), faq([['অন্য ঠিকানায় পাঠানো যাবে?', 'জি, অর্ডারের সময় প্রাপকের নাম ও ঠিকানা দিলেই হবে।']]), orderSection('উপহারটি অর্ডার করুন'), footer()] },
  { slug: 'village', name: 'Natural & Organic', description: 'সেরিফ হেডলাইনসহ মাটির রঙের সবুজ থিম। খাবার, ভেষজ ও প্রাকৃতিক প্রোডাক্টের জন্য।',
    theme: t({ bg: '#f6f4ea', surface: '#ffffff', text: '#23311c', muted: '#556346', accent: '#4d7c0f', accentText: '#ffffff', deep: '#365314', font: 'serif', radius: 18 }, LIGHT),
    build: () => [
      heroSplit({ badge: '১০০% প্রাকৃতিক', title: 'খাঁটি প্রোডাক্ট, সরাসরি উৎস থেকে', text: 'কোনো ভেজাল নেই, কোনো কেমিক্যাল নেই। যা খাঁটি, তাই আপনার ঘরে।', flip: true }),
      sc([cl(3, [box('Leaf', 'প্রাকৃতিক', 'কোনো কেমিক্যাল নেই।')], card()), cl(3, [box('Sprout', 'সরাসরি উৎস', 'কৃষক থেকে আপনার ঘরে।')], card()), cl(3, [box('ShieldCheck', 'ভেজালমুক্ত', 'গুণমান নিশ্চিত।')], card()), cl(3, [box('Truck', 'হোম ডেলিভারি', 'সারা দেশে।')], card())], {}, { gap: 16 }),
      sc([cl(6, [IMG({}, { ratio: '4/3' })]), cl(6, [H('আমাদের কথা', { align: 'left' }), T('আমরা বিশ্বাস করি, ভালো খাবার মানেই সুস্থ জীবন। তাই বেছে বেছে সেরা জিনিসটাই পাঠাই।', { align: 'left', color: 'muted' }), CTA('অর্ডার করুন')], {}, 'center')]),
      reviews('surface'), faq(), orderSection(), footer()] },
  { slug: 'beforeafter', name: 'Before & After', description: 'ইন্টারঅ্যাক্টিভ আগে/পরে স্লাইডার, যা ফলাফল প্রমাণ করে। রেজাল্ট-ভিত্তিক প্রোডাক্টের জন্য দারুণ।',
    theme: t({ bg: '#f0fdfa', surface: '#ffffff', text: '#042f2e', muted: '#3f6663', accent: '#0d9488', accentText: '#ffffff', deep: '#115e59', radius: 16 }, LIGHT),
    build: () => [
      heroCenter({ badge: 'প্রমাণিত ফলাফল', title: 'ফলাফলই বলে দেবে', text: 'স্লাইডারটি টেনে নিজেই দেখুন পার্থক্য।' }),
      sc([cl(12, [H('আগে ও পরে'), wd('compare', { before: '', after: '', labelBefore: 'আগে', labelAfter: 'পরে', ratio: '4/3' }, { maxW: 640 }), CTA()])], { bg: 'surface' }, { maxW: 760 }),
      benefits3([['Zap', 'দ্রুত ফল', 'অল্প সময়েই পার্থক্য।'], ['ShieldCheck', 'নিরাপদ', 'নিরাপদ উপাদানে তৈরি।'], ['ThumbsUp', 'সন্তুষ্ট কাস্টমার', 'হাজারো মানুষের পছন্দ।']]),
      reviews('surface'), faq(), orderSection(), footer()] },
  { slug: 'features', name: 'Spec Sheet', description: 'আইকনসহ ফিচার-গ্রিড লেআউট ও স্পষ্ট চেকলিস্ট। গ্যাজেট ও টুলসের জন্য।',
    theme: t({ bg: '#f8fafc', surface: '#ffffff', text: '#0f172a', muted: '#475569', accent: '#2563eb', accentText: '#ffffff', deep: '#1e3a8a', font: 'sans', radius: 12 }, LIGHT),
    build: () => [
      heroSplit({ badge: 'নতুন মডেল', title: 'যা যা পাচ্ছেন', text: 'আধুনিক ফিচার, মজবুত গঠন আর নির্ভরযোগ্য পারফরম্যান্স।' }),
      sc([cl(12, [H('মূল ফিচারসমূহ')]), ...[['Zap', 'দ্রুত পারফরম্যান্স'], ['Battery', 'দীর্ঘস্থায়ী'], ['Shield', 'মজবুত গঠন'], ['Wrench', 'সহজ ব্যবহার'], ['Award', 'নিশ্চিত মান'], ['Package', 'সম্পূর্ণ প্যাকেজ']].map(([i, ti]) => cl(4, [box(i, ti, 'এখানে এই ফিচারের সংক্ষিপ্ত বিবরণ লিখুন।', { layout: 'row' })], card()))], {}, { gap: 16 }),
      sc([cl(6, [IMG({}, { ratio: '1/1' })]), cl(6, [H('বক্সে যা থাকছে', { align: 'left' }), wd('icon-list', { items: [{ text: '১টি প্রোডাক্ট' }, { text: 'ইউজার গাইড' }, { text: 'ওয়ারেন্টি কার্ড' }], icon: 'Check' }), CTA()], {}, 'center')]),
      reviews('surface'), faq(), orderSection(), footer()] },
];

export const SECTION_BLANK_TEMPLATE: SectionTemplate = { slug: 'blank', name: 'Blank', description: 'শুধু অর্ডার ফর্মসহ একদম খালি পেজ থেকে শুরু করুন।', theme: LIGHT, build: () => [orderSection(), footer()] };

export function contentFromSectionTemplate(slug: string): SectionPageContent {
  const tpl = [...SECTION_TEMPLATES, SECTION_BLANK_TEMPLATE].find((x) => x.slug === slug) ?? SECTION_TEMPLATES[0];
  return { v: 2, theme: JSON.parse(JSON.stringify(tpl.theme)), sections: tpl.build() };
}
