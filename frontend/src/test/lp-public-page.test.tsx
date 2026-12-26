import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { contentFromTemplate } from '@/lib/lp/presets';

beforeAll(() => {
  (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  (globalThis as any).IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/metaPixel', () => ({ trackMetaEvent: vi.fn() }));

import PublicLandingPage from '@/components/lp/PublicLandingPage';

const products = [{ id: 'p1', name_en: 'Honey 1kg', price: 850, compare_price: 1000, quantity: 1, images: ['https://x.test/h.jpg'] }];
afterEach(cleanup);

describe('Public landing page (Zabely renderer)', () => {
  it('renders the template with the real price and the working order form', () => {
    const { container } = render(<PublicLandingPage content={contentFromTemplate('classic')} products={products} comboPrice={null} slug="honey" global={{ shipping_rates: { inside_dhaka: 60, outside_dhaka: 120 } }} />);
    expect(container.querySelector('.lp-root')).toBeTruthy();
    expect(container.querySelector('form#order')).toBeTruthy();
    expect(screen.getByRole('button', { name: /অর্ডার কনফার্ম করুন — ৳910/ })).toBeInTheDocument();
    expect(screen.getAllByText('Honey 1kg').length).toBeGreaterThan(0);
  });

  it('a "paste your own HTML" page shows the HTML frame with the order form under it', () => {
    const { container } = render(<PublicLandingPage content={contentFromTemplate('blank')} products={products} comboPrice={500} slug="honey" html="<h1>Hi</h1>" />);
    expect(container.querySelector('iframe')).toBeTruthy();
    expect(screen.getByRole('button', { name: /— ৳560/ })).toBeInTheDocument();
  });

  it('applies the page custom CSS', () => {
    const { container } = render(<PublicLandingPage content={contentFromTemplate('blank')} products={products} comboPrice={null} slug="honey" customCss=".lp h1{color:red}" />);
    expect(container.querySelector('style')?.textContent).toContain('.lp h1{color:red}');
  });
});
