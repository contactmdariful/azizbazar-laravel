import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Phase 6 (ধাপ ৬ -- spec-driven completion pass): "My blocks" reusable-section library frontend
// (the backend blocks_list/block_save/block_delete already existed with no UI), the in-builder
// "start over with a template" preset helper, and the theme-wide "Theme font" picker. These tests
// exercise all three end-to-end through the real LandingPageBuilder component, the same way
// landing-page-builder-canvas.test.tsx already covers the Phase 5 canvas rewrite.

let invokeCalls: Array<{ fn: string; body: any }> = [];
const myBlocksStore: Array<{ id: string; name: string; blocks: any[] }> = [
  { id: 'mb-1', name: 'হেডার সেকশন', blocks: [{ id: 'saved1', type: 'text', props: { text: 'সংরক্ষিত ব্লক' }, style: { base: {} } }] },
];
const templatesStore: Array<{ id: string; name: string; tree: any[] }> = [
  { id: 'tpl-1', name: 'বেসিক টেমপ্লেট', tree: [{ id: 'tplblk1', type: 'text', props: { text: 'টেমপ্লেট টেক্সট' }, style: { base: {} } }] },
];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: {
      invoke: vi.fn(async (fnName: string, { body }: any) => {
        invokeCalls.push({ fn: fnName, body });
        if (fnName === 'landing-pages') {
          if (body.action === 'blocks_list') return { data: { blocks: myBlocksStore }, error: null };
          if (body.action === 'templates_list') return { data: { templates: templatesStore }, error: null };
          if (body.action === 'block_save') return { data: { success: true, block: { id: 'mb-new', name: body.name, blocks: body.blocks } }, error: null };
          if (body.action === 'block_delete') return { data: { success: true }, error: null };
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
  page: { id: 'p1', slug: 'phase6-test', title: 'Phase 6 Test Page', status: 'draft', tree: [{ id: 'b1', type: 'text', props: { text: 'হ্যালো' }, style: { base: {} } }], theme: null, combo_price: null, seo_title: null, seo_description: null, og_image: null, noindex: false },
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

describe('LandingPageBuilder -- "My blocks" reusable-section library', () => {
  it('loads and lists saved blocks from blocks_list on mount', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    await waitFor(() => expect(invokeCalls.some((c) => c.body?.action === 'blocks_list')).toBe(true));
    expect(await screen.findByText('হেডার সেকশন')).toBeInTheDocument();
  });

  it('inserting a saved block appends it to the canvas with a fresh id (not colliding with the library copy)', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    const insertBtn = await screen.findByTitle('পেজে যোগ করুন');
    fireEvent.click(insertBtn);
    await waitFor(() => expect(within(frameBody).getByText('সংরক্ষিত ব্লক')).toBeInTheDocument());
    // the inserted copy must not reuse the library's own stored id ('saved1')
    expect(frameBody.querySelector('#lpblk-saved1')).toBeNull();
  });

  it('deleting a saved block asks for confirmation and calls block_delete', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    const deleteBtn = await screen.findByTitle('লাইব্রেরি থেকে মুছুন');
    fireEvent.click(deleteBtn);
    expect(confirmSpy).toHaveBeenCalled();
    await waitFor(() => expect(invokeCalls.some((c) => c.body?.action === 'block_delete' && c.body?.id === 'mb-1')).toBe(true));
    confirmSpy.mockRestore();
  });

  it('declining the delete confirmation does not call block_delete', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    const deleteBtn = await screen.findByTitle('লাইব্রেরি থেকে মুছুন');
    fireEvent.click(deleteBtn);
    expect(invokeCalls.some((c) => c.body?.action === 'block_delete')).toBe(false);
    confirmSpy.mockRestore();
  });

  it('selecting a block shows "Save as My block" and saving it calls block_save with that block', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    fireEvent.click(frameBody.querySelector('#lpblk-b1')!);
    const saveBtn = await screen.findByRole('button', { name: /My block হিসেবে সংরক্ষণ করুন/ });
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('আমার সেভড ব্লক');
    fireEvent.click(saveBtn);
    await waitFor(() => expect(invokeCalls.some((c) => c.body?.action === 'block_save' && c.body?.name === 'আমার সেভড ব্লক')).toBe(true));
    const saveCall = invokeCalls.find((c) => c.body?.action === 'block_save')!;
    expect(saveCall.body.blocks).toHaveLength(1);
    expect(saveCall.body.blocks[0].id).toBe('b1');
    promptSpy.mockRestore();
  });

  it('does not call block_save when the save-name prompt is cancelled', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    fireEvent.click(frameBody.querySelector('#lpblk-b1')!);
    const saveBtn = await screen.findByRole('button', { name: /My block হিসেবে সংরক্ষণ করুন/ });
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue(null);
    fireEvent.click(saveBtn);
    expect(invokeCalls.some((c) => c.body?.action === 'block_save')).toBe(false);
    promptSpy.mockRestore();
  });
});

describe('LandingPageBuilder -- "start over with a template" preset helper', () => {
  it('loads templates via templates_list and shows the preset-picker toggle button', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    await waitFor(() => expect(invokeCalls.some((c) => c.body?.action === 'templates_list')).toBe(true));
    expect(await screen.findByRole('button', { name: 'টেমপ্লেট দিয়ে আবার শুরু করুন…' })).toBeInTheDocument();
  });

  it('picking a template replaces the whole tree after confirmation', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    fireEvent.click(await screen.findByRole('button', { name: 'টেমপ্লেট দিয়ে আবার শুরু করুন…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'বেসিক টেমপ্লেট' }));
    expect(confirmSpy).toHaveBeenCalled();
    await waitFor(() => expect(within(frameBody).getByText('টেমপ্লেট টেক্সট')).toBeInTheDocument());
    expect(within(frameBody).queryByText('হ্যালো')).not.toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  it('declining the confirmation leaves the existing tree untouched', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    const frameBody = await getFrameBody(container);
    fireEvent.click(await screen.findByRole('button', { name: 'টেমপ্লেট দিয়ে আবার শুরু করুন…' }));
    fireEvent.click(await screen.findByRole('button', { name: 'বেসিক টেমপ্লেট' }));
    expect(within(frameBody).getByText('হ্যালো')).toBeInTheDocument();
    confirmSpy.mockRestore();
  });
});

describe('LandingPageBuilder -- Theme font picker', () => {
  it('renders a Theme font select defaulting to the ডিফল্ট (default) option', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    expect(screen.getByText('Theme font')).toBeInTheDocument();
    expect(screen.getByDisplayValue('ডিফল্ট')).toBeInTheDocument();
  });

  it('picking a hosted Bangla font updates the select value (wired to theme.font)', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);
    const select = screen.getByDisplayValue('ডিফল্ট') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "'Hind Siliguri',sans-serif" } });
    expect(await screen.findByDisplayValue('Hind Siliguri (বাংলা)')).toBeInTheDocument();
  });
});
