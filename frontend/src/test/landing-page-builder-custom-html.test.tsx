import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Zabely parity (ধাপ ৩২+): the builder-side UI for page-scoped Custom CSS and the "Paste your own
// HTML instead" mode toggle, in LandingPageBuilder.tsx's left "Advanced" panel.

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
    id: 'p1', slug: 'custom-html-test', title: 'Custom HTML Test', status: 'draft',
    tree: [{ id: 'b1', type: 'text', props: { text: 'হ্যালো' }, style: { base: {} } }],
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

describe('LandingPageBuilder — Custom CSS + custom-HTML mode (ধাপ ৩২+)', () => {
  it('loads with the block canvas visible and no HTML-mode editor by default', async () => {
    render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    expect(await screen.findByText(/Custom CSS/i)).toBeInTheDocument();
    expect(screen.queryByText('Custom HTML page')).not.toBeInTheDocument();
  });

  it('typing into the Custom CSS textarea and saving includes custom_css in the update payload', async () => {
    render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const cssBox = (await screen.findByPlaceholderText('.lp h1 { letter-spacing: -1px }')) as HTMLTextAreaElement;
    fireEvent.change(cssBox, { target: { value: '.lp h1{color:tomato}' } });

    const saveBtn = screen.getByRole('button', { name: /Save/i });
    fireEvent.click(saveBtn);

    await waitFor(() => expect(invokeCalls.some((c) => c.body?.action === 'update' && c.body?.custom_css === '.lp h1{color:tomato}')).toBe(true));
  });

  it('switching on "নিজের HTML পেস্ট করুন" replaces the block canvas with the HTML editor and seeds starter HTML', async () => {
    render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const toggle = await screen.findByRole('checkbox', { name: /নিজের HTML পেস্ট করুন/i });
    fireEvent.click(toggle);

    expect(await screen.findByText('Custom HTML page')).toBeInTheDocument();
    // Seeded starter HTML includes the data-order CTA, matching Zabely's own seed behaviour.
    const htmlBoxes = screen.getAllByDisplayValue(/data-order/);
    expect(htmlBoxes.length).toBeGreaterThan(0);
  });

  it('saving in HTML mode sends mode: "html" and the edited custom_html', async () => {
    render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /নিজের HTML পেস্ট করুন/i }));

    const canvasHtmlBox = screen.getByText('Custom HTML page').parentElement!.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(canvasHtmlBox, { target: { value: '<h1>নতুন পেজ</h1>' } });

    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => expect(invokeCalls.some((c) => c.body?.action === 'update' && c.body?.mode === 'html' && c.body?.custom_html === '<h1>নতুন পেজ</h1>')).toBe(true));
  });
});
