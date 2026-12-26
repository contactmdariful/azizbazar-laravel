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
  const methods = ['eq', 'neq', 'gte', 'lte', 'gt', 'lt', 'order', 'limit', 'in', 'is', 'not', 'filter', 'or', 'range', 'abortSignal'];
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

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'boss@example.com', user_metadata: {} }, userRoles: ['super_admin'], hasPermission: () => true }),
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

  it('shows the work tiles; "Calls due" only appears when a follow-up call is due', async () => {
    renderDashboard();
    await screen.findByRole('button', { name: /refresh/i });
    expect(screen.queryByText('Calls due')).not.toBeInTheDocument();
    for (const t of ['New orders', 'Incomplete', 'To ship', 'In transit', 'Delivered today', 'Courier alerts']) expect(screen.getByText(t)).toBeInTheDocument();
  });

  it('links the work tiles to the matching Orders queue', async () => {
    renderDashboard();
    await screen.findByText('To ship');
    expect(screen.getByText('To ship').closest('a')).toHaveAttribute('href', '/admin/orders?bucket=ready_to_ship');
    expect(screen.getByText('In transit').closest('a')).toHaveAttribute('href', '/admin/orders?bucket=in_transit');
  });
});
