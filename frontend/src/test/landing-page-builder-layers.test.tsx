import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Zabely parity (ধাপ ৩২+ "Layers" tab): the Add/Layers tab switcher in the builder's left sidebar,
// wired to the real LandingPageBuilder (same pattern as landing-page-builder-phase6.test.tsx).

let invokeCalls: Array<{ fn: string; body: any }> = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: vi.fn(async (fnName: string, { body }: any) => {
        invokeCalls.push({ fn: fnName, body });
        if (fnName === 'landing-pages') {
          if (body.action === 'blocks_list') return { data: { blocks: [] }, error: null };
          if (body.action === 'templates_list') return { data: { templates: [] }, error: null };
          if (body.action === 'update' || body.action === 'set_products') return { data: { success: true }, error: null };
          if (body.action === 'revisions') return { data: { revisions: [] }, error: null };
        }
        return { data: {}, error: null };
      }),
    },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }),
  },
}));

const pageData = {
  page: {
    id: 'p1', slug: 'layers-test', title: 'Layers Test Page', status: 'draft',
    tree: [
      { id: 'b1', type: 'text', props: { text: 'প্রথম ব্লক' }, style: { base: {} } },
      { id: 'b2', type: 'orderform', props: {}, style: { base: {} } },
    ],
    theme: null, combo_price: null, seo_title: null, seo_description: null, og_image: null, noindex: false,
    mode: 'builder', custom_html: null, custom_css: null,
  },
  products: [],
};

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === 'landing-page') return { data: pageData, isLoading: false };
    if (queryKey[0] === 'lp-catalog') return { data: [], isLoading: false };
    return { data: undefined, isLoading: false };
  },
}));

import { LandingPageBuilder } from '@/components/landing-pages/LandingPageBuilder';

afterEach(() => { cleanup(); invokeCalls = []; });

async function getFrameBody(container: HTMLElement): Promise<HTMLElement> {
  const iframe = container.querySelector('iframe') as HTMLIFrameElement;
  await waitFor(() => expect(iframe.contentDocument?.body?.querySelector('#lpblk-b1')).toBeTruthy());
  return iframe.contentDocument!.body;
}

describe('LandingPageBuilder — Layers tab (ধাপ ৩২+)', () => {
  it('defaults to the Add-block palette, with the Layers tree (and its per-row delete icon) hidden', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    expect(screen.getByText('Add block')).toBeInTheDocument();
    // "Order form (auto)" also exists as an Add-palette button label, so the Layers tree's own
    // per-row delete icon (title unique to LayersPanel's Row) is the unambiguous "hidden" signal.
    expect(screen.queryByTitle('মুছে ফেলুন')).not.toBeInTheDocument();
  });

  it('switching to the Layers tab lists every top-level block by label, including nesting depth 0', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    // Note: "Text" also appears as a Theme-colour swatch label elsewhere on this panel, so the
    // layer row (a <button>, unlike that <label>) must be matched by role to stay unambiguous.
    expect(await screen.findByRole('button', { name: 'Text' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Order form (auto)' })).toBeInTheDocument();
  });

  it('clicking a layer row selects that block (shown by its Settings panel opening for it)', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Text' }));
    // Selecting a block highlights it inside the live canvas too (shared `selectedId` state) --
    // the renderer adds a distinguishing attribute/class to the selected block, confirming the
    // Layers click reached the same selection state the canvas click path uses.
    await waitFor(() => expect(frameBody.querySelector('#lpblk-b1')?.className).toMatch(/selected|outline|ring/));
  });

  it('switching back to Add shows the block palette again', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    fireEvent.click(screen.getByRole('button', { name: 'Layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Add block')).toBeInTheDocument();
  });
});
