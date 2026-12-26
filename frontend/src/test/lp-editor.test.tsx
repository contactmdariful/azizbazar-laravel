import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { contentFromTemplate } from '@/lib/lp/presets';

beforeAll(() => { (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }; });

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
const chain: any = { select: () => chain, eq: () => chain, in: () => chain, order: () => Promise.resolve({ data: [], error: null }) };
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, from: () => chain, storage: { from: () => ({}) } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import LandingPageEditor from '@/components/lp/LandingPageEditor';

const tree = contentFromTemplate('classic');
const calls = () => invoke.mock.calls.filter(([fn]) => fn === 'landing-pages').map(([, o]) => o.body);
function mockApi() {
  invoke.mockImplementation(async (fn: string, { body }: any) => {
    if (fn === 'landing-ai') return { data: { status: { enabled: false } }, error: null };
    if (body.action === 'get') return { data: { page: { id: 'p1', slug: 'rack', title: 'Rack page', status: 'draft', mode: 'builder2', tree, seo_title: null, seo_description: null, og_image: null, noindex: 0, combo_price: null }, products: [{ id: 'prod1', name_en: 'Rack', price: 900, quantity: 1, display_price: null }] }, error: null };
    if (body.action === 'publish') return { data: { page: { status: 'published' } }, error: null };
    return { data: { success: true }, error: null };
  });
}
const renderEditor = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LandingPageEditor pageId="p1" onBack={vi.fn()} /></QueryClientProvider>);

afterEach(() => { cleanup(); invoke.mockReset(); });

describe('Zabely-style landing editor', () => {
  it('opens with the Add / Layers / Page tabs and the widget palette', async () => {
    mockApi(); renderEditor();
    expect(await screen.findByRole('tab', { name: 'Add' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Layers' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Page' })).toBeInTheDocument();
    for (const w of ['Heading', 'Order form', 'Price tiles', 'Popup offer']) expect(screen.getAllByText(w).length).toBeGreaterThan(0);
  });

  it('adding a widget shows its Content / Style settings, and Undo removes it', async () => {
    mockApi(); renderEditor();
    await screen.findByRole('tab', { name: 'Add' });
    fireEvent.click(screen.getByRole('button', { name: /Countdown/ }));
    expect(await screen.findByRole('tab', { name: 'Content' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Style' })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Undo (Ctrl+Z)'));
    await waitFor(() => expect(screen.queryByRole('tab', { name: 'Content' })).not.toBeInTheDocument());
  });

  it('publish saves the page and its products, then publishes it by id', async () => {
    mockApi(); renderEditor();
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    fireEvent.click(await screen.findByRole('button', { name: /Publish (anyway|now)/ }));
    await waitFor(() => expect(calls().some((b) => b.action === 'publish')).toBe(true));
    const update = calls().find((b) => b.action === 'update');
    expect(update).toMatchObject({ id: 'p1', title: 'Rack page', mode: 'builder2' });
    expect(update.tree.v).toBe(2);
    expect(calls().find((b) => b.action === 'set_products')).toMatchObject({ id: 'p1', products: [{ product_id: 'prod1', quantity: 1 }] });
    expect(calls().find((b) => b.action === 'publish')).toMatchObject({ id: 'p1' });
    expect(await screen.findByRole('button', { name: /Unpublish/ })).toBeInTheDocument();
  });
});
