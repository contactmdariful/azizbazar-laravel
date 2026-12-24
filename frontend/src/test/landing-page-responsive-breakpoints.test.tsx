import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LandingPageRenderer } from '@/components/landing-pages/LandingPageRenderer';
import { defaultBlock } from '@/components/landing-pages/types';

afterEach(cleanup);

// Advanced-builder pass (ধাপ ২২): BlockStyle gained a genuine third breakpoint ("tablet", 640-859px)
// alongside the original base/desktop (>=860px) pair -- purely additive, so a block that only ever
// sets base+desktop (every page saved before this pass) must keep emitting exactly the same CSS.
describe('landing page block style -- 3-level responsive breakpoints', () => {
  it('still emits only base + desktop(>=860px) when no tablet override is set (pre-existing pages unaffected)', () => {
    const block = { ...defaultBlock('text'), style: { base: { color: '#111' }, desktop: { color: '#222' } } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const css = container.querySelector('style')!.textContent || '';
    expect(css).toContain('color:#111');
    expect(css).toContain('@media(min-width:860px)');
    expect(css).toContain('color:#222');
    expect(css).not.toContain('@media(min-width:640px)');
  });

  it('emits a scoped tablet-only media query (640-859px) in addition to base and desktop', () => {
    const block = { ...defaultBlock('text'), style: { base: { color: '#111' }, tablet: { color: '#333' }, desktop: { color: '#222' } } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const css = container.querySelector('style')!.textContent || '';
    expect(css).toContain('@media(min-width:640px) and (max-width:859px)');
    expect(css).toContain('color:#333');
    expect(css).toContain('@media(min-width:860px)');
    expect(css).toContain('color:#222');
  });

  it('supports a tablet-only override with no desktop override at all', () => {
    const block = { ...defaultBlock('text'), style: { base: { color: '#111' }, tablet: { color: '#333' } } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const css = container.querySelector('style')!.textContent || '';
    expect(css).toContain('@media(min-width:640px) and (max-width:859px)');
    expect(css).not.toContain('@media(min-width:860px)');
  });

  it('resolves a token-bound colour using the theme passed to the public renderer', () => {
    const block = { ...defaultBlock('text'), style: { base: { color: 'token:primary' } } };
    const { container } = render(
      <LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" theme={{ primary: '#16a34a' }} />
    );
    const css = container.querySelector('style')!.textContent || '';
    expect(css).toContain('color:#16a34a');
  });
});
