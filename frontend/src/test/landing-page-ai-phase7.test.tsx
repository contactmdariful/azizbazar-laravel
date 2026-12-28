import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Phase 7 (ধাপ ৭ -- spec-driven completion pass): AI Builder gap-audit. The audit found the
// existing AI functionality (generate/rewrite, budget-gated) already covered the spec's core
// requirements; the two genuine, low-risk gaps closed here both reuse the *existing* `rewrite`
// action with no backend changes at all:
//   1. "AI দিয়ে লিখে দাও" next to the SEO fields in the builder -- seeds seo_title/seo_description
//      from the page's own hero text and asks for search-engine meta copy.
//   2. "AI দিয়ে নতুন ভ্যারিয়েন্ট বানাও" in the A/B test dialog -- duplicates page A, then asks for a
//      different headline/hook for page B's hero block only, then saves the test.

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
          if (body.action === 'update' || body.action === 'set_products') return { data: { success: true }, error: null };
          if (body.action === 'revisions') return { data: { revisions: [] }, error: null };
          if (body.action === 'get') {
            return {
              data: {
                page: { id: body.id, tree: [{ id: 'hero1', type: 'hero', props: { eyebrow: 'অফার', heading: 'মূল হেডলাইন', subheading: 'সাবহেডলাইন', ctaText: 'অর্ডার করুন' }, style: { base: {} } }] },
              }, error: null,
            };
          }
          if (body.action === 'duplicate') {
            return { data: { page: { id: 'page-b-new', title: body.title, tree: JSON.stringify([{ id: 'hero1', type: 'hero', props: {}, style: { base: {} } }]) } }, error: null };
          }
          if (body.action === 'ab_test_save') return { data: { success: true }, error: null };
        }
        return { data: {}, error: null };
      }),
    },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }) }),
  },
}));

const pageData = {
  page: { id: 'p1', slug: 'phase7-test', title: 'Phase 7 Test Page', status: 'draft', tree: [{ id: 'hero1', type: 'hero', props: { eyebrow: 'অফার', heading: 'মূল হেডলাইন', subheading: 'সাবহেডলাইন', ctaText: 'অর্ডার করুন' }, style: { base: {} } }], theme: null, combo_price: null, seo_title: null, seo_description: null, og_image: null, noindex: false },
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
import { AbTestDialog } from '@/pages/admin/LandingPerformance';

afterEach(() => { cleanup(); invokeCalls = []; });

async function getFrameBody(container: HTMLElement): Promise<HTMLElement> {
  const iframe = container.querySelector('iframe') as HTMLIFrameElement;
  await waitFor(() => expect(iframe.contentDocument?.body?.querySelector('#lpblk-hero1')).toBeTruthy());
  return iframe.contentDocument!.body;
}

describe('LandingPageBuilder -- AI-assisted SEO fields', () => {
  it('seeds seo_title/seo_description from the hero block and fills the inputs with the AI response', async () => {
    const { container } = render(<LandingPageBuilder pageId="p1" isAdmin onBack={vi.fn()} />);
    await getFrameBody(container);

    const aiButton = await screen.findByTitle('পেজের কনটেন্ট থেকে AI দিয়ে SEO টাইটেল ও বর্ণনা বানান');
    fireEvent.click(aiButton);

    await waitFor(() => expect(invokeCalls.some((c) => c.fn === 'landing-ai' && c.body.action === 'rewrite')).toBe(true));
    const call = invokeCalls.find((c) => c.fn === 'landing-ai' && c.body.action === 'rewrite')!;
    expect(call.body.fields.seo_title).toBe('মূল হেডলাইন');
    expect(call.body.fields.seo_description).toBe('সাবহেডলাইন');

    const seoTitleInput = await screen.findByPlaceholderText('SEO টাইটেল (খালি রাখলে পেজ টাইটেল ব্যবহার হবে)') as HTMLInputElement;
    await waitFor(() => expect(seoTitleInput.value).toBe('[AI] মূল হেডলাইন'));
  });
});

describe('AbTestDialog -- AI-suggested variant', () => {
  const row = { id: 'p1', title: 'Phase 7 Test Page', slug: 'phase7-test', live: true, views: 0, orders: 0, cancelled: 0, delivered: 0, revenue: 0, conversion: null, template: null, ab_test: null } as any;

  it('duplicates page A, rewrites only the hero fields, and saves the A/B test', async () => {
    const onSaved = vi.fn();
    render(<AbTestDialog row={row} otherPages={[]} onClose={vi.fn()} onSaved={onSaved} />);

    fireEvent.click(await screen.findByText('Create a new variant with AI (different headline)'));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());

    expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'get' && c.body.id === 'p1')).toBe(true);
    expect(invokeCalls.some((c) => c.fn === 'landing-pages' && c.body.action === 'duplicate' && c.body.id === 'p1')).toBe(true);

    const rewrite = invokeCalls.find((c) => c.fn === 'landing-ai' && c.body.action === 'rewrite')!;
    expect(Object.keys(rewrite.body.fields).sort()).toEqual(['ctaText', 'eyebrow', 'heading', 'subheading']);

    const update = invokeCalls.find((c) => c.fn === 'landing-pages' && c.body.action === 'update')!;
    expect(update.body.id).toBe('page-b-new');
    const heroInUpdate = update.body.tree.find((b: any) => b.id === 'hero1');
    expect(heroInUpdate.props.heading).toBe('[AI] মূল হেডলাইন');

    const abSave = invokeCalls.find((c) => c.fn === 'landing-pages' && c.body.action === 'ab_test_save')!;
    expect(abSave.body.page_a_id).toBe('p1');
    expect(abSave.body.page_b_id).toBe('page-b-new');
  });

  it('does not offer the AI-variant button once an A/B test already exists for the page', async () => {
    const rowWithTest = { ...row, ab_test: { id: 'ab1', split_percent: 50, status: 'running', page_b: { id: 'pb', title: 'B', slug: 'b' }, a: {}, b: {} } };
    render(<AbTestDialog row={rowWithTest} otherPages={[]} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.queryByText('Create a new variant with AI (different headline)')).not.toBeInTheDocument();
  });
});
