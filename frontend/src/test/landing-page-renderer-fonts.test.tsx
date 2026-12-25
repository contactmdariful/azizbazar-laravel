import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LandingPageRenderer } from '@/components/landing-pages/LandingPageRenderer';
import { defaultBlock, type Block } from '@/components/landing-pages/types';
import { LP_FONT_OPTIONS } from '@/components/landing-pages/lpFonts';

// Phase 6 (ধাপ ৬ — hosted Bangla fonts): `theme.font` previously had no effect at all (no UI, no
// renderer application), and a block's own `fontFamily` override for 2 of 3 "Bangla" options was
// never actually loaded as a web font. Both are fixed: `.lp-root` now applies `theme.font` as the
// page-wide default, and every referenced hosted font (theme default + every block's override, at
// every breakpoint) gets its stylesheet injected via lpFonts.ts.

beforeEach(() => {
  document.head.querySelectorAll('link[id^="lp-font-"]').forEach((el) => el.remove());
});
afterEach(cleanup);

const hind = LP_FONT_OPTIONS.find((f) => f.stack.includes('Hind Siliguri'))!;
const noto = LP_FONT_OPTIONS.find((f) => f.stack.includes('Noto Sans Bengali'))!;

describe('LandingPageRenderer -- theme.font applied to .lp-root', () => {
  it('applies the page-wide theme font to .lp-root', () => {
    const block = defaultBlock('text');
    const { container } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" theme={{ font: hind.stack } as any} />,
    );
    const root = container.querySelector('.lp-root') as HTMLElement;
    expect(root.style.fontFamily).toBe(hind.stack);
  });

  it('leaves .lp-root with no inline fontFamily when the theme has none set', () => {
    const block = defaultBlock('text');
    const { container } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />,
    );
    const root = container.querySelector('.lp-root') as HTMLElement;
    expect(root.style.fontFamily).toBe('');
  });
});

describe('LandingPageRenderer -- hosted font loading', () => {
  it('loads the stylesheet for a theme-level default font', async () => {
    const block = defaultBlock('text');
    render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" theme={{ font: hind.stack } as any} />);
    await waitFor(() => expect(document.head.querySelector(`link[href="${hind.googleUrl}"]`)).toBeTruthy());
  });

  it('loads the stylesheet for a per-block fontFamily override, even with no theme font set', async () => {
    const block: Block = { ...defaultBlock('text'), style: { base: { fontFamily: noto.stack } } };
    render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    await waitFor(() => expect(document.head.querySelector(`link[href="${noto.googleUrl}"]`)).toBeTruthy());
  });

  it('finds a hosted font override nested inside a columns block (flattenTree coverage)', async () => {
    const nested: Block = { ...defaultBlock('text'), id: 'nested1', style: { base: { fontFamily: hind.stack } } };
    const cols = defaultBlock('columns');
    cols.props = { count: 2, columns: [{ blocks: [nested] }, { blocks: [] }] };
    render(<LandingPageRenderer tree={[cols]} products={[]} comboPrice={null} slug="preview" />);
    await waitFor(() => expect(document.head.querySelector(`link[href="${hind.googleUrl}"]`)).toBeTruthy());
  });

  it('does not inject any stylesheet when no block or theme references a hosted font', () => {
    const block = defaultBlock('text');
    render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    expect(document.head.querySelectorAll('link[id^="lp-font-"]').length).toBe(0);
  });
});
