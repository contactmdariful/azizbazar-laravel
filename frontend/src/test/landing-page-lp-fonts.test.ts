import { describe, it, expect, beforeEach } from 'vitest';
import { LP_FONT_OPTIONS, ensureLpFontsLoaded } from '@/components/landing-pages/lpFonts';

// Phase 6 (ধাপ ৬ -- hosted Bangla fonts): a font option's googleUrl must actually get loaded into
// the document, exactly once per distinct URL, and only for stacks this module recognises.

beforeEach(() => {
  document.head.querySelectorAll('link[id^="lp-font-"]').forEach((el) => el.remove());
});

describe('lpFonts -- LP_FONT_OPTIONS', () => {
  it('includes the default (no-op) option with an empty stack and no googleUrl', () => {
    const def = LP_FONT_OPTIONS.find((f) => f.stack === '');
    expect(def).toBeTruthy();
    expect(def!.googleUrl).toBeUndefined();
  });

  it('gives every Bangla-labelled option a googleUrl to actually load it', () => {
    const banglaOptions = LP_FONT_OPTIONS.filter((f) => f.label.includes('বাংলা'));
    expect(banglaOptions.length).toBeGreaterThanOrEqual(3); // Hind Siliguri, Noto Sans Bengali, Tiro Bangla
    for (const f of banglaOptions) expect(f.googleUrl).toBeTruthy();
  });
});

describe('lpFonts -- ensureLpFontsLoaded', () => {
  it('injects a <link rel="stylesheet"> for a known hosted font stack', () => {
    const hind = LP_FONT_OPTIONS.find((f) => f.stack.includes('Hind Siliguri'))!;
    ensureLpFontsLoaded([hind.stack]);
    const link = document.head.querySelector('link[rel="stylesheet"][href="' + hind.googleUrl + '"]');
    expect(link).toBeTruthy();
  });

  it('does not inject anything for an unknown / plain CSS stack', () => {
    ensureLpFontsLoaded(['Georgia,serif', "'Courier New',monospace"]);
    expect(document.head.querySelectorAll('link[id^="lp-font-"]').length).toBe(0);
  });

  it('ignores null/undefined/empty entries without throwing', () => {
    expect(() => ensureLpFontsLoaded([null, undefined, ''])).not.toThrow();
    expect(document.head.querySelectorAll('link[id^="lp-font-"]').length).toBe(0);
  });

  it('never loads the same font twice, even across repeated or duplicate calls', () => {
    const hind = LP_FONT_OPTIONS.find((f) => f.stack.includes('Hind Siliguri'))!;
    ensureLpFontsLoaded([hind.stack, hind.stack]);
    ensureLpFontsLoaded([hind.stack]);
    const links = document.head.querySelectorAll('link[href="' + hind.googleUrl + '"]');
    expect(links.length).toBe(1);
  });

  it('loads multiple distinct referenced fonts in one call', () => {
    const hind = LP_FONT_OPTIONS.find((f) => f.stack.includes('Hind Siliguri'))!;
    const noto = LP_FONT_OPTIONS.find((f) => f.stack.includes('Noto Sans Bengali'))!;
    ensureLpFontsLoaded([hind.stack, noto.stack]);
    expect(document.head.querySelector('link[href="' + hind.googleUrl + '"]')).toBeTruthy();
    expect(document.head.querySelector('link[href="' + noto.googleUrl + '"]')).toBeTruthy();
  });
});
