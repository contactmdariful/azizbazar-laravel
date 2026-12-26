import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Render from '@/components/lp/Render';
import { MOCK_PRODUCT } from '@/components/lp/TemplatePreview';
import { contentFromTemplate } from '@/lib/lp/presets';
import { pageFromCopy } from '@/lib/lp/aiBuild';
import { applyAiOps, outlineOf } from '@/lib/lp/aiOps';

beforeAll(() => { (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }; });

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
const chain: any = { select: () => chain, eq: () => chain, in: () => chain, order: () => Promise.resolve({ data: [], error: null }) };
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke }, from: () => chain, storage: { from: () => ({}) } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import LandingPageEditor from '@/components/lp/LandingPageEditor';
import { TemplatePicker } from '@/components/lp/TemplatePicker';

afterEach(() => { cleanup(); invoke.mockReset(); });

const wrap = (client: QueryClient, ui: any) => <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
const tree = contentFromTemplate('classic');
const page = (title: string) => ({ data: { page: { id: 'p1', slug: 'rack', title, status: 'draft', mode: 'builder2', tree, noindex: 0, combo_price: null }, products: [] }, error: null });

describe('landing page fixes', () => {
  it('fills {name} in the comparison table header on the live page', () => {
    const { container } = render(wrap(new QueryClient(), <Render content={contentFromTemplate('premium')} product={MOCK_PRODUCT} />));
    const head = container.querySelector('.lp-mx-h')!;
    expect(head.textContent).toContain(MOCK_PRODUCT.name_en);
    expect(head.textContent).not.toContain('{name}');
  });

  it('reopening the editor loads the saved page again, not the cached old one', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 86_400_000 } } });
    let title = 'First name';
    invoke.mockImplementation(async (fn: string) => (fn === 'landing-ai' ? { data: { status: { enabled: false } }, error: null } : page(title)));
    const first = render(wrap(client, <LandingPageEditor pageId="p1" onBack={vi.fn()} />));
    await screen.findByText('First name');
    first.unmount();
    await new Promise((r) => setTimeout(r, 10));
    title = 'Saved name';
    render(wrap(client, <LandingPageEditor pageId="p1" onBack={vi.fn()} />));
    expect(await screen.findByText('Saved name')).toBeInTheDocument();
  });

  it('sends the chosen URL when creating a page', async () => {
    const onPick = vi.fn();
    render(wrap(new QueryClient(), <TemplatePicker onPick={onPick} />));
    fireEvent.change(screen.getByLabelText('URL'), { target: { value: 'Eid Offer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create page' }));
    await waitFor(() => expect(onPick).toHaveBeenCalled());
    expect(onPick.mock.calls[0][3]).toEqual({ slug: 'eid-offer' });
  });

  it('lays AI copy out as a normal editable page with an order form', () => {
    const built = pageFromCopy(
      { headline: 'হেডলাইন', subheadline: 'সাব', badge: '', benefits: [{ icon: 'Truck', title: 'ডেলিভারি', text: 'x' }], features: [], cta: 'অর্ডার', offer_line: '', urgency_line: '', trust: [] },
      { steps: [], faq: [{ q: 'q', a: 'a' }], closing_title: '', closing_text: '', seo_title: '', seo_description: '' },
    );
    const types = built.sections.flatMap((s) => s.columns.flatMap((c) => c.widgets.map((w) => w.type)));
    expect(built.v).toBe(2);
    expect(types).toContain('checkout');
    expect(types).toContain('faq');
  });

  it('applies assistant edits and skips ids that are not on the page', () => {
    const id = outlineOf(tree)[0].columns[0].widgets[0].id;
    const r = applyAiOps(tree, [{ op: 'style', id, device: 'desktop', patch: { color: '#ff0000' } }, { op: 'remove', id: 'nope' }]);
    expect(r).toMatchObject({ applied: 1, skipped: 1 });
    expect(outlineOf(r.content)[0].columns[0].widgets[0].style).toMatchObject({ color: '#ff0000' });
  });
});
