// Phase 6 (spec-driven completion, ধাপ ৬ — hosted Bangla fonts): the landing-page theme already
// had a `font` token (LandingPageTheme.font) and a per-block `BlockStyle.fontFamily` override, but
// neither had any UI to set them, and — more importantly — even a manually-saved font name (e.g.
// "'Noto Sans Bengali',sans-serif", typed directly into a page's stored JSON) was never actually
// loaded as a web font anywhere: only `index.html`'s static preload covers 'Hind Siliguri', so any
// other choice silently fell back to the visitor's system sans-serif. This module is the single
// place that knows which font options the landing-page builder offers and how to load them.
//
// A font option's `stack` is the EXACT string stored in `theme.font` / `BlockStyle.fontFamily` (not
// just a bare family name), so lookups are a plain exact-match — no CSS font-stack parsing needed.
export interface LpFontOption {
  stack: string;
  label: string;
  /** Google Fonts css2 stylesheet URL. Omitted for options that need no extra loading (the
   *  page's existing default, or a generic serif/monospace already available everywhere). */
  googleUrl?: string;
}

export const LP_FONT_OPTIONS: LpFontOption[] = [
  { stack: '', label: 'ডিফল্ট' },
  {
    stack: "'Hind Siliguri',sans-serif",
    label: 'Hind Siliguri (বাংলা)',
    googleUrl: 'https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&display=swap',
  },
  {
    stack: "'Noto Sans Bengali',sans-serif",
    label: 'Noto Sans Bengali (বাংলা)',
    googleUrl: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap',
  },
  {
    // Serif-style Bangla — a deliberately different feel from the two sans options above, for a
    // page that wants a more "editorial" or storytelling tone. Matches the same font already
    // offered as a storefront theme choice (see useThemeSettings.ts AVAILABLE_FONTS), so a page
    // author who recognises it from there sees the same name/rendering here.
    stack: "'Tiro Bangla',serif",
    label: 'Tiro Bangla (বাংলা, সেরিফ)',
    googleUrl: 'https://fonts.googleapis.com/css2?family=Tiro+Bangla:ital@0;1&display=swap',
  },
  { stack: 'Georgia,serif', label: 'Serif' },
  { stack: "'Courier New',monospace", label: 'Monospace' },
];

const URL_BY_STACK = new Map(LP_FONT_OPTIONS.filter((f) => f.googleUrl).map((f) => [f.stack, f.googleUrl as string]));

function linkIdFor(url: string): string {
  // Stable, DOM-id-safe tag per font URL so the same font is never requested twice, whether it's
  // referenced by the page's theme default, several blocks, or re-rendered across navigations.
  let h = 0;
  for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
  return `lp-font-${Math.abs(h)}`;
}

/** Make sure every hosted font actually referenced (page theme default + every block's
 *  fontFamily, across all breakpoints) has its stylesheet loaded in `document.head`. Safe to call
 *  repeatedly / with duplicates — already-loaded fonts are skipped. Unknown stacks (a literal CSS
 *  stack someone typed that isn't one of `LP_FONT_OPTIONS`, e.g. a generic 'Georgia,serif') are
 *  silently ignored: those need no extra loading or aren't ours to fetch. */
export function ensureLpFontsLoaded(stacks: Array<string | null | undefined>): void {
  if (typeof document === 'undefined') return;
  for (const raw of stacks) {
    if (!raw) continue;
    const url = URL_BY_STACK.get(raw);
    if (!url) continue;
    const id = linkIdFor(url);
    if (document.getElementById(id)) continue;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = url;
    document.head.appendChild(link);
  }
}
