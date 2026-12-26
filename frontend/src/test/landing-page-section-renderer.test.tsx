import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import SectionPageRenderer, { sectionStyleCss, sectionDeviceRules, tokenColor } from '@/components/landing-pages/SectionPageRenderer';
import type { Section, SectionPageContent, SectionTheme } from '@/components/landing-pages/sectionModel';

// jsdom has no ResizeObserver -- the Carousel used by slider/reviews widgets needs one.
beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(cleanup);

function theme(overrides: Partial<SectionTheme> = {}): SectionTheme {
  return { bg: '#fff', surface: '#f5f5f5', text: '#111', muted: '#666', accent: '#e11', accentText: '#fff', deep: '#000', font: 'hind', radius: 8, ...overrides };
}
function col(id: string, span: number, widgets: any[] = [], style: any = {}): any { return { id, span, widgets, style }; }
function widget(id: string, type: string, props: Record<string, any> = {}, style: any = {}): any { return { id, type, props, style }; }
function section(id: string, columns: any[], style: any = {}): Section { return { id, columns, style, maxW: 1200, gap: 16 }; }
function page(sections: Section[]): SectionPageContent { return { v: 2, theme: theme(), sections }; }

describe('sectionStyleCss / tokenColor', () => {
  it('maps a theme token to its colour, and passes through a literal colour unchanged', () => {
    const t = theme();
    expect(tokenColor('accent', t)).toBe(t.accent);
    expect(tokenColor('#123456', t)).toBe('#123456');
    expect(tokenColor(undefined, t)).toBeUndefined();
  });

  it('converts padding/margin/radius/shadow/border into CSS properties', () => {
    const css = sectionStyleCss({ padT: 10, padB: 20, marT: 5, radius: 12, shadow: 2, borderW: 1, borderColor: 'muted' }, theme());
    expect(css.paddingTop).toBe('10px');
    expect(css.paddingBottom).toBe('20px');
    expect(css.marginTop).toBe('5px');
    expect(css.borderRadius).toBe('12px');
    expect(css.boxShadow).toBe('0 8px 24px rgba(0,0,0,.14)');
    expect(css.border).toContain('1px solid');
  });

  it('builds a linear gradient background from gradA/gradB and resolves theme tokens inside it', () => {
    const css = sectionStyleCss({ gradA: 'accent', gradB: 'deep', gradAngle: 90 }, theme());
    expect(css.backgroundImage).toContain('linear-gradient(90deg');
    expect(css.backgroundImage).toContain(theme().accent);
  });

  it('a maxW style centers the node and caps its width', () => {
    const css = sectionStyleCss({ maxW: 800 }, theme());
    expect(css.maxWidth).toBe('800px');
    expect(css.width).toBe('100%');
    expect(css.marginLeft).toBe('auto');
  });
});

describe('sectionDeviceRules', () => {
  it('emits an @container rule for a mobile-only style override', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text', {}, { size: 20, m: { size: 14 } })])])]);
    const rules = sectionDeviceRules(c, theme());
    expect(rules).toContain('@container (max-width:719px)');
    expect(rules).toContain('[data-id="w1"]');
    expect(rules).toContain('14px');
  });

  it('emits a span override for a tablet-only column-span change', () => {
    const c = page([section('s1', [col('c1', 12, [], { t: { span: 6 } })])]);
    const rules = sectionDeviceRules(c, theme());
    expect(rules).toContain('(min-width:720px) and (max-width:1023px)');
    expect(rules).toContain('grid-column:span 6');
  });

  it('emits nothing for a node with no device overrides', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text')])])]);
    expect(sectionDeviceRules(c, theme())).toBe('');
  });
});

describe('SectionPageRenderer -- structure and implemented widgets', () => {
  it('renders sections as 12-col grid rows holding their columns, each spanning its own width', () => {
    const c = page([section('s1', [col('c1', 8, [widget('w1', 'text', { text: 'বাম কলাম' })]), col('c2', 4, [widget('w2', 'text', { text: 'ডান কলাম' })])])]);
    const { container } = render(<SectionPageRenderer content={c} />);
    expect(container.querySelector('section[data-id="s1"]')).toBeTruthy();
    const cols = container.querySelectorAll('.lp2-col');
    expect(cols).toHaveLength(2);
    expect((cols[0] as HTMLElement).style.gridColumn).toBe('span 8');
    expect((cols[1] as HTMLElement).style.gridColumn).toBe('span 4');
    expect(screen.getByText('বাম কলাম')).toBeInTheDocument();
    expect(screen.getByText('ডান কলাম')).toBeInTheDocument();
  });

  it('renders a heading with its tag and bold markdown', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { tag: 'h1', text: 'স্বাগতম **বন্ধু**' })])])]);
    render(<SectionPageRenderer content={c} />);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe('স্বাগতম বন্ধু');
    expect(h1.querySelector('strong')?.textContent).toBe('বন্ধু');
  });

  it('renders an image with its src, or a placeholder when none is set', () => {
    const c = page([section('s1', [col('c1', 6, [widget('w1', 'image', { src: 'https://example.com/a.jpg', alt: 'পণ্য' })]), col('c2', 6, [widget('w2', 'image', {})])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByAltText('পণ্য')).toHaveAttribute('src', 'https://example.com/a.jpg');
    expect(screen.getByText('Choose an image')).toBeInTheDocument();
  });

  it('renders a button linking to #order by default, and a tel: link for a call action', () => {
    const c = page([section('s1', [col('c1', 6, [widget('w1', 'button', { text: 'অর্ডার করুন' })]), col('c2', 6, [widget('w2', 'button', { text: 'কল করুন', action: 'call', href: '01700000000' })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('অর্ডার করুন').closest('a')).toHaveAttribute('href', '#order');
    expect(screen.getByText('কল করুন').closest('a')).toHaveAttribute('href', 'tel:01700000000');
  });

  it('renders a spacer at its configured height and a divider as an <hr>', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'spacer', { h: 48 }), widget('w2', 'divider', {})])])]);
    const { container } = render(<SectionPageRenderer content={c} />);
    const spacerBox = container.querySelectorAll('[data-id="w1"]')[0]?.firstElementChild as HTMLElement;
    expect(spacerBox.style.height).toBe('48px');
    expect(container.querySelector('hr')).toBeTruthy();
  });

  it('renders the checkout render-prop in place of the placeholder when supplied', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'checkout', {})])])]);
    const { rerender, container } = render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('Order form')).toBeInTheDocument();
    rerender(<SectionPageRenderer content={c} checkout={() => <div data-testid="real-order-form">real form</div>} />);
    expect(container.querySelector('[data-testid="real-order-form"]')).toBeTruthy();
    expect(screen.queryByText('Order form')).not.toBeInTheDocument();
  });

  it('renders an unrecognized widget type as a labelled placeholder instead of crashing', () => {
    // All 29 of Zabely's real widget types are implemented now, so this exercises the `default`
    // switch branch with a made-up type -- forward-compatibility for stored content whose type
    // this version of the renderer doesn't know yet.
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'future-widget-type', {})])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('future-widget-type (coming soon)')).toBeInTheDocument();
  });

  it('applies the theme font family and CSS colour variables at the root', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { container } = render(<SectionPageRenderer content={c} />);
    const root = container.querySelector('.lp2-root') as HTMLElement;
    expect(root.style.fontFamily).toContain('Hind Siliguri');
    expect(root.style.getPropertyValue('--lp-accent')).toBe(theme().accent);
  });
});

describe('SectionPageRenderer -- loop/hover/stagger/deco style effects', () => {
  it('adds the loop and hover effect classes to a widget, column and section alike', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'text', { text: 'x' }, { loop: 'pulse', hover: 'lift' })])], { loop: 'float', hover: 'glow' })]);
    const { container } = render(<SectionPageRenderer content={c} />);
    expect(container.querySelector('[data-id="w1"]')).toHaveClass('lp2-l-pulse', 'lp2-h-lift');
    expect(container.querySelector('section[data-id="s1"]')).toHaveClass('lp2-l-float', 'lp2-h-glow');
  });

  it('sets data-stg on a widget/column/section whose style has stagger on, and leaves it off otherwise', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'icon-list', { items: [] }, { stagger: true }), widget('w2', 'text', { text: 'y' })])], { stagger: true })]);
    const { container } = render(<SectionPageRenderer content={c} />);
    expect(container.querySelector('[data-id="w1"]')).toHaveAttribute('data-stg', '');
    expect(container.querySelector('[data-id="w2"]')).not.toHaveAttribute('data-stg');
    expect(container.querySelector('section[data-id="s1"]')).toHaveAttribute('data-stg', '');
  });

  it('adds the lp2-d-{deco} class to a section with a deco style, and none without one', () => {
    const c = page([section('s1', [col('c1', 12, [])], { deco: 'hero' }), section('s2', [col('c2', 12, [])])]);
    const { container } = render(<SectionPageRenderer content={c} />);
    expect(container.querySelector('section[data-id="s1"]')).toHaveClass('lp2-d-hero');
    expect((container.querySelector('section[data-id="s2"]') as HTMLElement).className).not.toContain('lp2-d-');
  });
});

describe('SectionPageRenderer -- batch 2 widgets', () => {
  it('renders a badge with its text and colours', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'badge', { text: 'নতুন' })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('নতুন')).toBeInTheDocument();
  });

  it('renders icon-box title and text', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'icon-box', { title: 'দ্রুত ডেলিভারি', text: '২৪ ঘণ্টার মধ্যে' })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('দ্রুত ডেলিভারি')).toBeInTheDocument();
    expect(screen.getByText('২৪ ঘণ্টার মধ্যে')).toBeInTheDocument();
  });

  it('renders icon-list items', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'icon-list', { items: [{ text: 'প্রথম সুবিধা' }, { text: 'দ্বিতীয় সুবিধা' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('প্রথম সুবিধা')).toBeInTheDocument();
    expect(screen.getByText('দ্বিতীয় সুবিধা')).toBeInTheDocument();
  });

  it('renders gallery images and opens the lightbox on click when zoom is on', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'gallery', { images: ['https://example.com/1.jpg', 'https://example.com/2.jpg'] })])])]);
    const { container } = render(<SectionPageRenderer content={c} />);
    const imgs = container.querySelectorAll('.lp2-zoomable');
    expect(imgs).toHaveLength(2);
    fireEvent.click(imgs[1]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('2/2')).toBeInTheDocument();
  });

  it('shows an empty-state message for a gallery with no images', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'gallery', {})])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('Add gallery images')).toBeInTheDocument();
  });

  it('renders a review with stars, quote and author', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'review', { stars: 4, text: 'চমৎকার পণ্য', name: 'রহিম', place: 'ঢাকা' })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('চমৎকার পণ্য')).toBeInTheDocument();
    expect(screen.getByText('রহিম')).toBeInTheDocument();
    expect(screen.getByText('ঢাকা')).toBeInTheDocument();
  });

  it('renders FAQ items as expandable details/summary', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'faq', { items: [{ q: 'ডেলিভারি কতদিনে?', a: '২-৩ দিনে' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('ডেলিভারি কতদিনে?')).toBeInTheDocument();
    expect(screen.getByText('২-৩ দিনে')).toBeInTheDocument();
  });

  it('renders a compare (before/after) slider when both images are set, and a prompt when not', () => {
    const c1 = page([section('s1', [col('c1', 12, [widget('w1', 'compare', { before: 'a.jpg', after: 'b.jpg' })])])]);
    const { unmount } = render(<SectionPageRenderer content={c1} />);
    expect(screen.getByLabelText('Compare')).toBeInTheDocument();
    unmount();
    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'compare', {})])])]);
    render(<SectionPageRenderer content={c2} />);
    expect(screen.getByText('Add a before and an after image')).toBeInTheDocument();
  });

  it('sanitizes a custom-html widget (strips <script>) rather than rendering it verbatim', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'html', { code: '<p>নিরাপদ</p><script>alert(1)</script>' })])])]);
    const { container } = render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('নিরাপদ')).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
  });

  it('renders a price widget from the products list, with compare-price strike-through and a savings pill', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'price', {})])])]);
    render(<SectionPageRenderer content={c} products={[{ id: 'p1', name_en: 'Item', slug: 'item', price: 800, compare_price: 1000, quantity: 1 }]} />);
    expect(screen.getByText('৳800')).toBeInTheDocument();
    expect(screen.getByText('৳1,000')).toBeInTheDocument();
    expect(screen.getByText(/বাঁচাচ্ছেন/)).toBeInTheDocument();
  });

  it('shows a placeholder message for a price widget with no products attached', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'price', {})])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('Price shows once a product is attached')).toBeInTheDocument();
  });

  describe('countdown', () => {
    beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
    afterEach(() => { vi.useRealTimers(); });

    it('counts down from the configured number of hours in visitor mode (big-box variant)', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'countdown', { hours: 1 })])])]);
      const { container } = render(<SectionPageRenderer content={c} />);
      expect(container.textContent).toContain('০১');
      expect(container.textContent).toContain('ঘণ্টা');
    });

    it('renders the bar variant with label and suffix', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'countdown', { hours: 2, variant: 'bar', label: 'অফার শেষ হবে', suffix: 'এর মধ্যে' })])])]);
      render(<SectionPageRenderer content={c} />);
      expect(screen.getByText('অফার শেষ হবে')).toBeInTheDocument();
      expect(screen.getByText('এর মধ্যে')).toBeInTheDocument();
    });

    it('renders nothing for a fixed end date that has already passed', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'countdown', { mode: 'fixed', endAt: '2000-01-01 00:00' })])])]);
      const { container } = render(<SectionPageRenderer content={c} />);
      expect(container.querySelector('[role="timer"]')).toBeNull();
    });
  });
});

describe('SectionPageRenderer -- batch 3 widgets', () => {
  it('shows a placeholder message for an empty slider, or its slides and caption when filled', () => {
    const empty = page([section('s1', [col('c1', 12, [widget('w1', 'slider', {})])])]);
    const { unmount } = render(<SectionPageRenderer content={empty} />);
    expect(screen.getByText('Add slides')).toBeInTheDocument();
    unmount();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'slider', { items: [{ image: 'a.jpg', caption: 'প্রথম স্লাইড' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('প্রথম স্লাইড')).toBeInTheDocument();
  });

  it('renders reviews in a grid layout as individual review cards', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'reviews', { layout: 'grid', items: [{ text: 'দারুণ', name: 'করিম' }, { text: 'ভালো', name: 'জলিল' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('দারুণ')).toBeInTheDocument();
    expect(screen.getByText('ভালো')).toBeInTheDocument();
  });

  it('renders a marquee with its items repeated for a seamless scroll loop', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'marquee', { items: [{ text: 'ফ্রি ডেলিভারি' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getAllByText('ফ্রি ডেলিভারি')).toHaveLength(2);
  });

  it('renders a counter grid with each value, prefix/suffix and label', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'counter', { items: [{ value: 500, suffix: '+', label: 'সন্তুষ্ট গ্রাহক' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('সন্তুষ্ট গ্রাহক')).toBeInTheDocument();
    expect(screen.getByText('+')).toBeInTheDocument();
  });

  it('renders numbered steps with title and text', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'steps', { items: [{ title: 'অর্ডার দিন', text: 'ফর্ম পূরণ করুন' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('অর্ডার দিন')).toBeInTheDocument();
    expect(screen.getByText('ফর্ম পূরণ করুন')).toBeInTheDocument();
  });

  it('renders tabs, switching the panel content when a different tab is clicked', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'tabs', { items: [{ label: 'বৈশিষ্ট্য', title: 'প্রথম ট্যাব', text: 'প্রথম বিষয়বস্তু' }, { label: 'রিভিউ', title: 'দ্বিতীয় ট্যাব', text: 'দ্বিতীয় বিষয়বস্তু' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('প্রথম বিষয়বস্তু')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'রিভিউ' }));
    expect(screen.getByText('দ্বিতীয় বিষয়বস্তু')).toBeInTheDocument();
    expect(screen.queryByText('প্রথম বিষয়বস্তু')).not.toBeInTheDocument();
  });

  describe('popup', () => {
    beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); });
    afterEach(() => { vi.useRealTimers(); });

    it('shows nothing before the configured delay, then the offer dialog after it', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'popup', { title: 'বিশেষ অফার', delay: 5 })])])]);
      render(<SectionPageRenderer content={c} />);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(5000); });
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText('বিশেষ অফার')).toBeInTheDocument();
    });

    it('closing the dialog remembers it for the session and does not reopen on remount', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'popup', { title: 'বিশেষ অফার', delay: 1 })])])]);
      const { unmount } = render(<SectionPageRenderer content={c} />);
      act(() => { vi.advanceTimersByTime(1000); });
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      unmount();
      render(<SectionPageRenderer content={c} />);
      act(() => { vi.advanceTimersByTime(2000); });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('renders a stockbar progress fill at its configured percentage, and a gauge variant', () => {
    const c1 = page([section('s1', [col('c1', 12, [widget('w1', 'stockbar', { text: 'স্টক শেষ হয়ে আসছে', percent: 40 })])])]);
    const { container, unmount } = render(<SectionPageRenderer content={c1} />);
    expect(screen.getByText('স্টক শেষ হয়ে আসছে')).toBeInTheDocument();
    expect((container.querySelector('div[style*="width: 40%"]') as HTMLElement)).toBeTruthy();
    unmount();
    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'stockbar', { variant: 'gauge', left: 'শুরু', right: 'লক্ষ্য' })])])]);
    render(<SectionPageRenderer content={c2} />);
    expect(screen.getByText('শুরু')).toBeInTheDocument();
    expect(screen.getByText('লক্ষ্য')).toBeInTheDocument();
  });

  it('renders a comparison matrix with heads, checks and crosses', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'matrix', { heads: ['আমরা', 'ক', 'খ'], rows: [{ l: 'ফ্রি ডেলিভারি', a: '✓', b: '✗', c: '✓' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('ফ্রি ডেলিভারি')).toBeInTheDocument();
    expect(screen.getAllByText('✓')).toHaveLength(2);
    expect(screen.getByText('✕')).toBeInTheDocument();
  });

  it('renders a two-column table of label/value rows', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'table', { rows: [{ a: 'ওজন', b: '৫০০ গ্রাম' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('ওজন')).toBeInTheDocument();
    expect(screen.getByText('৫০০ গ্রাম')).toBeInTheDocument();
  });

  it('renders video-review cards (grid layout) with a play button that swaps in the YouTube embed', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'vreviews', { layout: 'grid', items: [{ url: 'https://youtu.be/dQw4w9WgXcQ', name: 'রাকিব' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('রাকিব')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Play video review/ }));
    expect(screen.getByTitle('রাকিব')).toBeInTheDocument();
  });

  it('shows an "Add a video link" prompt for a video-review item with no URL', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'vreviews', { items: [{ name: 'নাম ছাড়া' }] })])])]);
    render(<SectionPageRenderer content={c} />);
    expect(screen.getByText('Add a video link')).toBeInTheDocument();
  });

  describe('pricetiles', () => {
    const products = [{ id: 'p1', name_en: 'Gadget', slug: 'gadget', price: 800, compare_price: 1000, quantity: 1 }];

    it('renders the default strip with placeholder figures when no product is attached', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', {})])])]);
      render(<SectionPageRenderer content={c} />);
      expect(screen.getByText('৳2,999')).toBeInTheDocument();
      expect(screen.getByText('৳4,500')).toBeInTheDocument();
    });

    it('the "card" variant shows the real offer/regular price and discount once a product is attached, and an opt-in free-delivery pill', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', { variant: 'card', showFree: true })])])]);
      render(<SectionPageRenderer content={c} products={products} />);
      expect(screen.getByText('৳800')).toBeInTheDocument();
      expect(screen.getByText('৳1,000')).toBeInTheDocument();
      expect(screen.getByText('২০% ছাড়')).toBeInTheDocument();
      expect(screen.getByText('ফ্রি ডেলিভারি')).toBeInTheDocument();
    });

    it('does not show the free-delivery pill unless the widget explicitly opts in', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', { variant: 'card' })])])]);
      render(<SectionPageRenderer content={c} products={products} />);
      expect(screen.queryByText('ফ্রি ডেলিভারি')).not.toBeInTheDocument();
    });

    it('the "panel" variant shows regular and offer price labels', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', { variant: 'panel' })])])]);
      render(<SectionPageRenderer content={c} products={products} />);
      expect(screen.getByText('নিয়মিত মূল্য')).toBeInTheDocument();
      expect(screen.getByText('অফার মূল্য')).toBeInTheDocument();
    });

    it('the "offer" variant shows title/sub and a countdown timer when cdLabel is set', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', { variant: 'offer', title: 'ঈদ অফার', sub: 'সীমিত সময়ের জন্য', cdLabel: 'শেষ হবে' })])])]);
      render(<SectionPageRenderer content={c} products={products} />);
      expect(screen.getByText('ঈদ অফার')).toBeInTheDocument();
      expect(screen.getByRole('timer')).toBeInTheDocument();
    });

    it('the "banner" variant shows a two-part title above the price strip', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', { variant: 'banner', title1: 'বিশেষ', title2: 'ছাড়' })])])]);
      render(<SectionPageRenderer content={c} products={products} />);
      expect(screen.getByText('ছাড়')).toBeInTheDocument();
      expect(screen.getByText('ডেলিভারি')).toBeInTheDocument();
    });
  });

  describe('video', () => {
    it('shows a placeholder prompt when no URL is set', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'video', {})])])]);
      render(<SectionPageRenderer content={c} />);
      expect(screen.getByText('Paste a YouTube, Facebook or video file link')).toBeInTheDocument();
    });

    it('embeds a YouTube URL as an iframe', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'video', { url: 'https://youtu.be/dQw4w9WgXcQ' })])])]);
      const { container } = render(<SectionPageRenderer content={c} />);
      const iframe = container.querySelector('iframe');
      expect(iframe).toBeTruthy();
      expect(iframe!.getAttribute('src')).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    });

    it('embeds a direct video file URL as a <video> element and shows the caption', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'video', { url: 'https://example.com/clip.mp4', caption: 'পণ্যের রিভিউ' })])])]);
      const { container } = render(<SectionPageRenderer content={c} />);
      expect(container.querySelector('video')?.getAttribute('src')).toBe('https://example.com/clip.mp4');
      expect(screen.getByText('পণ্যের রিভিউ')).toBeInTheDocument();
    });
  });

  describe('cards', () => {
    it('shows a placeholder message for an empty cards widget', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'cards', {})])])]);
      render(<SectionPageRenderer content={c} />);
      expect(screen.getByText('Add cards')).toBeInTheDocument();
    });

    it('renders each card with its title, sub, badge and text', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'cards', { items: [{ title: 'ফিচার এক', sub: 'সাবটাইটেল', badge: 'নতুন', text: 'বিস্তারিত বিবরণ' }] })])])]);
      render(<SectionPageRenderer content={c} />);
      expect(screen.getByText('ফিচার এক')).toBeInTheDocument();
      expect(screen.getByText('সাবটাইটেল')).toBeInTheDocument();
      expect(screen.getByText('নতুন')).toBeInTheDocument();
      expect(screen.getByText('বিস্তারিত বিবরণ')).toBeInTheDocument();
    });

    it('renders a connector arrow between the first two cards when p.connector is set', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'cards', { connector: true, items: [{ title: 'এক' }, { title: 'দুই' }] })])])]);
      const { container } = render(<SectionPageRenderer content={c} />);
      expect(container.querySelector('.lp2-conn')).toBeTruthy();
    });
  });
});
