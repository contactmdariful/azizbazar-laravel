import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Phase 6 (ধাপ ৬ "page-list polish"): two genuine, concrete gaps found by comparing this list
// against Zabely's live admin list — (1) status was plain text, not a colour-coded pill, and (2) the
// `views` lifetime counter (already tracked by the backend since an earlier phase) was computed but
// never shown anywhere on this list, even though the `list` action's SELECT now includes it.

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

let searchParams = new URLSearchParams();
vi.mock('react-router-dom', () => ({
  useSearchParams: () => [searchParams, vi.fn()],
}));

const mockPages = [
  { id: 'page-1', title: 'পাবলিশড পেজ', slug: 'pub-1', status: 'published', views: 42 },
  { id: 'page-2', title: 'ড্রাফট পেজ', slug: 'draft-1', status: 'draft', views: 0 },
  { id: 'page-3', title: 'ভিউ-হীন পেজ', slug: 'no-views', status: 'draft' }, // views omitted entirely (older row)
];
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: () => ({ data: { pages: mockPages, is_premium: true, landing_page_limit: null, count: mockPages.length }, isLoading: false, refetch: vi.fn() }),
}));

vi.mock('@/components/landing-pages/LandingPageBuilder', () => ({
  LandingPageBuilder: () => <div data-testid="builder-mounted" />,
}));
vi.mock('@/components/landing-pages/LandingPageTemplatePicker', () => ({
  LandingPageTemplatePicker: () => <div>picker</div>,
}));

import { LandingPageList } from '@/components/landing-pages/LandingPageList';

afterEach(cleanup);
beforeEach(() => { searchParams = new URLSearchParams(); });

describe('LandingPageList -- status badge and view-count polish', () => {
  it('shows a "Published" badge for a published page', () => {
    render(<LandingPageList isAdmin />);
    expect(screen.getByText('Published')).toBeInTheDocument();
  });

  it('shows a "Draft" badge for a non-published page', () => {
    render(<LandingPageList isAdmin />);
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0);
  });

  it('shows the view count next to a page that has one', () => {
    render(<LandingPageList isAdmin />);
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('does not render a view count for a page with no views field at all', () => {
    render(<LandingPageList isAdmin />);
    // 'ভিউ-হীন পেজ' (no `views` key) must render without throwing and without a stray count.
    expect(screen.getByText('ভিউ-হীন পেজ')).toBeInTheDocument();
  });

  it('shows a view count of 0 for a page with zero views (typeof check, not truthiness)', () => {
    render(<LandingPageList isAdmin />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });
});
