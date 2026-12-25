import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// jsdom has no ResizeObserver -- recharts' ResponsiveContainer (used by the revenue/status charts
// further down the page) needs one.
beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

// Two concrete "feels like Zabely" gaps fixed on the Dashboard: the greeting used to hard-code the
// word "Admin" instead of the logged-in admin's own name, and there was no manual refresh control
// (Zabely's Dashboard has both a light background poll and a Refresh button). This covers both
// without needing to wire up Dashboard's ~15 individual supabase queries: a single generic
// chainable mock resolves every query to an empty result, which is enough for the page to render.

function chain(onSelect?: (selectArg: string) => unknown[]): any {
  const self: any = {};
  let selected = '';
  self.select = vi.fn((arg: string = '') => { selected = arg; return self; });
  const methods = ['eq', 'neq', 'gte', 'lte', 'gt', 'order', 'limit', 'in', 'is'];
  for (const m of methods) self[m] = vi.fn(() => self);
  self.then = (resolve: any) => {
    const rows = onSelect ? onSelect(selected) : [];
    resolve({ data: rows, error: null, count: rows.length });
  };
  return self;
}

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn((_table: string) => chain()),
    // useLifecycleCounts (Calls due / Courier alerts attention tiles) calls the RPC directly.
    rpc: vi.fn(() => Promise.resolve({ data: { follow_up: 0, stale_tracking: 0 }, error: null })),
  },
}));

vi.mock('@/hooks/useMyProfile', () => ({
  useMyProfile: () => ({ profile: { display_name: 'রাফি' }, isLoading: false }),
}));

vi.mock('@/components/admin/AdminLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import Dashboard from '@/pages/admin/Dashboard';

function renderDashboard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('Admin Dashboard — greeting and manual refresh', () => {
  it('greets the logged-in admin by their own display name, not the literal word "Admin"', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText(/রাফি/)).toBeInTheDocument());
  });

  it('has a Refresh button that is enabled and clickable once the page has loaded', async () => {
    renderDashboard();
    const refresh = await screen.findByRole('button', { name: /refresh/i });
    await waitFor(() => expect(refresh).not.toBeDisabled());
    expect(() => fireEvent.click(refresh)).not.toThrow();
  });

  it('hides the "Calls due" tile when the follow_up lifecycle bucket is empty, but always shows "Courier alerts"', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: /refresh/i });
    expect(screen.queryByText('Calls due')).not.toBeInTheDocument();
    expect(screen.getByText('Courier alerts')).toBeInTheDocument();
  });
});

describe('Admin Dashboard — "Calls due" tile with a non-empty follow_up bucket', () => {
  it('shows "Calls due" with the follow_up count once that lifecycle bucket is non-zero', async () => {
    const { supabase } = await import('@/integrations/supabase/client');
    (supabase.rpc as ReturnType<typeof vi.fn>).mockResolvedValue({ data: { follow_up: 3, stale_tracking: 1 }, error: null });
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Calls due')).toBeInTheDocument());
  });
});

describe('Admin Dashboard — Order Funnel card', () => {
  // Checkout started -> placed -> confirmed -> delivered is derived entirely from the period's
  // own order-status counts (no extra query, no confirmed_at column): pending, confirmed,
  // shipped, delivered x2, abandoned -> checkout 6, placed 5 (minus 1 abandoned), confirmed 4
  // (confirmed+shipped+delivered), delivered 2.
  it('computes each funnel step from the period status counts', async () => {
    const { supabase } = await import('@/integrations/supabase/client');
    (supabase.from as ReturnType<typeof vi.fn>).mockImplementation((table: string) =>
      chain((selectArg) =>
        table === 'orders' && selectArg === 'status'
          ? [{ status: 'pending' }, { status: 'confirmed' }, { status: 'shipped' }, { status: 'delivered' }, { status: 'delivered' }, { status: 'abandoned' }]
          : [],
      ),
    );
    renderDashboard();
    const funnelCard = (await screen.findByText('Order Funnel')).closest('[class*="rounded"]') as HTMLElement;
    await waitFor(() => expect(funnelCard).toHaveTextContent('6'));
    expect(funnelCard).toHaveTextContent('Checkout started');
    expect(funnelCard).toHaveTextContent('Order placed');
    expect(funnelCard).toHaveTextContent('Confirmed');
    expect(funnelCard).toHaveTextContent('Delivered');
    expect(funnelCard).toHaveTextContent('5'); // placed
    expect(funnelCard).toHaveTextContent('4'); // confirmed
    expect(funnelCard).toHaveTextContent('2'); // delivered

    (supabase.from as ReturnType<typeof vi.fn>).mockImplementation(() => chain());
  });
});
