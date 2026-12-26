import { cleanup, fireEvent, render as rtlRender, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SectionThemePanel from '@/components/landing-pages/SectionThemePanel';
import type { SectionTheme } from '@/components/landing-pages/sectionModel';

// The page-background section reuses SectionInspector's ImageField -> MediaLibraryModal, which
// always mounts (Dialog just hides it visually) and so always fires its own
// useQuery(supabase.storage...) on render -- same QueryClientProvider + stub storage client every
// other ImageField-using test file needs.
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
  return { bg: '#ffffff', surface: '#f5f5f5', text: '#111111', muted: '#666666', accent: '#e11111', accentText: '#ffffff', deep: '#000000', font: 'hind', radius: 8, ...overrides };
}

describe('SectionThemePanel', () => {
  it('editing a colour swatch calls onChange with just that one token', () => {
    const onChange = vi.fn();
    render(<SectionThemePanel theme={theme()} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('#e11111'), { target: { value: '#f97316' } });
    expect(onChange).toHaveBeenCalledWith({ accent: '#f97316' });
  });

  it('editing the font select calls onChange with the new font', () => {
    const onChange = vi.fn();
    render(<SectionThemePanel theme={theme()} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('Hind Siliguri'), { target: { value: 'anek' } });
    expect(onChange).toHaveBeenCalledWith({ font: 'anek' });
  });

  it('editing the radius field commits a number', () => {
    const onChange = vi.fn();
    render(<SectionThemePanel theme={theme({ radius: 8 })} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('8'), { target: { value: '20' } });
    expect(onChange).toHaveBeenCalledWith({ radius: 20 });
  });

  it('does not show the page-background section when onPageStyleChange is not provided', () => {
    render(<SectionThemePanel theme={theme()} onChange={vi.fn()} />);
    expect(screen.queryByText('Page background (behind every section)')).toBeNull();
  });

  it('uploading a page-background image calls onPageStyleChange with the uploaded URL', async () => {
    const onPageStyleChange = vi.fn();
    const { container } = render(<SectionThemePanel theme={theme()} onChange={vi.fn()} onPageStyleChange={onPageStyleChange} />);
    expect(screen.getByText('Page background (behind every section)')).toBeTruthy();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'bg.png', { type: 'image/png' });
    Object.defineProperty(fileInput, 'files', { value: [file] });
    fireEvent.change(fileInput);
    await vi.waitFor(() => {
      expect(onPageStyleChange).toHaveBeenCalledWith({ bgImage: expect.stringContaining('https://cdn.test/') });
    });
  });

  it('shows overlay/blur fields only once a page background image is set, and commits numbers', () => {
    const onPageStyleChange = vi.fn();
    render(<SectionThemePanel theme={theme()} onChange={vi.fn()} pageStyle={{}} onPageStyleChange={onPageStyleChange} />);
    expect(screen.queryByText('Overlay darkness (%)')).toBeNull();

    render(<SectionThemePanel theme={theme()} onChange={vi.fn()} pageStyle={{ bgImage: 'https://example.com/bg.jpg' }} onPageStyleChange={onPageStyleChange} />);
    fireEvent.change(screen.getByText('Overlay darkness (%)').nextElementSibling as HTMLInputElement, { target: { value: '30' } });
    expect(onPageStyleChange).toHaveBeenCalledWith({ overlay: 30 });
    fireEvent.change(screen.getByText('Blur (px)').nextElementSibling as HTMLInputElement, { target: { value: '6' } });
    expect(onPageStyleChange).toHaveBeenCalledWith({ bgBlur: 6 });
  });
});
