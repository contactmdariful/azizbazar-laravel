import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Phase 5 (admin editor canvas rewrite, ধাপ ৫): LandingPageBuilder's canvas used to be its own
// flat block-list UI (click-to-select rows, a separate nested-column sub-UI, a second read-only
// "Live preview" panel below it rendering the same tree again). This pass replaced all of that with
// a single, directly-editable instance of the shared LandingPageRenderer (built in Phase 3) wired
// to real tree-mutation helpers from blockTree.ts -- these tests exercise that wiring end-to-end
// through the real component (not just the renderer's own hooks, already covered by
// landing-page-renderer-phase3.test.tsx), plus the new publish-audit and History/Restore UI.

let invokeCalls: Array<{ fn: string; body: any }> = [];
const revisionsStore: Array<{ id: string; title: string; status: string; created_at: string; content: any }> = [
  { id: 'rev-1', title: 'Canvas Test Page', status: 'draft', created_at: '2026-12-20T10:00:00Z', content: { tree: [{ id: 'old1', type: 'text', props: { text: 'পুরনো' }, style: { base: {} } }], theme: null, combo_price: null } },
];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: vi.fn(async (fnName: string, { body }: any) => {
        invokeCalls.push({ fn: fnName, body });
        if (fnName === 'landing-pages') {
          if (body.action === 'update' || body.action === 'set_products') return { data: { success: true }, error: null };
          if (body.action === 'revisions') return { data: { revisions: revisionsStore.map(({ content, ...r }) => r) }, error: null };
          if (body.action === 'revision_restore') {
            const rev = revisionsStore.find((r) => r.id === body.id)!;
            return { data: { success: true, page: { id: 'p1', tree: rev.content.tree, theme: rev.content.theme, combo_price: rev.content.combo_price } }, error: null };
          }
        }
        return { data: {}, error: null };
      }),
    },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }),
  },
}));

const pageData = {
  page: { id: 'p1', slug: 'canvas-test', title: 'Canvas Test Page', status: 'draft', tree: [{ id: 'b1', type: 'text', props: { text: 'হ্যালো' }, style: { base: {} } }], theme: null, combo_price: null, seo_title: null, seo_description: null, og_image: null, noindex: false },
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

describe('LandingPageBuilder canvas — directly-editable unified renderer', () => {
  it('renders the page tree inside the device-preview iframe, with no separate block-list or second preview panel', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    expect(within(frameBody).getByText('হ্যালো')).toBeInTheDocument();
    // The old implementation rendered the tree a second time in a separate "Live preview" panel.
    expect(screen.queryByText('Live preview')).not.toBeInTheDocument();
  });

  it('clicking a block in the canvas selects it and shows its settings panel', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    expect(screen.getByText('একটি ব্লক সিলেক্ট করুন এডিট করতে।')).toBeInTheDocument();
    fireEvent.click(frameBody.querySelector('#lpblk-b1')!);
    expect(screen.queryByText('একটি ব্লক সিলেক্ট করুন এডিট করতে।')).not.toBeInTheDocument();
    // Settings panel now shows a Content textarea pre-filled with the selected block's own text —
    // proof the click wired through editHooks.onSelect -> selectedId -> findBlock -> ContentFields.
    expect(screen.getByPlaceholderText('Text (one paragraph per line)')).toHaveValue('হ্যালো');
  });

  it('blocks Publish via the pre-publish audit when there is no product attached and no order-form block', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('কোনো প্রোডাক্ট যুক্ত করা হয়নি'));
    expect(alertSpy).toHaveBeenCalledWith(expect.stringContaining('কোনো অর্ডার ফর্ম ব্লক নেই'));
    // The blocking audit must prevent the publish call from ever reaching the backend.
    expect(invokeCalls.some((c) => c.body?.action === 'publish')).toBe(false);
    alertSpy.mockRestore();
  });

  it('History panel lists past revisions and Restore applies the old tree to the canvas', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    fireEvent.click(screen.getByRole('button', { name: /History/ }));
    await screen.findByText('ভার্সন হিস্ট্রি');
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(await screen.findByRole('button', { name: /Restore/ }));
    await waitFor(() => expect(invokeCalls.some((c) => c.body?.action === 'revision_restore' && c.body?.id === 'rev-1')).toBe(true));
    const frameBody2 = await waitFor(() => {
      const iframe = container.querySelector('iframe') as HTMLIFrameElement;
      const body = iframe.contentDocument!.body;
      expect(within(body).getByText('পুরনো')).toBeInTheDocument();
      return body;
    });
    expect(within(frameBody2).queryByText('হ্যালো')).not.toBeInTheDocument();
    confirmSpy.mockRestore();
  });
});
