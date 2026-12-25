import { cleanup, fireEvent, render as rtlRender, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SectionPageBuilder from '@/components/landing-pages/SectionPageBuilder';
import type { Section, SectionPageContent, SectionTheme } from '@/components/landing-pages/sectionModel';

// Selecting an `image` widget renders the Settings panel's ImageField -> MediaLibraryModal, which
// always mounts (Dialog just hides it) and so always fires its own useQuery(supabase.storage...).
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

describe('SectionPageBuilder', () => {
  it('renders the canvas with the initial content, selectable', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    render(<SectionPageBuilder initialContent={c} />);
    expect(screen.getByText('শিরোনাম')).toBeTruthy();
  });

  it('clicking an Add-palette button inserts that widget type into the currently selected column', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    fireEvent.click(container.querySelector('[data-id="c1"]')!); // select the (empty) column
    fireEvent.click(screen.getByRole('button', { name: 'Add Heading' }));
    const added = container.querySelectorAll('h2[contenteditable]');
    expect(added.length).toBe(1);
  });

  it('with nothing selected, an Add-palette click falls back to the last column of the last section', () => {
    const c = page([section('s1', [col('c1', 12, [])]), section('s2', [col('c2', 12, [])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Heading' }));
    expect(container.querySelector('[data-id="c1"] h2[contenteditable]')).toBeNull();
    expect(container.querySelector('[data-id="c2"] h2[contenteditable]')).toBeTruthy();
  });

  it('"+ Section" appends a new one-column section', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    expect(container.querySelectorAll('section').length).toBe(1);
    fireEvent.click(screen.getByText('+ Section'));
    expect(container.querySelectorAll('section').length).toBe(2);
  });

  it('Undo/Redo buttons are disabled with no history, and undo reverts the last change', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    expect(screen.getByText('Undo')).toBeDisabled();
    expect(screen.getByText('Redo')).toBeDisabled();
    fireEvent.click(screen.getByText('+ Section'));
    expect(container.querySelectorAll('section').length).toBe(2);
    expect(screen.getByText('Undo')).not.toBeDisabled();
    fireEvent.click(screen.getByText('Undo'));
    expect(container.querySelectorAll('section').length).toBe(1);
    expect(screen.getByText('Redo')).not.toBeDisabled();
    fireEvent.click(screen.getByText('Redo'));
    expect(container.querySelectorAll('section').length).toBe(2);
  });

  it('Ctrl+Z / Ctrl+Shift+Z undo and redo the last change via the keyboard', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    fireEvent.click(screen.getByText('+ Section'));
    expect(container.querySelectorAll('section').length).toBe(2);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(container.querySelectorAll('section').length).toBe(1);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(container.querySelectorAll('section').length).toBe(2);
  });

  it('Delete removes the selected widget when focus is not in a text field, but not while typing in one', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    const heading = container.querySelector('h2[contenteditable]')!;
    fireEvent.click(heading); // selects w1, but focus/target below is the window listener's e.target
    fireEvent.keyDown(heading, { key: 'Delete' }); // target is the contentEditable field itself -> ignored
    expect(container.querySelector('h2[contenteditable]')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Delete' }); // target is window (not typing) -> deletes
    expect(container.querySelector('h2[contenteditable]')).toBeNull();
  });

  it('dropping a new-widget payload onto a column inserts it (same drop-target wiring as the renderer)', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    const colEl = container.querySelector('[data-id="c1"]')!;
    fireEvent.drop(colEl, { dataTransfer: { getData: () => JSON.stringify({ kind: 'new', type: 'text' }) } });
    expect(container.querySelector('p[contenteditable]')).toBeTruthy();
  });

  it('the Layers panel lists the page structure, and clicking a row selects it on the canvas', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    // Scoped to the Layers panel -- the Add-palette also has a card labelled "Heading".
    const layers = within(container.querySelector('[data-testid="lp2-layers"]')!);
    expect(layers.getByText('Heading')).toBeTruthy();
    fireEvent.click(layers.getByText('Heading'));
    expect(container.querySelector('[data-id="w1"]')!.className).toContain('lp2-sel');
  });

  it('deleting a widget from the Layers panel removes it from the canvas too', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    const layers = within(container.querySelector('[data-testid="lp2-layers"]')!);
    const row = layers.getByText('Heading').closest('div')!;
    fireEvent.click(row.querySelector('[title="মুছে ফেলুন"]')!);
    expect(container.querySelector('[data-id="w1"]')).toBeNull();
    expect(layers.queryByText('Heading')).toBeNull();
  });

  it('the Settings panel edits the selected widget\'s props, and the canvas reflects the change immediately', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'image', { src: '', alt: '' })])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    fireEvent.click(container.querySelector('[data-id="w1"]')!); // select the image placeholder
    // Both aside panels (Add palette, Settings) are <aside>s; the Settings one is the second, and
    // its first field for an `image` widget is the URL input.
    const inputs = container.querySelectorAll('aside input');
    fireEvent.change(inputs[0], { target: { value: 'https://example.com/photo.jpg' } });
    expect((container.querySelector('[data-id="w1"] img') as HTMLImageElement)?.src).toContain('photo.jpg');
  });

  it('calls onSave with the current content when Save is clicked, and omits the Save button when onSave is not passed', () => {
    const onSave = vi.fn();
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { rerender } = render(<SectionPageBuilder initialContent={c} onSave={onSave} />);
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].sections).toHaveLength(1);
    cleanup();
    render(<SectionPageBuilder initialContent={c} />);
    expect(screen.queryByText('Save')).toBeNull();
  });

  it('calls onChange with the live content on mount and after every edit, not just on explicit Save', () => {
    const onChange = vi.fn();
    const c = page([section('s1', [col('c1', 12, [])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} onChange={onChange} />);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].sections).toHaveLength(1);
    onChange.mockClear();
    fireEvent.click(container.querySelector('[data-id="c1"]')!);
    fireEvent.click(screen.getByRole('button', { name: 'Add Heading' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const latest = onChange.mock.calls[0][0] as SectionPageContent;
    expect(latest.sections[0].columns[0].widgets).toHaveLength(1);
  });

  it('shows the page-level Theme panel when nothing is selected, and switches to widget Settings once something is', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'শিরোনাম' })])])]);
    const { container } = render(<SectionPageBuilder initialContent={c} />);
    expect(screen.getByText('Theme')).toBeTruthy();
    expect(screen.getByText(/Page-wide colours/)).toBeTruthy();

    fireEvent.click(container.querySelector('[data-id="w1"]')!);
    expect(screen.getByText('Settings')).toBeTruthy();
    expect(screen.queryByText(/Page-wide colours/)).toBeNull();

    // Editing a colour swatch while a widget is selected should not be possible to confuse with
    // editing that widget -- clicking the canvas background (outside any [data-lp2]) deselects and
    // brings the Theme panel back.
    fireEvent.click(container.querySelector('.lp2-root')!);
    expect(screen.getByText(/Page-wide colours/)).toBeTruthy();
  });

  it('selecting a section on the canvas and editing its max width in the Settings panel updates the stored content', () => {
    const c = page([section('s1', [col('c1', 12, [])])]);
    const onChange = vi.fn();
    const { container } = render(<SectionPageBuilder initialContent={c} onChange={onChange} />);

    fireEvent.click(container.querySelector('[data-id="s1"]')!);
    expect(screen.getByText('Settings')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Max width (px)'), { target: { value: '960' } });
    const last = onChange.mock.calls.at(-1)![0];
    expect(last.sections[0].maxW).toBe(960);
  });

  it('the device-preview toggle constrains the canvas root width without touching stored content', () => {
    const c = page([section('s1', [col('c1', 12, [widget('w1', 'heading', { text: 'Hi' })])])]);
    const onChange = vi.fn();
    const { container } = render(<SectionPageBuilder initialContent={c} onChange={onChange} />);
    const root = () => container.querySelector('.lp2-root') as HTMLElement;

    // Desktop is the default: full width, no fixed px constraint.
    expect(root().style.width).toBe('100%');

    fireEvent.click(screen.getByTitle('Mobile'));
    expect(root().style.width).toBe('375px');
    onChange.mockClear();

    fireEvent.click(screen.getByTitle('Tablet'));
    expect(root().style.width).toBe('768px');
    // Switching preview device is purely visual -- it must never push a history entry/onChange.
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTitle('Desktop'));
    expect(root().style.width).toBe('100%');
  });
});
