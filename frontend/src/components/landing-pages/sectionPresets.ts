// Factory functions for new Section-model nodes -- ported from Zabely's `frontend/src/lib/lp/presets.ts`
// (read-only reference repo), trimmed to just `newWidget`/`newSection` (the part the editor's "Add"
// palette needs to insert a sensible default of any widget type, or a new empty section of a given
// column layout). Zabely's full template *catalog* (ready-made whole-page presets) is a separate,
// later piece of work -- not needed for the editor to function, and explicitly out of scope here.
import type { Section, SectionColumn, SectionPageContent, SectionStyle, SectionWidget, WidgetType } from './sectionModel';
import { newSectionId } from './sectionModel';

const wd = (type: WidgetType, props: Record<string, any> = {}, style: SectionStyle = {}): SectionWidget => ({ id: newSectionId(), type, props, style });
const cl = (span: number, widgets: SectionWidget[], style: SectionStyle = {}): SectionColumn => ({ id: newSectionId(), span, widgets, style });
const sc = (columns: SectionColumn[], style: SectionStyle = {}): Section => ({ id: newSectionId(), columns, style });
const box = (icon: string, title: string, text: string, extra: Record<string, any> = {}): SectionWidget =>
  wd('icon-box', { icon, title, text, ...extra }, { align: extra.layout === 'row' ? 'left' : 'center' });

/** A new widget of the given type, pre-filled with sensible placeholder content -- same defaults
 *  Zabely's own "Add" palette inserts, so a freshly-added widget never starts out empty/broken. */
export function newSectionWidget(type: WidgetType): SectionWidget {
  switch (type) {
    case 'heading': return wd('heading', { text: 'আপনার হেডিং', tag: 'h2' }, { align: 'center' });
    case 'text': return wd('text', { text: 'এখানে আপনার টেক্সট লিখুন। বোল্ড করতে **দুই তারা** ব্যবহার করুন।' }, {});
    case 'image': return wd('image', { src: '', alt: '' }, { radius: 12 });
    case 'video': return wd('video', { url: '' });
    case 'button': return wd('button', { text: 'অর্ডার করুন', action: 'order' }, { align: 'center' });
    case 'icon-box': return box('Star', 'ফিচারের শিরোনাম', 'এই ফিচারের সংক্ষিপ্ত বিবরণ।');
    case 'icon-list': return wd('icon-list', { items: [{ text: 'প্রথম পয়েন্ট' }, { text: 'দ্বিতীয় পয়েন্ট' }, { text: 'তৃতীয় পয়েন্ট' }] });
    case 'gallery': return wd('gallery', { images: [] }, { cols: 3, ratio: '1/1' });
    case 'review': return wd('review', { name: 'গ্রাহকের নাম', place: 'ঢাকা', text: 'গ্রাহক যা বলেছেন।', stars: 5 });
    case 'faq': return wd('faq', { items: [{ q: 'প্রশ্ন?', a: 'উত্তর।' }] });
    case 'price': return wd('price', {}, { align: 'center' });
    case 'countdown': return wd('countdown', { hours: 24 }, { align: 'center' });
    case 'badge': return wd('badge', { text: 'নতুন' }, { align: 'center' });
    case 'spacer': return wd('spacer', { h: 32 });
    case 'divider': return wd('divider', {});
    case 'compare': return wd('compare', { before: '', after: '', labelBefore: 'আগে', labelAfter: 'পরে' });
    case 'checkout': return wd('checkout', {});
    case 'slider': return wd('slider', { items: [{ image: '', caption: '' }], autoplay: true, interval: 4, arrows: true, dots: true, gap: 12 }, { cols: 3, ratio: '1/1' });
    case 'reviews': return wd('reviews', { layout: 'grid', arrows: true, dots: true, items: [{ name: 'গ্রাহকের নাম', place: 'ঢাকা', text: 'গ্রাহক যা বলেছেন।', stars: 5 }] }, { cols: 3, ratio: '4/3' });
    case 'marquee': return wd('marquee', { items: [{ text: 'ফ্রি ডেলিভারি' }, { text: 'ক্যাশ অন ডেলিভারি' }, { text: '৭ দিনের রিটার্ন' }], speed: 24 });
    case 'stockbar': return wd('stockbar', { text: 'তাড়াতাড়ি করুন! মাত্র ১২টি বাকি আছে', percent: 22 });
    case 'table': return wd('table', { rows: [{ a: 'উপাদান', b: 'প্রিমিয়াম' }, { a: 'ওজন', b: '৫০০ গ্রাম' }] });
    case 'matrix': return wd('matrix', { heads: ['আমাদের', 'প্রতিদ্বন্দ্বী ১', 'প্রতিদ্বন্দ্বী ২'], rows: [{ l: 'মজবুত', a: '+', b: '-', c: '+' }] }, { maxW: 860, align: 'center' });
    case 'pricetiles': return wd('pricetiles', { variant: 'strip', showDelivery: true }, { align: 'center', maxW: 520 });
    case 'cards': return wd('cards', { dir: 'row', items: [{ image: '', title: 'কার্ডের শিরোনাম', text: 'সংক্ষিপ্ত বিবরণ।' }, { image: '', title: 'কার্ডের শিরোনাম', text: 'সংক্ষিপ্ত বিবরণ।' }] }, { cols: 2 });
    case 'counter': return wd('counter', { items: [{ value: 5000, suffix: '+', label: 'সন্তুষ্ট কাস্টমার' }, { value: 64, suffix: '', label: 'জেলায় ডেলিভারি' }] }, { align: 'center' });
    case 'steps': return wd('steps', { items: [{ title: 'অর্ডার করুন', text: 'ফর্মটি পূরণ করে অর্ডার দিন।' }, { title: 'কনফার্মেশন কল', text: 'আমরা কল করে অর্ডার কনফার্ম করব।' }, { title: 'হোম ডেলিভারি', text: 'পণ্য হাতে পেয়ে টাকা দিন।' }], dir: 'row' });
    case 'tabs': return wd('tabs', { items: [{ label: 'বিবরণ', title: 'পণ্যের বিবরণ', text: 'এখানে পণ্যের বিস্তারিত লিখুন।' }, { label: 'সুবিধা', title: 'মূল সুবিধা', text: 'এখানে সুবিধাগুলো লিখুন।' }] });
    case 'popup': return wd('popup', { trigger: 'time', delay: 12, title: 'বিশেষ অফার!', text: 'আজই অর্ডার করলে ফ্রি ডেলিভারি।', button: 'অফারটি নিন', once: true });
    case 'vreviews': return wd('vreviews', { layout: 'grid', shape: '9/16', items: [{ url: '', name: 'গ্রাহকের নাম', text: '' }] }, { cols: 3 });
    case 'html': return wd('html', { code: '<p style="text-align:center">কাস্টম HTML</p>' });
    default: return wd(type, {}, {});
  }
}

/** A new, empty section with the given column-span layout (e.g. `[12]` for one full-width column,
 *  `[6, 6]` for a two-column 50/50 layout). */
export function newEmptySection(spans: number[] = [12]): Section {
  return sc(spans.map((s) => cl(s, [])));
}

/** A blank whole-page content object for a brand-new `builder2`-mode page -- one empty full-width
 *  section plus Aziz Bazar's own brand accent (orange) as the starting theme. Page-level theme
 *  editing (a Settings panel for colours/font) is a later slice; until then this is simply the
 *  starting point every new Section-model page gets. */
export function freshSectionPage(): SectionPageContent {
  return {
    v: 2,
    theme: { bg: '#ffffff', surface: '#f8f8f7', text: '#171717', muted: '#6b7280', accent: '#f97316', accentText: '#ffffff', deep: '#c2410c', font: 'hind', radius: 12 },
    sections: [newEmptySection([12])],
  };
}
