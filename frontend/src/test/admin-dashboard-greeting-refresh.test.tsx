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

function chain(): any {
  const self: any = {};
  const methods = ['select', 'eq', 'neq', 'gte', 'lte', 'gt', 'order', 'limit', 'in', 'is'];
  for (const m of methods) self[m] = vi.fn(() => self);
  self.then = (resolve: any) => resolve({ data: [], error: null, count: 0 });
  return self;
}

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(() => chain()) },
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
});
