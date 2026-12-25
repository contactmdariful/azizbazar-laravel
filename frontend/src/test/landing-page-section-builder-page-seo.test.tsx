import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Page-level SEO fields (seo_title/seo_description/og_image/noindex) for the Section-model
// (builder2) editor -- these backend columns/fields already existed generically (used by v1
// pages; see LandingPages.php's create()/update() -- they just pass through regardless of
// `mode`), so this is purely a new UI surface in SectionPageBuilderPage.tsx, mirroring
// LandingPageBuilder.tsx's own SEO panel and its AI-assisted "AI" fill button (same `rewrite`
// action on the `landing-ai` function, just seeded from the Section-model tree instead of the
// v1 flat Block[] tree).

let invokeCalls: Array<{ fn: string; body: any }> = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: vi.fn(async (fnName: string, { body }: any) => {
        invokeCalls.push({ fn: fnName, body });
        if (fnName === 'landing-ai' && body.action === 'rewrite') {
          const out: Record<string, string> = {};
          for (const k of Object.keys(body.fields || {})) out[k] = `[AI] ${body.fields[k]}`;
          return { data: { fields: out }, error: null };
        }
        if (fnName === 'landing-pages') {
          if (body.action === 'update') return { data: { success: true }, error: null };
          if (body.action === 'publish' || body.action === 'unpublish') {
            return { data: { page: { status: body.action === 'publish' ? 'published' : 'draft' } }, error: null };
          }
        }
        return { data: {}, error: null };
      }),
    },
  },
}));

const pageData = {
  page: {
    id: 'p1', slug: 'v2-seo-test', title: 'V2 SEO Test', status: 'draft',
    mode: 'builder2',
    tree: {
      v: 2,
      theme: { bg: '#fff', surface: '#f5f5f5', text: '#111', muted: '#666', accent: '#e11', accentText: '#fff', deep: '#000', font: 'hind', radius: 8 },
      sections: [{ id: 's1', columns: [{ id: 'c1', span: 12, widgets: [{ id: 'w1', type: 'heading', props: { text: 'মূল হেডিং' }, style: {} }], style: {} }], style: {}, maxW: 1200, gap: 16 }],
    },
    seo_title: null, seo_description: null, og_image: null, noindex: false,
  },
  products: [],
};

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === 'landing-page-v2') return { data: pageData, isLoading: false, refetch: vi.fn() };
    return { data: undefined, isLoading: false, refetch: vi.fn() };
  },
}));

import { SectionPageBuilderPage } from '@/components/landing-pages/SectionPageBuilderPage';

afterEach(() => { cleanup(); invokeCalls = []; });

describe('SectionPageBuilderPage -- SEO panel', () => {
  it('is collapsed by default and opens to show the SEO fields on click', () => {
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    expect(screen.queryByPlaceholderText(/SEO টাইটেল/)).toBeNull();
    fireEvent.click(screen.getByText('SEO'));
    expect(screen.getByPlaceholderText(/SEO টাইটেল/)).toBeTruthy();
    expect(screen.getByPlaceholderText(/SEO বর্ণনা/)).toBeTruthy();
    expect(screen.getByPlaceholderText(/OG image/)).toBeTruthy();
  });

  it('includes the edited SEO fields in the update call when saving', async () => {
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    fireEvent.click(screen.getByText('SEO'));
    fireEvent.change(screen.getByPlaceholderText(/SEO টাইটেল/), { target: { value: 'নতুন SEO টাইটেল' } });
    fireEvent.change(screen.getByPlaceholderText(/OG image/), { target: { value: 'https://example.com/og.png' } });
    fireEvent.click(screen.getByText(/সার্চ ইঞ্জিনে ইনডেক্স হবে না/));
    fireEvent.click(screen.getByText('Save draft'));
    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'update')).toBe(true));
    const updateCall = invokeCalls.find((c) => c.fn === 'landing-pages' && c.body.action === 'update')!;
    expect(updateCall.body.seo_title).toBe('নতুন SEO টাইটেল');
    expect(updateCall.body.og_image).toBe('https://example.com/og.png');
    expect(updateCall.body.noindex).toBe(true);
  });

  it('AI-fills seo_title/seo_description seeded from the page\'s first heading widget text', async () => {
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    fireEvent.click(screen.getByText('SEO'));
    fireEvent.click(screen.getByTitle(/AI দিয়ে SEO টাইটেল/));
    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-ai' && c.body.action === 'rewrite')).toBe(true));
    const rewriteCall = invokeCalls.find((c) => c.fn === 'landing-ai' && c.body.action === 'rewrite')!;
    expect(rewriteCall.body.fields.seo_title).toBe('মূল হেডিং');
    await waitFor(() => expect((screen.getByPlaceholderText(/SEO টাইটেল/) as HTMLInputElement).value).toBe('[AI] মূল হেডিং'));
  });
});
