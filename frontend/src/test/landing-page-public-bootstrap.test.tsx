import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

// Phase 4 (landing-page spec completion): LandingPagePublic.tsx consumes window.__LP_BOOTSTRAP__
// (embedded by LandingPageSeoController's server-rendered /lp/:slug response) to skip the client's
// first API round-trip, and implements a once-per-session view-count guard via sessionStorage so a
// React Query refocus-refetch of the same page during the same session doesn't double-count a view.

const mocks = vi.hoisted(() => ({ slug: 'honey-deal' as string | undefined, invoke: vi.fn() }));
vi.mock('react-router-dom', () => ({ useParams: () => ({ slug: mocks.slug }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/components/landing-pages/LandingPageRenderer', () => ({
  LandingPageRenderer: (props: any) => <div data-testid="renderer">{props.slug}:{props.products?.length ?? 0}</div>,
}));

import LandingPagePublic from '@/pages/LandingPagePublic';

function bootstrapPayload(slug: string) {
  return { slug, page: { id: '1', title: 'Honey Deal', slug, tree: [], combo_price: null }, products: [{ id: 'p1' }], global: {} };
}

function renderWithClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { ...render(<LandingPagePublic />, { wrapper }), client };
}

afterEach(() => { cleanup(); sessionStorage.clear(); delete (window as any).__LP_BOOTSTRAP__; });
beforeEach(() => { mocks.slug = 'honey-deal'; mocks.invoke.mockReset(); mocks.invoke.mockResolvedValue({ data: bootstrapPayload('honey-deal'), error: null }); sessionStorage.clear(); });

describe('LandingPagePublic — SSR bootstrap consumption (Phase 4)', () => {
  it('renders immediately from window.__LP_BOOTSTRAP__ without any API call when the slug matches', async () => {
    (window as any).__LP_BOOTSTRAP__ = bootstrapPayload('honey-deal');
    renderWithClient();
    expect(await screen.findByTestId('renderer')).toHaveTextContent('honey-deal:1');
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('deletes window.__LP_BOOTSTRAP__ after consuming it, so a later unrelated read sees nothing left over', () => {
    (window as any).__LP_BOOTSTRAP__ = bootstrapPayload('honey-deal');
    renderWithClient();
    expect((window as any).__LP_BOOTSTRAP__).toBeUndefined();
  });

  it('marks the session as having counted this view when bootstrap is consumed, independent of any client fetch', () => {
    (window as any).__LP_BOOTSTRAP__ = bootstrapPayload('honey-deal');
    renderWithClient();
    expect(sessionStorage.getItem('lp_viewed:honey-deal')).toBe('1');
  });

  it('ignores a stale bootstrap for a different slug and fetches fresh instead', async () => {
    (window as any).__LP_BOOTSTRAP__ = bootstrapPayload('some-other-page');
    renderWithClient();
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    expect(mocks.invoke.mock.calls[0][1].body).toMatchObject({ action: 'public_get', slug: 'honey-deal' });
    // The mismatched bootstrap is irrelevant data, not something to keep around for later.
    expect((window as any).__LP_BOOTSTRAP__).toBeUndefined();
  });

  it('fetches via the API with count_view:true on a plain first load with no bootstrap at all', async () => {
    renderWithClient();
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    expect(mocks.invoke.mock.calls[0][1].body).toMatchObject({ action: 'public_get', slug: 'honey-deal', count_view: true });
  });

  it('passes count_view:false on a refetch of a page already counted this session', async () => {
    const { client } = renderWithClient();
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    expect(mocks.invoke.mock.calls[0][1].body).toMatchObject({ count_view: true });
    expect(sessionStorage.getItem('lp_viewed:honey-deal')).toBe('1');

    await act(async () => { await client.invalidateQueries({ queryKey: ['landing-page-public', 'honey-deal'] }); });
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(2));
    expect(mocks.invoke.mock.calls[1][1].body).toMatchObject({ count_view: false });
  });
});
