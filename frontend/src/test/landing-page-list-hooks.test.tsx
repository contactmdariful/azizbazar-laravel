import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Regression test for a real production crash: creating a landing page from a template, or
// clicking "Edit" on an existing page, flipped `editing` from null to a page id from inside an
// event handler while LandingPageList stayed mounted. The component used to have
// `if (editing) return <LandingPageBuilder .../>;` BEFORE a `useMemo` call further down, so that
// render called fewer hooks than the previous one -- React's "Rendered fewer hooks than expected"
// error -- which the top-level AppCrashGuard caught, showing "Something went wrong while loading."
// on the live admin Landing Pages page. This test fails loudly (via the thrown render error) if
// that ordering regresses, without needing a real backend, router, or query client.

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

let searchParams = new URLSearchParams();
vi.mock('react-router-dom', () => ({
  useSearchParams: () => [searchParams, vi.fn()],
}));

const mockPages = [{ id: 'page-1', title: 'প্রাকৃতিক খাবার / মধু', slug: 'page-1', status: 'draft' }];
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: () => ({ data: { pages: mockPages, is_premium: true, landing_page_limit: null, count: 1 }, isLoading: false, refetch: vi.fn() }),
}));

// The builder and template picker are exercised by their own tests; here we only need to prove
// LandingPageList itself survives the null -> id transition of `editing` without a hook-order crash.
vi.mock('@/components/landing-pages/LandingPageBuilder', () => ({
  LandingPageBuilder: ({ pageId }: { pageId: string }) => <div data-testid="builder-mounted">builder for {pageId}</div>,
}));
vi.mock('@/components/landing-pages/LandingPageTemplatePicker', () => ({
  LandingPageTemplatePicker: () => <div>picker</div>,
}));

import { LandingPageList } from '@/components/landing-pages/LandingPageList';

afterEach(cleanup);
beforeEach(() => { searchParams = new URLSearchParams(); });

describe('LandingPageList — editing state does not break the Rules of Hooks', () => {
  it('opens the builder when clicking Edit on an existing page, without crashing', () => {
    render(<LandingPageList isAdmin />);
    expect(screen.getByText('প্রাকৃতিক খাবার / মধু')).toBeInTheDocument();

    // Before the fix, this click set `editing`, forcing a render with fewer hooks than before and
    // throwing "Rendered fewer hooks than expected" -- caught only by the top-level crash guard in
    // the real app, but surfacing here as a thrown error from render(), which fails this test.
    expect(() => fireEvent.click(screen.getByRole('button', { name: 'Edit' }))).not.toThrow();
    expect(screen.getByTestId('builder-mounted')).toHaveTextContent('builder for page-1');
  });

  it('starts already editing (?edit=<id> in the URL) without crashing on the very first render too', () => {
    searchParams = new URLSearchParams('edit=page-1');
    expect(() => render(<LandingPageList isAdmin />)).not.toThrow();
    expect(screen.getByTestId('builder-mounted')).toHaveTextContent('builder for page-1');
  });
});
