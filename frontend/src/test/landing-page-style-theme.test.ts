import { describe, it, expect } from 'vitest';
import { styleToCss } from '@/components/landing-pages/LandingPageRenderer';
import { THEME_TOKEN_LABELS, THEME_COLOR_TOKEN_KEYS, LandingPageTheme } from '@/components/landing-pages/types';

// Elementor-style customization audit (see claude/reseller-pos-subscription-landingpage-plan.md,
// ধাপ ২১): the builder's per-block style was missing margin, font-family, border colour/width,
// box-shadow and opacity -- these were added additively to BlockStyle/styleToCss so every existing
// saved page (which only ever set the older fields) keeps rendering identically.

describe('landing page block style -> CSS (extended Elementor-style controls)', () => {
  it('emits nothing for an empty style (unchanged behaviour)', () => {
    expect(styleToCss({})).toBe('');
  });

  it('still emits the original fields exactly as before', () => {
    const css = styleToCss({ color: '#111', background: '#fff', fontSize: 20, fontWeight: 700, textAlign: 'center', paddingY: 8, paddingX: 12, maxWidth: 640, borderRadius: 6 });
    expect(css).toContain('color:#111');
    expect(css).toContain('background:#fff');
    expect(css).toContain('font-size:clamp(14px,1.25vw,20px)');
    expect(css).toContain('font-weight:700');
    expect(css).toContain('text-align:center');
    expect(css).toContain('padding-top:8px;padding-bottom:8px');
    expect(css).toContain('padding-left:12px;padding-right:12px');
    expect(css).toContain('max-width:640px');
    expect(css).toContain('margin-left:auto;margin-right:auto'); // auto-centering still applies when marginX is unset
    expect(css).toContain('border-radius:6px');
  });

  it('emits margin when set, and skips auto-centering when an explicit marginX is given', () => {
    const css = styleToCss({ maxWidth: 500, marginY: 10, marginX: 0 });
    expect(css).toContain('margin-top:10px;margin-bottom:10px');
    expect(css).toContain('margin-left:0px;margin-right:0px');
    expect(css).not.toContain('margin-left:auto');
  });

  it('emits font-family verbatim', () => {
    expect(styleToCss({ fontFamily: "'Hind Siliguri',sans-serif" })).toBe("font-family:'Hind Siliguri',sans-serif");
  });

  it('emits a solid border using borderWidth/borderColor, with a sensible default colour', () => {
    expect(styleToCss({ borderWidth: 2 })).toBe('border-width:2px;border-style:solid;border-color:#e5e7eb');
    expect(styleToCss({ borderWidth: 2, borderColor: '#f00' })).toBe('border-width:2px;border-style:solid;border-color:#f00');
  });

  it('maps each boxShadow preset to a concrete shadow, and "none" to nothing', () => {
    expect(styleToCss({ boxShadow: 'none' })).toBe('');
    expect(styleToCss({ boxShadow: 'sm' })).toContain('box-shadow:0 1px 2px');
    expect(styleToCss({ boxShadow: 'md' })).toContain('box-shadow:0 4px 10px');
    expect(styleToCss({ boxShadow: 'lg' })).toContain('box-shadow:0 12px 28px');
  });

  it('converts opacity 0-100 into a CSS 0-1 value, clamped', () => {
    expect(styleToCss({ opacity: 50 })).toBe('opacity:0.5');
    expect(styleToCss({ opacity: 150 })).toBe('opacity:1');
    expect(styleToCss({ opacity: -10 })).toBe('opacity:0');
  });
});

describe('landing page theme colour tokens', () => {
  // Phase 2 (ধাপ ২৩) extended this from 4 tokens to the spec's full theme shape
  // (bg/surface/text/muted/accent/accentText/deep/font/radius/dark) -- purely additive, so the
  // original 4 keys are still present (kept for backward compatibility with already-saved pages)
  // alongside the new ones.
  it('still defines the original four tokens, plus the Phase 2 additions', () => {
    const keys = Object.keys(THEME_TOKEN_LABELS).sort();
    expect(keys).toEqual(expect.arrayContaining(['background', 'muted', 'primary', 'text']));
    expect(keys).toEqual(expect.arrayContaining(['surface', 'accent', 'accentText', 'deep', 'font', 'radius', 'dark']));
  });

  it('THEME_COLOR_TOKEN_KEYS excludes the non-colour tokens (font/radius/dark)', () => {
    expect(THEME_COLOR_TOKEN_KEYS).not.toContain('font');
    expect(THEME_COLOR_TOKEN_KEYS).not.toContain('radius');
    expect(THEME_COLOR_TOKEN_KEYS).not.toContain('dark');
    expect(THEME_COLOR_TOKEN_KEYS).toEqual(expect.arrayContaining(['primary', 'background', 'text', 'muted', 'surface', 'accent', 'accentText', 'deep']));
  });

  it('a theme is just a plain optional map (page-level, not a block property)', () => {
    const theme: LandingPageTheme = { primary: '#16a34a' };
    expect(theme.primary).toBe('#16a34a');
    expect(theme.background).toBeUndefined();
  });
});

// Advanced-builder pass (ধাপ ২২): a block's colour field can now be a live-bound theme-token
// reference ("token:primary") instead of a literal hex. styleToCss resolves it against the page's
// theme at render time, both here and on the public page, so editing the theme repaints every
// block bound to it without touching the block itself.
describe('landing page block style -> CSS (live-bound theme tokens)', () => {
  const theme: LandingPageTheme = { primary: '#16a34a', background: '#ffffff', text: '#111827', muted: '#6b7280' };

  it('resolves a token reference against the given theme', () => {
    expect(styleToCss({ color: 'token:primary' }, theme)).toBe('color:#16a34a');
    expect(styleToCss({ background: 'token:muted' }, theme)).toBe('background:#6b7280');
    expect(styleToCss({ borderWidth: 1, borderColor: 'token:text' }, theme)).toBe('border-width:1px;border-style:solid;border-color:#111827');
  });

  it('emits nothing for a token reference when no theme (or an unset token) is given, rather than the literal string', () => {
    expect(styleToCss({ color: 'token:primary' })).toBe('');
    expect(styleToCss({ color: 'token:primary' }, {})).toBe('');
  });

  it('leaves a literal hex/rgba value untouched regardless of the theme', () => {
    expect(styleToCss({ color: '#ff0000' }, theme)).toBe('color:#ff0000');
  });
});
