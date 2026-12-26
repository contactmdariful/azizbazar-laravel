import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// The "Templates" sidebar page shows Zabely's template gallery (live previews, Preview / Use).

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
// The new product selector on the "picking" confirm step (SectionTemplatePicker) fetches a plain
// product list via supabase.from('products')... — a chainable stub that always resolves to an
// empty list is enough here; these tests aren't about that selector's contents.
const productsChain: any = {
  select: () => productsChain,
  eq: () => productsChain,
  order: () => Promise.resolve({ data: [], error: null }),
};
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, from: () => productsChain } }));

const renderWithProviders = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
};

const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));

vi.mock('@/components/admin/AdminLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/admin/AdminPageHeader', () => ({ default: ({ title }: { title: string }) => <h1>{title}</h1> }));

import AdminLandingTemplates from '@/pages/admin/LandingTemplates';

afterEach(cleanup);
beforeEach(() => { invoke.mockReset(); navigate.mockReset(); });

describe('Admin "Templates" page (landing pages)', () => {
  it('shows every Zabely template with Preview and Use', () => {
    renderWithProviders(<AdminLandingTemplates />);
    for (const name of ['Clean Classic', 'Video First', 'Premium Offer', 'Blank']) expect(screen.getByText(name, { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText(/Zabely/)).not.toBeInTheDocument();
  });

  it('"Use" opens the new-page screen with that template chosen', () => {
    renderWithProviders(<AdminLandingTemplates />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Use' })[0]);
    expect(navigate).toHaveBeenCalledWith('/admin/landing-pages?new=1&tpl=classic');
  });
});
