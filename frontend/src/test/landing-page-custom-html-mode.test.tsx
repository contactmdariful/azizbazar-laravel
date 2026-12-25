import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

// Zabely parity (ধাপ ৩২+): "Paste your own HTML instead" full custom-HTML mode. Covers the two new
// public-render pieces: LandingPagePublic.tsx branching to <CustomHtmlPage> when `page.mode ===
// 'html'` (instead of the normal block-tree <LandingPageRenderer>), and CustomHtmlPage itself
// (sanitizing the pasted HTML, applying page-scoped Custom CSS, auto-injecting the real order form,
// and wiring data-order/#order clicks to scroll to it).

const mocks = vi.hoisted(() => ({ slug: 'html-mode-page' as string | undefined, invoke: vi.fn() }));
vi.mock('react-router-dom', () => ({ useParams: () => ({ slug: mocks.slug }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/components/landing-pages/LandingPageRenderer', () => ({
  LandingPageRenderer: (props: any) => <div data-testid="renderer">{props.slug}</div>,
  // Keep OrderFormBlock a trivial stand-in here too -- CustomHtmlPage re-exports/consumes the real
  // one from this same module in the actual app; this test only needs to see that *something*
  // order-form-shaped renders in the right place, not re-verify checkout logic (already covered
  // elsewhere, e.g. the ad-consent/meta-pixel/order-* test files).
  OrderFormBlock: ({ slug }: any) => <div data-testid="order-form">order-form:{slug}</div>,
}));

import LandingPagePublic from '@/pages/LandingPagePublic';
import { CustomHtmlPage } from '@/components/landing-pages/CustomHtmlPage';

function htmlBootstrap(overrides: Partial<{ custom_html: string; custom_css: string | null }> = {}) {
  return {
    slug: 'html-mode-page',
    page: {
      id: '1', title: 'HTML Mode Page', slug: 'html-mode-page', tree: [], combo_price: null, mode: 'html',
      custom_html: overrides.custom_html ?? '<h1>Headline</h1><a href="#order" data-order>Order now</a>',
      custom_css: overrides.custom_css ?? '.lp h1{color:red}',
    },
    products: [{ id: 'p1', name_en: 'Thing', price: 500, quantity: 1 }],
    global: {},
  };
}

function renderWithClient(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(ui, { wrapper });
}

afterEach(() => { cleanup(); delete (window as any).__LP_BOOTSTRAP__; });
beforeEach(() => { mocks.slug = 'html-mode-page'; mocks.invoke.mockReset(); });

describe('LandingPagePublic — custom-HTML mode routing', () => {
  it('renders CustomHtmlPage (not the block-tree LandingPageRenderer) when page.mode is "html"', async () => {
    mocks.invoke.mockResolvedValue({ data: htmlBootstrap(), error: null });
    renderWithClient(<LandingPagePublic />);
    await waitFor(() => expect(screen.getByText('Headline')).toBeInTheDocument());
    expect(screen.queryByTestId('renderer')).not.toBeInTheDocument();
    expect(screen.getByTestId('order-form')).toHaveTextContent('order-form:html-mode-page');
  });

  it('still uses the normal LandingPageRenderer for a builder-mode page', async () => {
    const data = htmlBootstrap();
    (data.page as any).mode = 'builder';
    mocks.invoke.mockResolvedValue({ data, error: null });
    renderWithClient(<LandingPagePublic />);
    expect(await screen.findByTestId('renderer')).toHaveTextContent('html-mode-page');
  });
});

describe('CustomHtmlPage — sanitization, scoped CSS, and order-form wiring', () => {
  it('strips a <script> tag and inline event handler from the pasted HTML before rendering it', () => {
    const html = '<h1>Hi</h1><script>window.pwned = true</script><button onclick="window.pwned2=true">Click</button>';
    renderWithClient(<CustomHtmlPage html={html} css={null} slug="s" products={[]} comboPrice={null} />);
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getByRole('button', { name: 'Click' })).not.toHaveAttribute('onclick');
  });

  it('renders the given Custom CSS as a page-scoped <style> tag', () => {
    renderWithClient(<CustomHtmlPage html="<h1>Hi</h1>" css=".lp h1{color:blue}" slug="s" products={[]} comboPrice={null} />);
    const style = document.querySelector('style');
    expect(style?.textContent).toContain('color:blue');
  });

  it('removes its <style> tag on unmount so its CSS never leaks onto whatever renders next', () => {
    const { unmount } = renderWithClient(<CustomHtmlPage html="<h1>Hi</h1>" css=".lp h1{color:blue}" slug="s" products={[]} comboPrice={null} />);
    expect(document.querySelector('style')).not.toBeNull();
    unmount();
    expect(document.querySelector('style')).toBeNull();
  });

  it('always renders the real order form below the pasted HTML', () => {
    renderWithClient(<CustomHtmlPage html="<h1>Hi</h1>" css={null} slug="my-slug" products={[]} comboPrice={null} />);
    expect(screen.getByTestId('order-form')).toHaveTextContent('order-form:my-slug');
  });

  it('scrolls to the #order anchor when a data-order element is clicked, instead of navigating', () => {
    const orderAnchor = document.createElement('div');
    orderAnchor.id = 'order';
    orderAnchor.scrollIntoView = vi.fn();
    document.body.appendChild(orderAnchor);

    renderWithClient(
      <CustomHtmlPage html='<a href="#order" data-order>Order now</a>' css={null} slug="s" products={[]} comboPrice={null} />,
    );
    screen.getByText('Order now').click();
    expect(orderAnchor.scrollIntoView).toHaveBeenCalled();
    document.body.removeChild(orderAnchor);
  });
});
