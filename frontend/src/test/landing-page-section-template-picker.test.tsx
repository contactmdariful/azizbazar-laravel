import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// jsdom has no ResizeObserver -- ScaledSectionPreview's thumbnail (and the Carousel used by
// slider/reviews widgets inside the rendered templates) need one.
beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

// Covers the "নতুন এডিটর (Beta)" -> template picker -> create flow added to pick a starting point
// for a new Section-model (builder2) page from Zabely's ported template catalog, instead of always
// starting from a blank page.

const { invoke } = vi.hoisted(() => ({
  invoke: vi.fn(async (_fn: string, { body }: any) => {
    expect(body.action).toBe('create');
    expect(body.mode).toBe('builder2');
    return { data: { page: { id: 'new-v2-page' } }, error: null };
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke } } }));

let searchParams = new URLSearchParams();
vi.mock('react-router-dom', () => ({
  useSearchParams: () => [searchParams, vi.fn()],
}));

const mockPages: any[] = [];
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: () => ({ data: { pages: mockPages, is_premium: true, landing_page_limit: null, count: 0 }, isLoading: false, refetch: vi.fn() }),
}));

vi.mock('@/components/landing-pages/LandingPageBuilder', () => ({ LandingPageBuilder: () => <div>v1 builder</div> }));
vi.mock('@/components/landing-pages/LandingPageTemplatePicker', () => ({ LandingPageTemplatePicker: () => <div>v1 picker</div> }));
vi.mock('@/components/landing-pages/SectionPageBuilderPage', () => ({
  SectionPageBuilderPage: ({ pageId }: { pageId: string }) => <div data-testid="v2-builder-mounted">v2 builder for {pageId}</div>,
}));

import { LandingPageList } from '@/components/landing-pages/LandingPageList';

afterEach(cleanup);
beforeEach(() => { searchParams = new URLSearchParams(); invoke.mockClear(); });

describe('LandingPageList — v2 template picker', () => {
  it('opens the template picker from the "নতুন এডিটর (Beta)" button, without touching the v1 picker', () => {
    render(<LandingPageList isAdmin />);
    expect(screen.queryByText(/একটি টেমপ্লেট বেছে নিন/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /নতুন এডিটর \(Beta\)/ }));
    expect(screen.getByText(/একটি টেমপ্লেট বেছে নিন/)).toBeInTheDocument();
    // every generic template plus Blank is listed as its own card
    expect(screen.getByText('Clean Classic')).toBeInTheDocument();
    expect(screen.getByText('Blank', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText('v1 picker')).not.toBeInTheDocument();
  });

  it('creates a builder2 page from the Blank card and opens the v2 builder for it', async () => {
    render(<LandingPageList isAdmin />);
    fireEvent.click(screen.getByRole('button', { name: /নতুন এডিটর \(Beta\)/ }));
    fireEvent.click(screen.getByText('Blank', { selector: 'p' }).closest('button')!);
    fireEvent.click(await screen.findByRole('button', { name: 'তৈরি করুন' }));
    expect(await screen.findByTestId('v2-builder-mounted')).toHaveTextContent('v2 builder for new-v2-page');
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('creates a builder2 page pre-filled from a named template (not an empty page)', async () => {
    render(<LandingPageList isAdmin />);
    fireEvent.click(screen.getByRole('button', { name: /নতুন এডিটর \(Beta\)/ }));
    fireEvent.click(screen.getByText('Clean Classic'));
    fireEvent.click(await screen.findByRole('button', { name: 'তৈরি করুন' }));
    expect(await screen.findByTestId('v2-builder-mounted')).toBeInTheDocument();
    const call = invoke.mock.calls[0][1];
    expect(call.body.tree.sections.length).toBeGreaterThan(1); // more than just the order section + footer a blank page gets
    expect(call.body.title).toBe('Clean Classic');
  });
});
