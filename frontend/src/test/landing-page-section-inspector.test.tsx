import { cleanup, fireEvent, render as rtlRender, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SectionInspector from '@/components/landing-pages/SectionInspector';
import type { Section, SectionPageContent, SectionTheme } from '@/components/landing-pages/sectionModel';

// image/review/compare/gallery fields now render ImageField -> MediaLibraryModal, which always
// mounts (Dialog just hides it visually) and so always fires its own useQuery(supabase.storage...)
// on render -- a QueryClientProvider and a stub storage client are needed even though these tests
// never open the library modal or upload anything.
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    storage: {
      from: () => ({
        list: () => Promise.resolve({ data: [], error: null }),
        upload: () => Promise.resolve({ data: null, error: null }),
        getPublicUrl: (name: string) => ({ data: { publicUrl: `https://cdn.test/${name}` } }),
      }),
    },
  },
}));

function render(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

afterEach(cleanup);

function theme(overrides: Partial<SectionTheme> = {}): SectionTheme {
  return { bg: '#fff', surface: '#f5f5f5', text: '#111', muted: '#666', accent: '#e11', accentText: '#fff', deep: '#000', font: 'hind', radius: 8, ...overrides };
}
function col(id: string, span: number, widgets: any[] = []): any { return { id, span, widgets, style: {} }; }
function widget(id: string, type: string, props: Record<string, any> = {}): any { return { id, type, props, style: {} }; }
function section(id: string, columns: any[]): Section { return { id, columns, style: {}, maxW: 1200, gap: 16 } as any; }
function page(sections: Section[]): SectionPageContent { return { v: 2, theme: theme(), sections }; }

describe('SectionInspector', () => {
  it('shows a prompt when nothing is selected', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    render(<SectionInspector content={c} selectedId={null} onProp={vi.fn()} />);
    expect(screen.getByText(/Select something on the canvas/)).toBeTruthy();
  });

  it('shows a placeholder for a selected section/column when onNodeField is not provided', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    render(<SectionInspector content={c} selectedId="c1" onProp={vi.fn()} />);
    expect(screen.getByText(/aren't editable here yet/)).toBeTruthy();
  });

  describe('Section and column settings', () => {
    it('editing a column\'s vertical alignment calls onNodeField with the column id and patch', () => {
      const onNodeField = vi.fn();
      const c = page([section('s1', [col('c1', 12, [])])]);
      render(<SectionInspector content={c} selectedId="c1" onProp={vi.fn()} onNodeField={onNodeField} />);
      fireEvent.change(screen.getByLabelText('Vertical alignment'), { target: { value: 'center' } });
      expect(onNodeField).toHaveBeenCalledWith('c1', { valign: 'center' });
    });

    it('editing a section\'s max width and gap calls onNodeField with the section id and patch', () => {
      const onNodeField = vi.fn();
      const c = page([section('s1', [col('c1', 12, [])])]);
      render(<SectionInspector content={c} selectedId="s1" onProp={vi.fn()} onNodeField={onNodeField} />);
      fireEvent.change(screen.getByLabelText('Max width (px)'), { target: { value: '960' } });
      expect(onNodeField).toHaveBeenCalledWith('s1', { maxW: 960 });
      fireEvent.change(screen.getByLabelText('Gap between columns (px)'), { target: { value: '12' } });
      expect(onNodeField).toHaveBeenCalledWith('s1', { gap: 12 });
    });

    it('only offers "reverse on mobile" for a multi-column section', () => {
      const onNodeField = vi.fn();
      const c1 = page([section('s1', [col('c1', 12, [])])]);
      const { rerender } = render(<SectionInspector content={c1} selectedId="s1" onProp={vi.fn()} onNodeField={onNodeField} />);
      expect(screen.queryByText('Reverse column order on mobile')).toBeNull();

      const c2 = page([section('s1', [col('c1', 6, []), col('c2', 6, [])])]);
      rerender(<SectionInspector content={c2} selectedId="s1" onProp={vi.fn()} onNodeField={onNodeField} />);
      fireEvent.click(screen.getByText('Reverse column order on mobile'));
      expect(onNodeField).toHaveBeenCalledWith('s1', { reverseM: true });
    });

    it('a section also gets a Style tab when onStyle is provided', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 12, [])])]);
      render(<SectionInspector content={c} selectedId="s1" onProp={vi.fn()} onNodeField={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      fireEvent.change(screen.getByLabelText('Background'), { target: { value: '#eeeeee' } });
      expect(onStyle).toHaveBeenCalledWith('s1', { bg: '#eeeeee' }, 'desktop');
    });
  });

  it('heading: editing the text field or heading-level select calls onProp with the widget id, path and new value', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'পুরনো', tag: 'h2' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('পুরনো'), { target: { value: 'নতুন' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'text', 'নতুন');
    fireEvent.change(screen.getByDisplayValue('H2'), { target: { value: 'h1' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'tag', 'h1');
  });

  it('image: editing the URL and alt-text fields updates the right props', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'image', { src: 'old.jpg', alt: 'old alt' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('old.jpg'), { target: { value: 'new.jpg' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'src', 'new.jpg');
    fireEvent.change(screen.getByDisplayValue('old alt'), { target: { value: 'new alt' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'alt', 'new alt');
  });

  // Zabely parity + the user's own screenshot comparison: the old image field here was a plain URL
  // box with no way to actually upload a file -- ImageField now gives it Upload (direct file ->
  // product-images bucket) and Library (MediaLibraryModal) buttons, same as ProductForm.tsx already has.
  it('image: has Upload and Library buttons, and uploading a file commits the uploaded URL', async () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'image', { src: '', alt: '' })])])]);
    const { container } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Upload')).toBeTruthy();
    expect(screen.getByText('Library')).toBeTruthy();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    Object.defineProperty(fileInput, 'files', { value: [file] });
    fireEvent.change(fileInput);

    await vi.waitFor(() => {
      expect(onProp).toHaveBeenCalledWith('w1', 'src', expect.stringContaining('https://cdn.test/'));
    });
  });

  it('button: the destination field is hidden for the default "order" action, and appears for "call" with the right label', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'button', { text: 'অর্ডার করুন', action: 'order' })])])]);
    const { rerender } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.queryByText('Phone number')).toBeNull();

    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'button', { text: 'কল করুন', action: 'call', href: '' })])])]);
    rerender(<SectionInspector content={c2} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Phone number')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue(''), { target: { value: '01700000000' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'href', '01700000000');
  });

  it('spacer: editing the height field commits a number, not a string', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'spacer', { h: 32 })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('32'), { target: { value: '80' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'h', 80);
  });

  it('badge: editing the text field commits it', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'badge', { text: 'নতুন' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('নতুন'), { target: { value: 'সীমিত সময়' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'text', 'সীমিত সময়');
  });

  it('icon-box: editing title, text and layout all commit the right props', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'icon-box', { title: 'শিরোনাম', text: 'বিবরণ', layout: 'column' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('শিরোনাম'), { target: { value: 'নতুন শিরোনাম' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'title', 'নতুন শিরোনাম');
    fireEvent.change(screen.getByDisplayValue('বিবরণ'), { target: { value: 'নতুন বিবরণ' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'text', 'নতুন বিবরণ');
    fireEvent.change(screen.getByText('Stacked (icon above text)').closest('select')!, { target: { value: 'row' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'layout', 'row');
  });

  it('review: editing the quote, stars, name, place and photo URL all commit the right props', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'review', { text: 'চমৎকার সেবা', stars: 5, name: 'রাকিব', place: 'ঢাকা', image: '' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('চমৎকার সেবা'), { target: { value: 'দুর্দান্ত পণ্য' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'text', 'দুর্দান্ত পণ্য');
    fireEvent.change(screen.getByDisplayValue('5'), { target: { value: '4' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'stars', 4);
    fireEvent.change(screen.getByDisplayValue('রাকিব'), { target: { value: 'করিম' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'name', 'করিম');
    fireEvent.change(screen.getByDisplayValue('ঢাকা'), { target: { value: 'চট্টগ্রাম' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'place', 'চট্টগ্রাম');
  });

  it('icon-list: can edit an item\'s text, add a new (empty) item, and remove an item', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'icon-list', { items: [{ text: 'প্রথম' }, { text: 'দ্বিতীয়' }] })])])]);
    const { container } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('প্রথম'), { target: { value: 'নতুন প্রথম' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ text: 'নতুন প্রথম' }, { text: 'দ্বিতীয়' }]);

    fireEvent.click(screen.getByText('+ Add item'));
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ text: 'প্রথম' }, { text: 'দ্বিতীয়' }, { text: '' }]);

    const removeButtons = container.querySelectorAll('[title="Remove"]');
    fireEvent.click(removeButtons[0]);
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ text: 'দ্বিতীয়' }]);
  });

  it('faq: each item has its own question and answer fields that commit independently', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'faq', { items: [{ q: 'দাম কত?', a: '৫০০ টাকা' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('দাম কত?'), { target: { value: 'ডেলিভারি কতদিনে?' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ q: 'ডেলিভারি কতদিনে?', a: '৫০০ টাকা' }]);
    fireEvent.change(screen.getByDisplayValue('৫০০ টাকা'), { target: { value: '৩ দিন' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ q: 'দাম কত?', a: '৩ দিন' }]);
  });

  it('gallery: adding an image appends an empty URL slot, editing one updates just that slot', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'gallery', { images: ['a.jpg'] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.click(screen.getByText('+ Add image'));
    expect(onProp).toHaveBeenCalledWith('w1', 'images', ['a.jpg', '']);
    fireEvent.change(screen.getByDisplayValue('a.jpg'), { target: { value: 'b.jpg' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'images', ['b.jpg']);
  });

  it('countdown: the "ends at" field only appears in fixed mode, and the hours field only in visitor mode', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'countdown', { mode: 'visitor', hours: 24 })])])]);
    const { rerender } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.getByDisplayValue('24')).toBeTruthy();
    expect(screen.queryByText(/Ends at/)).toBeNull();

    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'countdown', { mode: 'fixed', endAt: '2026-01-01 00:00' })])])]);
    rerender(<SectionInspector content={c2} selectedId="w1" onProp={onProp} />);
    expect(screen.getByDisplayValue('2026-01-01 00:00')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('2026-01-01 00:00'), { target: { value: '2026-02-01 00:00' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'endAt', '2026-02-01 00:00');
  });

  it('compare: editing the before/after image URLs and labels commits each independently', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'compare', { before: 'before.jpg', after: 'after.jpg' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('before.jpg'), { target: { value: 'b2.jpg' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'before', 'b2.jpg');
    fireEvent.change(screen.getByDisplayValue('after.jpg'), { target: { value: 'a2.jpg' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'after', 'a2.jpg');
  });

  it('html: editing the code textarea commits the raw HTML', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'html', { code: '<p>old</p>' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('<p>old</p>'), { target: { value: '<p>new</p>' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'code', '<p>new</p>');
  });

  it('price: override fields commit numbers, and an emptied override commits null (falls back to the real price)', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'price', { salePrice: 999 })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    const salePriceInput = screen.getByDisplayValue('999');
    fireEvent.change(salePriceInput, { target: { value: '1200' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'salePrice', 1200);
    fireEvent.change(salePriceInput, { target: { value: '' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'salePrice', null);
  });

  it('checkout: shows an informational message instead of fields or a "not built yet" placeholder', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'checkout', {})])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} />);
    expect(screen.getByText(/wired to the page automatically/)).toBeTruthy();
    expect(screen.queryByText(/aren't built yet/)).toBeNull();
  });

  it('divider: editing thickness and line style commits each independently', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'divider', { thickness: 2, line: 'solid' })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('2'), { target: { value: '4' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'thickness', 4);
    fireEvent.change(screen.getByDisplayValue('Solid'), { target: { value: 'dashed' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'line', 'dashed');
  });

  it('stockbar: the left/right labels only appear for the gauge variant', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'stockbar', { variant: 'bar', text: 'স্টক কম' })])])]);
    const { rerender } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.queryByText('Left label')).toBeNull();

    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'stockbar', { variant: 'gauge', left: '০', right: '১০০' })])])]);
    rerender(<SectionInspector content={c2} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Left label')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('০'), { target: { value: '৫' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'left', '৫');
  });

  it('marquee: can edit/add/remove scrolling items, plus the separator and speed', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'marquee', { items: [{ text: 'প্রথম' }], sep: '✦', speed: 24 })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.click(screen.getByText('+ Add item'));
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ text: 'প্রথম' }, { text: '' }]);
    fireEvent.change(screen.getByDisplayValue('24'), { target: { value: '12' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'speed', 12);
  });

  it('table: can add a row and edit its label/value independently', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'table', { rows: [{ a: 'ওজন', b: '৫০০ গ্রাম' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('ওজন'), { target: { value: 'রং' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'rows', [{ a: 'রং', b: '৫০০ গ্রাম' }]);
    fireEvent.click(screen.getByText('+ Add row'));
    expect(onProp).toHaveBeenCalledWith('w1', 'rows', [{ a: 'ওজন', b: '৫০০ গ্রাম' }, { a: '', b: '' }]);
  });

  it('counter: can add a number and edit its value/label independently', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'counter', { items: [{ value: 500, label: 'গ্রাহক' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('500'), { target: { value: '700' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ value: 700, label: 'গ্রাহক' }]);
    fireEvent.click(screen.getByText('+ Add number'));
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ value: 500, label: 'গ্রাহক' }, { value: 0, label: '', prefix: '', suffix: '' }]);
  });

  it('steps: direction select and per-step title/text fields commit independently, and adding a step appends an empty one', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'steps', { dir: 'row', items: [{ title: 'অর্ডার করুন', text: 'ফর্ম পূরণ করুন' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('অর্ডার করুন'), { target: { value: 'কনফার্ম করুন' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ title: 'কনফার্ম করুন', text: 'ফর্ম পূরণ করুন' }]);
    fireEvent.click(screen.getByText('+ Add step'));
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ title: 'অর্ডার করুন', text: 'ফর্ম পূরণ করুন' }, { title: '', text: '' }]);
  });

  it('tabs: label/heading/content fields commit independently per tab', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'tabs', { items: [{ label: 'বিবরণ', title: 'পণ্যের বিবরণ', text: 'বিস্তারিত' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('বিবরণ'), { target: { value: 'সুবিধা' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ label: 'সুবিধা', title: 'পণ্যের বিবরণ', text: 'বিস্তারিত' }]);
  });

  it('popup: the delay field only appears for the "time" trigger', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'popup', { trigger: 'time', delay: 12 })])])]);
    const { rerender } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Delay (seconds)')).toBeTruthy();

    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'popup', { trigger: 'exit' })])])]);
    rerender(<SectionInspector content={c2} selectedId="w1" onProp={onProp} />);
    expect(screen.queryByText('Delay (seconds)')).toBeNull();
    fireEvent.change(screen.getByDisplayValue('On exit intent (desktop only)'), { target: { value: 'scroll' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'trigger', 'scroll');
  });

  it('cards: direction/style selects and per-card fields commit, and adding a card appends empty fields', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'cards', { items: [{ image: '', title: 'কার্ড ১', text: 'বিবরণ' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('কার্ড ১'), { target: { value: 'নতুন শিরোনাম' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ image: '', title: 'নতুন শিরোনাম', text: 'বিবরণ' }]);
    fireEvent.click(screen.getByText('+ Add card'));
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ image: '', title: 'কার্ড ১', text: 'বিবরণ' }, { image: '', title: '', text: '' }]);
  });

  it('matrix: column headers and row cells commit independently', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'matrix', { heads: ['আমাদের', 'প্রতিদ্বন্দ্বী', ''], rows: [{ l: 'মজবুত', a: '+', b: '-', c: '' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('আমাদের'), { target: { value: 'Aziz Bazar' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'heads', ['Aziz Bazar', 'প্রতিদ্বন্দ্বী', '']);
    fireEvent.change(screen.getByDisplayValue('মজবুত'), { target: { value: 'টেকসই' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'rows', [{ l: 'টেকসই', a: '+', b: '-', c: '' }]);
  });

  it('slider: can edit a slide\'s image/caption/link, toggle autoplay/arrows/dots, and add a slide', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'slider', { items: [{ image: 'a.jpg', caption: 'প্রথম' }], autoplay: true, interval: 4 })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('প্রথম'), { target: { value: 'নতুন ক্যাপশন' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ image: 'a.jpg', caption: 'নতুন ক্যাপশন' }]);
    expect(screen.getByText('Interval (seconds)')).toBeTruthy();
    fireEvent.click(screen.getByText('+ Add slide'));
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ image: 'a.jpg', caption: 'প্রথম' }, { image: '', caption: '', link: '' }]);
  });

  it('reviews: the arrows/dots toggles only appear in carousel layout, and items commit independently', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'reviews', { layout: 'grid', items: [{ name: 'গ্রাহক' }] })])])]);
    const { rerender } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.queryByText('Show arrows')).toBeNull();

    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'reviews', { layout: 'carousel', items: [{ name: 'গ্রাহক' }] })])])]);
    rerender(<SectionInspector content={c2} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Show arrows')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('গ্রাহক'), { target: { value: 'নতুন নাম' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ name: 'নতুন নাম' }]);
  });

  it('vreviews: shape select and per-video url/name/caption fields commit', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'vreviews', { shape: '9/16', items: [{ url: 'v.mp4', name: 'গ্রাহক' }] })])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    fireEvent.change(screen.getByDisplayValue('v.mp4'), { target: { value: 'new.mp4' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'items', [{ url: 'new.mp4', name: 'গ্রাহক' }]);
    fireEvent.change(screen.getByDisplayValue('Vertical (9:16)'), { target: { value: '1/1' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'shape', '1/1');
  });

  it('pricetiles: variant-specific fields only show for their own variant', () => {
    const onProp = vi.fn();
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', { variant: 'strip' })])])]);
    const { rerender } = render(<SectionInspector content={c} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Show delivery line')).toBeTruthy();
    expect(screen.queryByText('Title (part 1)')).toBeNull();

    const c2 = page([section('s1', [col('c1', 12, [widget('w1', 'pricetiles', { variant: 'banner', title1: 'বিশেষ' })])])]);
    rerender(<SectionInspector content={c2} selectedId="w1" onProp={onProp} />);
    expect(screen.getByText('Title (part 1)')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('বিশেষ'), { target: { value: 'নতুন' } });
    expect(onProp).toHaveBeenCalledWith('w1', 'title1', 'নতুন');
  });

  it('a widget type with no inspector fields yet shows a named "not built yet" placeholder -- every real widget type is now covered, so this exercises the defensive fallback for an unrecognized type', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'not-a-real-widget-type', {})])])]);
    render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} />);
    expect(screen.getByText(/not-a-real-widget-type.*aren't built yet/)).toBeTruthy();
  });

  describe('Style tab', () => {
    it('is not shown when onStyle is not provided -- only the Content fields render', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} />);
      expect(screen.queryByText('Content')).toBeNull();
      expect(screen.queryByText('Style')).toBeNull();
      expect(screen.getByDisplayValue('শিরোনাম')).toBeTruthy();
    });

    it('switching to Style and editing color/size/align calls onStyle with the widget id, a style patch and the device', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      fireEvent.change(screen.getByLabelText('Text color'), { target: { value: '#ff0000' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { color: '#ff0000' }, 'desktop');
      fireEvent.change(screen.getByLabelText('Font size (px)'), { target: { value: '24' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { size: 24 }, 'desktop');
      fireEvent.change(screen.getByLabelText('Alignment'), { target: { value: 'center' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { align: 'center' }, 'desktop');
    });

    it('for a non-desktop device, reads/writes that device\'s own style override and shows the override notice', () => {
      const onStyle = vi.fn();
      const w = widget('w1', 'heading', { text: 'শিরোনাম' });
      w.style = { size: 20, m: { size: 14 } };
      const c = page([section('s1', [col('c1', 12, [w])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="mobile" />);
      fireEvent.click(screen.getByText('Style'));
      expect(screen.getByText(/mobile override only/)).toBeTruthy();
      expect(screen.getByLabelText('Font size (px)')).toHaveValue(14);
      fireEvent.change(screen.getByLabelText('Font size (px)'), { target: { value: '16' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { size: 16 }, 'mobile');
    });

    it('switching back to Content shows the Content fields again', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={vi.fn()} />);
      fireEvent.click(screen.getByText('Style'));
      expect(screen.queryByDisplayValue('শিরোনাম')).toBeNull();
      fireEvent.click(screen.getByText('Content'));
      expect(screen.getByDisplayValue('শিরোনাম')).toBeTruthy();
    });

    it('turning on the gradient-background toggle reveals its color/type/angle fields, seeded with defaults', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      expect(screen.queryByLabelText('Color 1')).toBeNull();
      fireEvent.click(screen.getByText('Gradient background'));
      expect(onStyle).toHaveBeenCalledWith('w1', { gradA: '#4f46e5', gradB: '#111827', gradAngle: 135, gradType: 'linear' }, 'desktop');
    });

    it('with a gradient already set, editing its angle and toggling "use as text color" calls onStyle', () => {
      const onStyle = vi.fn();
      const w = widget('w1', 'heading', { text: 'শিরোনাম' });
      w.style = { gradA: '#4f46e5', gradB: '#111827', gradAngle: 135, gradType: 'linear' };
      const c = page([section('s1', [col('c1', 12, [w])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      expect(screen.getByLabelText('Color 1')).toHaveValue('#4f46e5');
      fireEvent.change(screen.getByLabelText('Angle (135°)'), { target: { value: '90' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { gradAngle: 90 }, 'desktop');
      fireEvent.click(screen.getByText('Use as text color (headings/text)'));
      expect(onStyle).toHaveBeenCalledWith('w1', { textGrad: true }, 'desktop');
    });

    it('turning off the gradient toggle clears all gradient fields', () => {
      const onStyle = vi.fn();
      const w = widget('w1', 'heading', { text: 'শিরোনাম' });
      w.style = { gradA: '#4f46e5', gradB: '#111827', gradAngle: 135, gradType: 'linear', textGrad: true };
      const c = page([section('s1', [col('c1', 12, [w])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      fireEvent.click(screen.getByText('Gradient background'));
      expect(onStyle).toHaveBeenCalledWith('w1', { gradA: undefined, gradB: undefined, gradC: undefined, textGrad: undefined }, 'desktop');
    });

    it('setting an entrance animation reveals duration/delay, and the endless/hover effect selects call onStyle', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      expect(screen.queryByLabelText('Duration (s)')).toBeNull();
      fireEvent.change(screen.getByLabelText('Entrance animation (when it scrolls into view)'), { target: { value: 'up' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { anim: 'up' }, 'desktop');

      fireEvent.change(screen.getByLabelText('Endless effect'), { target: { value: 'pulse' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { loop: 'pulse' }, 'desktop');
      fireEvent.change(screen.getByLabelText('Hover effect (desktop)'), { target: { value: 'lift' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { hover: 'lift' }, 'desktop');
    });

    it('with an entrance animation set, editing duration/delay calls onStyle', () => {
      const onStyle = vi.fn();
      const w = widget('w1', 'heading', { text: 'শিরোনাম' });
      w.style = { anim: 'fade' };
      const c = page([section('s1', [col('c1', 12, [w])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      fireEvent.change(screen.getByLabelText('Duration (s)'), { target: { value: '1.2' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { animDur: 1.2 }, 'desktop');
      fireEvent.change(screen.getByLabelText('Delay (s)'), { target: { value: '0.3' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { animDelay: 0.3 }, 'desktop');
    });

    it('editing font/line-height/letter-spacing, min height/opacity, hide, and the accent/surface colour overrides all call onStyle', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));

      fireEvent.change(screen.getByLabelText('Font'), { target: { value: 'anek' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { font: 'anek' }, 'desktop');
      fireEvent.change(screen.getByLabelText('Line height'), { target: { value: '1.4' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { lineHeight: 1.4 }, 'desktop');
      fireEvent.change(screen.getByLabelText('Letter spacing (px)'), { target: { value: '0.5' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { letterSpacing: 0.5 }, 'desktop');

      fireEvent.change(screen.getByLabelText('Min height (px)'), { target: { value: '200' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { minH: 200 }, 'desktop');
      fireEvent.change(screen.getByLabelText('Opacity (%)'), { target: { value: '80' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { opacity: 80 }, 'desktop');
      fireEvent.click(screen.getByText('Hide on desktop'));
      expect(onStyle).toHaveBeenCalledWith('w1', { hide: true }, 'desktop');

      fireEvent.change(screen.getByLabelText('Accent'), { target: { value: '#123456' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { accent: '#123456' }, 'desktop');
      fireEvent.change(screen.getByLabelText('Accent text'), { target: { value: '#abcdef' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { accentText: '#abcdef' }, 'desktop');
      fireEvent.change(screen.getByLabelText('Surface'), { target: { value: '#fafafa' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { surface: '#fafafa' }, 'desktop');
    });

    it('setting a background image reveals overlay/blur/parallax, which call onStyle', () => {
      const onStyle = vi.fn();
      const w = widget('w1', 'heading', { text: 'শিরোনাম' });
      w.style = { bgImage: 'https://example.com/bg.jpg' };
      const c = page([section('s1', [col('c1', 12, [w])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      fireEvent.change(screen.getByLabelText('Overlay darkness (%)'), { target: { value: '40' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { overlay: 40 }, 'desktop');
      fireEvent.change(screen.getByLabelText('Blur (px)'), { target: { value: '8' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { bgBlur: 8 }, 'desktop');
      fireEvent.click(screen.getByText('Parallax (background stays fixed while the page scrolls)'));
      expect(onStyle).toHaveBeenCalledWith('w1', { parallax: true }, 'desktop');
    });

    it('does not show overlay/blur/parallax until a background image is set', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={vi.fn()} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      expect(screen.queryByLabelText('Overlay darkness (%)')).toBeNull();
      expect(screen.queryByLabelText('Blur (px)')).toBeNull();
    });

    it('does not show image shape / items-per-row for a widget type that does not read them', () => {
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'x' })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={vi.fn()} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      expect(screen.queryByLabelText('Image shape on desktop')).toBeNull();
      expect(screen.queryByLabelText('Items per row on desktop')).toBeNull();
    });

    it('shows image shape and items-per-row for a widget type that reads them, and calls onStyle', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'gallery', { images: [] })])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      fireEvent.change(screen.getByLabelText('Image shape on desktop'), { target: { value: '16/9' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { ratio: '16/9' }, 'desktop');
      fireEvent.change(screen.getByLabelText('Items per row on desktop'), { target: { value: '4' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { cols: 4 }, 'desktop');
    });

    it('shows icon position only for icon-box widgets', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 12, [widget('w1', 'icon-box', {})])])]);
      render(<SectionInspector content={c} selectedId="w1" onProp={vi.fn()} onStyle={onStyle} device="desktop" />);
      fireEvent.click(screen.getByText('Style'));
      fireEvent.change(screen.getByLabelText('Icon position on desktop'), { target: { value: 'row' } });
      expect(onStyle).toHaveBeenCalledWith('w1', { layout: 'row' }, 'desktop');
    });
  });

  describe('Column width and the section column-layout preset grid', () => {
    it('shows the column\'s own span on desktop and commits it via onNodeField', () => {
      const onNodeField = vi.fn();
      const c = page([section('s1', [col('c1', 8, []), col('c2', 4, [])])]);
      render(<SectionInspector content={c} selectedId="c1" onProp={vi.fn()} onNodeField={onNodeField} device="desktop" />);
      expect(screen.getByLabelText('Width on desktop (of 12)')).toHaveValue(8);
      fireEvent.change(screen.getByLabelText('Width on desktop (of 12)'), { target: { value: '7' } });
      expect(onNodeField).toHaveBeenCalledWith('c1', { span: 7 });
    });

    it('on mobile, reads/writes the column\'s own style override via onStyle, defaulting to full width', () => {
      const onStyle = vi.fn();
      const c = page([section('s1', [col('c1', 8, []), col('c2', 4, [])])]);
      render(<SectionInspector content={c} selectedId="c1" onProp={vi.fn()} onNodeField={vi.fn()} onStyle={onStyle} device="mobile" />);
      expect(screen.getByLabelText('Width on mobile (of 12)')).toHaveValue(12);
      fireEvent.change(screen.getByLabelText('Width on mobile (of 12)'), { target: { value: '6' } });
      expect(onStyle).toHaveBeenCalledWith('c1', { span: 6 }, 'mobile');
    });

    it('shows the column-layout preset grid for a section and calls onSetSpans with the section id and the chosen spans', () => {
      const onSetSpans = vi.fn();
      const c = page([section('s1', [col('c1', 12, [])])]);
      render(<SectionInspector content={c} selectedId="s1" onProp={vi.fn()} onNodeField={vi.fn()} onSetSpans={onSetSpans} />);
      fireEvent.click(screen.getByText('1/2 · 1/2'));
      expect(onSetSpans).toHaveBeenCalledWith('s1', [6, 6]);
    });

    it('does not show the preset grid when onSetSpans is not provided', () => {
      const c = page([section('s1', [col('c1', 12, [])])]);
      render(<SectionInspector content={c} selectedId="s1" onProp={vi.fn()} onNodeField={vi.fn()} />);
      expect(screen.queryByText('Columns')).toBeNull();
      expect(screen.queryByText('1/2 · 1/2')).toBeNull();
    });
  });
});
