import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// The "Templates" sidebar item under Landing Pages used to open a dedicated page for the old v1
// template catalog (templates_list / create_from_template). That catalog's rows were deleted
// (delete_landing_page_templates_v1 migration), which turned this page into a dead, empty
// "এখনো কোনো টেমপ্লেট নেই" screen -- exactly the kind of leftover v1 UI the user flagged as still
// visible. It's been rewired to show the same Zabely-cloned Section-model catalog as "নতুন পেজ"
// (SectionTemplatePicker), so the sidebar link works again instead of landing on an empty page.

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
  it('shows the current (v2) template catalog instead of the retired v1 one', () => {
    renderWithProviders(<AdminLandingTemplates />);
    expect(screen.queryByText('এখনো কোনো টেমপ্লেট নেই।')).not.toBeInTheDocument();
    expect(screen.getByText('Clean Classic')).toBeInTheDocument();
    expect(screen.getByText('Blank', { selector: 'p' })).toBeInTheDocument();
  });

  it('creates a builder2 page from a picked template and navigates to its editor', async () => {
    invoke.mockResolvedValue({ data: { page: { id: 'tpl-page-1' } }, error: null });
    renderWithProviders(<AdminLandingTemplates />);
    fireEvent.click(screen.getByText('Clean Classic'));
    fireEvent.click(await screen.findByRole('button', { name: 'তৈরি করুন' }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/admin/landing-pages?edit=tpl-page-1'));
    const call = invoke.mock.calls[0][1];
    expect(call.body.action).toBe('create');
    expect(call.body.mode).toBe('builder2');
    expect(call.body.title).toBe('Clean Classic');
  });
});
