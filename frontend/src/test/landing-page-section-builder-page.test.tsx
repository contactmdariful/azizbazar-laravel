import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Page-level SEO fields (seo_title/seo_description/og_image/noindex) and the version-History
// (revisions/revision_restore) panel for the Section-model (builder2) editor -- both reuse
// entirely generic, pre-existing backend actions (LandingPages.php's create()/update()/revisions()/
// revisionRestore() all already work regardless of `tree` shape/mode), so this file covers two new
// UI surfaces in SectionPageBuilderPage.tsx, each mirroring LandingPageBuilder.tsx's own equivalent
// panel for the v1 Block[] model.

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
          if (body.action === 'set_products') return { data: { success: true }, error: null };
          if (body.action === 'publish' || body.action === 'unpublish') {
            return { data: { page: { status: body.action === 'publish' ? 'published' : 'draft' } }, error: null };
          }
          if (body.action === 'revisions') {
            return {
              data: {
                revisions: [
                  { id: 'rev2', title: 'V2 SEO Test', status: 'draft', created_at: '2026-12-20T10:00:00Z' },
                  { id: 'rev1', title: 'V2 SEO Test (older)', status: 'draft', created_at: '2026-12-19T10:00:00Z' },
                ],
              }, error: null,
            };
          }
          if (body.action === 'revision_restore') {
            return {
              data: {
                page: {
                  title: 'Restored title', status: 'draft', seo_title: 'Restored SEO title', seo_description: null, og_image: null, noindex: false,
                  tree: {
                    v: 2,
                    theme: { bg: '#fff', surface: '#f5f5f5', text: '#111', muted: '#666', accent: '#e11', accentText: '#fff', deep: '#000', font: 'hind', radius: 8 },
                    sections: [{ id: 'rs1', columns: [{ id: 'rc1', span: 12, widgets: [{ id: 'rw1', type: 'heading', props: { text: 'পুনরুদ্ধার করা হেডিং' }, style: {} }], style: {} }], style: {}, maxW: 1200, gap: 16 }],
                  },
                },
              }, error: null,
            };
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
    seo_title: null, seo_description: null, og_image: null, noindex: false, combo_price: null,
  },
  products: [],
};

const catalogData = [
  { id: 'prod-1', name_en: 'Test Product One', price: 500 },
  { id: 'prod-2', name_en: 'Test Product Two', price: 750 },
];

// Mutable so one test (the "has a checkout widget" publish-audit case) can swap in a page whose
// tree already contains a `checkout` widget, without re-mocking the module.
let currentPageData = pageData;

// The Theme panel's page-background field (SectionThemePanel -> ImageField -> MediaLibraryModal)
// always mounts once onPageStyleChange is wired (Dialog just hides it visually), so it always calls
// useQueryClient() too, even though no test here opens the library or uploads anything.
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey[0] === 'landing-page-v2') return { data: currentPageData, isLoading: false, refetch: vi.fn() };
    if (queryKey[0] === 'lp-catalog') return { data: catalogData, isLoading: false, refetch: vi.fn() };
    return { data: undefined, isLoading: false, refetch: vi.fn() };
  },
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

import { SectionPageBuilderPage } from '@/components/landing-pages/SectionPageBuilderPage';

afterEach(() => { cleanup(); invokeCalls = []; currentPageData = pageData; });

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

describe('SectionPageBuilderPage -- History panel', () => {
  it('opens, loads revisions, and restores one onto the live editor without a confirm prompt denial blocking it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container } = render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    fireEvent.click(screen.getByText('History'));
    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'revisions')).toBe(true));
    expect(screen.getByText('সর্বশেষ')).toBeTruthy();
    expect(screen.getByText('2 আগের ভার্সন')).toBeTruthy();

    fireEvent.click(screen.getAllByText('Restore')[1]); // restore the older of the two
    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'revision_restore')).toBe(true));
    const restoreCall = invokeCalls.find((c) => c.fn === 'landing-pages' && c.body.action === 'revision_restore')!;
    expect(restoreCall.body.id).toBe('rev1');

    // Title and the canvas content both reflect the restored page.
    await waitFor(() => expect((screen.getByDisplayValue('Restored title'))).toBeTruthy());
    await waitFor(() => expect(container.textContent).toContain('পুনরুদ্ধার করা হেডিং'));
    // The History panel closes itself after a successful restore.
    expect(screen.queryByText('ভার্সন হিস্ট্রি')).toBeNull();

    (window.confirm as any).mockRestore();
  });

  it('does not restore when the confirm prompt is declined', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    fireEvent.click(screen.getByText('History'));
    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'revisions')).toBe(true));
    fireEvent.click(screen.getAllByText('Restore')[0]);
    expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'revision_restore')).toBe(false);
    (window.confirm as any).mockRestore();
  });
});

describe('SectionPageBuilderPage -- Products panel + publish audit', () => {
  it('is collapsed by default; adding a product from the catalog shows it in the list', () => {
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    expect(screen.queryByText('+ Add product…')).toBeNull();
    fireEvent.click(screen.getByText('Products'));
    expect(screen.getByText('+ Add product…')).toBeTruthy();
    fireEvent.change(screen.getByText('+ Add product…').closest('select')!, { target: { value: 'prod-1' } });
    expect(screen.getByText('Test Product One')).toBeTruthy();
    expect(screen.getByText('Products (1)')).toBeTruthy();
  });

  it('includes the attached products in the set_products call when saving', async () => {
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    fireEvent.click(screen.getByText('Products'));
    fireEvent.change(screen.getByText('+ Add product…').closest('select')!, { target: { value: 'prod-1' } });
    fireEvent.click(screen.getByText('Save draft'));
    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'set_products')).toBe(true));
    const call = invokeCalls.find((c) => c.fn === 'landing-pages' && c.body.action === 'set_products')!;
    expect(call.body.products).toEqual([{ product_id: 'prod-1', quantity: 1, display_price: null, sort_order: 0 }]);
  });

  it('blocks Publish with an alert when no product is attached and the page has no checkout widget', () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    fireEvent.click(screen.getByText('Publish'));
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('কোনো প্রোডাক্ট যুক্ত করা হয়নি'));
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('কোনো চেকআউট'));
    expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'publish')).toBe(false);
    alertSpy.mockRestore();
  });

  it('allows Publish once a product is attached and the page has a checkout widget (after a confirm for the empty-SEO warning)', async () => {
    currentPageData = {
      ...pageData,
      page: {
        ...pageData.page,
        tree: {
          ...pageData.page.tree,
          sections: [{ id: 's1', columns: [{ id: 'c1', span: 12, widgets: [{ id: 'w2', type: 'checkout', props: {}, style: {} }], style: {} }], style: {}, maxW: 1200, gap: 16 }],
        },
      },
    };
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<SectionPageBuilderPage pageId="p1" onBack={vi.fn()} />);
    fireEvent.click(screen.getByText('Products'));
    fireEvent.change(screen.getByText('+ Add product…').closest('select')!, { target: { value: 'prod-1' } });
    fireEvent.click(screen.getByText('Publish'));
    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'publish')).toBe(true));
    expect(invokeCalls.find((c) => c.body.action === 'publish')?.body.id).toBe('p1');
    (window.confirm as any).mockRestore();
  });
});
