// Public renderer for the Section/Column(12-grid)/Widget model (sectionModel.ts, sectionOps.ts),
// ported from Zabely's `frontend/src/components/landing/v2/Render.tsx` (read-only reference repo).
//
// SCOPE SO FAR (built up slice by slice, each independently tested): structural rendering
// (section -> 12-col grid of columns -> widgets), per-device (desktop/tablet/mobile) style
// overrides via @container queries, entrance animations and hover/loop effects, and all 31 of
// Zabely's WidgetType cases: heading, text, image (+zoom/lightbox), video (simplified -- see the
// `video` case below), button, spacer, divider, checkout (render-prop slot -- same pattern Zabely
// uses: the host page supplies its own real order-form component), badge, icon-box, icon-list,
// gallery, review, faq, compare, countdown, html (DOMPurify-sanitized), price (adapted to Aziz
// Bazar's own combo-cart products, not Zabely's single-product shape), slider, reviews
// (carousel/grid layout), marquee, counter, steps, tabs, popup, stockbar (bar + gauge variants),
// matrix (comparison table), table (two-column rows), vreviews (video-review carousel/grid),
// pricetiles (card/panel/offer/strip/banner variants) and cards (row/stack/overlay/info layouts).
//
// Two deliberate behavioral differences from Zabely's own renderer:
// 1. The "ফ্রি ডেলিভারি" pill on price widgets is opt-in per widget (`showFree === true`) rather
//    than Zabely's default-on gated by a per-product `free_shipping` flag + store setting that
//    Aziz Bazar's product model does not have -- avoids an unsubstantiated delivery claim.
// 2. The `video` widget skips Zabely's YouTube-oEmbed auto-shape-detection and
//    autoplay-on-scroll-into-view (both call out to extra browser APIs) in favor of an explicit
//    `shape` prop and a plain embed -- simpler, still fully functional.
//
// NOT YET DONE: an editor UI (selection, drag/drop, inline editing, Settings/Theme panels)
// equivalent to Zabely's edit-mode hooks in Render.tsx plus its separate Inspector.tsx (currently
// being built, in SectionPageBuilder.tsx), and wiring the finished editor + this renderer into the
// live public page and admin builder routes (its own, later, separately-tested slice). Zabely's own
// renderer is ~1300 lines (frontend/src/components/landing/v2/Render.tsx in the reference repo).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import DOMPurify from 'dompurify';
import { ArrowDown, ArrowRight, ArrowUp, ChevronsDown, Copy, GripVertical, Trash2, Truck } from 'lucide-react';
import type { Section, SectionColumn, SectionWidget, SectionTheme, SectionStyle, SectionPageContent } from './sectionModel';
import { SECTION_FONT_STACKS, sectionFontFaces, sectionUsedFonts } from './sectionFonts';
import { endOfDayBd, fromBdWall } from './sectionBdDate';
import { Lightbox, money, type LpProduct } from './LandingPageRenderer';

/** The editor canvas's hooks into the renderer -- selecting a node, editing a widget's plain-text
 *  prop inline, moving/duplicating/deleting a node, and handling an Add-palette or reorder drop.
 *  Ported from Zabely's own `EditHooks` interface (Render.tsx) with the same shape, so a future
 *  SectionPageBuilder.tsx can wire these the same way LandingPageEditor.tsx wires Zabely's. */
export interface SectionEditHooks {
  selected?: string | null;
  onSelect: (id: string) => void;
  onText: (widgetId: string, path: string, value: string) => void;
  onAction: (id: string, action: 'up' | 'down' | 'dup' | 'del') => void;
  onDrop: (colId: string, index: number, data: { kind: 'new'; type: string } | { kind: 'move'; id: string }) => void;
}

export interface SectionRenderCtx { theme: SectionTheme; checkout?: (w: SectionWidget) => ReactNode; products?: LpProduct[]; comboPrice?: number | null; openLightbox?: (images: string[], index: number) => void; edit?: SectionEditHooks }

export function tokenColor(v: string | undefined, t: SectionTheme): string | undefined {
  if (!v) return undefined;
  const m: Record<string, string> = { bg: t.bg, surface: t.surface, text: t.text, muted: t.muted, accent: t.accent, accentText: t.accentText, deep: t.deep, white: '#ffffff', black: '#000000' };
  return m[v] ?? v;
}

const SHADOWS = ['none', '0 2px 8px rgba(0,0,0,.08)', '0 8px 24px rgba(0,0,0,.14)', '0 18px 48px rgba(0,0,0,.22)'];

/** Converts one node's Style into inline CSS. */
export function sectionStyleCss(s: SectionStyle, t: SectionTheme): CSSProperties & Record<string, any> {
  const css: Record<string, any> = {};
  const px = (n?: number) => (n === undefined || n === null ? undefined : `${n}px`);
  if (s.color) { css.color = tokenColor(s.color, t); css['--lp-text'] = css.color; }
  if (s.size) { css['--fs'] = `${s.size}px`; css['--fst'] = `${Math.round(s.size * 1.25)}px`; }
  if (s.accent) css['--lp-accent'] = tokenColor(s.accent, t);
  if (s.accentText) css['--lp-accentText'] = tokenColor(s.accentText, t);
  if (s.surface) css['--lp-surface'] = tokenColor(s.surface, t);
  if (s.cols) css['--cols'] = s.cols;
  if (s.ratio) css['--ratio'] = s.ratio;
  if (s.layout) css['--fd'] = s.layout === 'row' ? 'row' : 'column';
  if (s.opacity !== undefined) css.opacity = s.opacity / 100;
  if (s.animDur) css['--ad'] = `${s.animDur}s`;
  if (s.animDelay) css['--adl'] = `${s.animDelay}s`;
  const grad = s.gradA && s.gradB ? (s.gradType === 'radial' ? `radial-gradient(circle,${tokenColor(s.gradA, t)},${s.gradC ? tokenColor(s.gradC, t) + ',' : ''}${tokenColor(s.gradB, t)})` : `linear-gradient(${s.gradAngle ?? 135}deg,${tokenColor(s.gradA, t)},${s.gradC ? tokenColor(s.gradC, t) + ',' : ''}${tokenColor(s.gradB, t)})`) : '';
  if (grad && s.textGrad) { css.backgroundImage = grad; css.WebkitBackgroundClip = 'text'; css.backgroundClip = 'text'; css.WebkitTextFillColor = 'transparent'; }
  if (s.align) { css['--jc'] = s.align === 'left' ? 'flex-start' : s.align === 'right' ? 'flex-end' : 'center'; css['--ai'] = css['--jc']; }
  if (s.weight) css.fontWeight = s.weight;
  if (s.align) css.textAlign = s.align;
  if (s.italic) css.fontStyle = 'italic';
  if (s.lineHeight) css.lineHeight = s.lineHeight;
  if (s.letterSpacing !== undefined) css.letterSpacing = `${s.letterSpacing}px`;
  if (s.font && s.font !== 'inherit') css.fontFamily = SECTION_FONT_STACKS[s.font];
  if (s.bg) css.backgroundColor = tokenColor(s.bg, t);
  if (s.bgImage) {
    const o = (s.overlay ?? 0) / 100;
    const layer = grad && !s.textGrad ? `linear-gradient(${s.gradAngle ?? 135}deg,color-mix(in srgb,${tokenColor(s.gradA, t)} ${Math.round((o || 0.55) * 100)}%,transparent),color-mix(in srgb,${tokenColor(s.gradB, t)} ${Math.round((o || 0.55) * 100)}%,transparent))` : o > 0 ? `linear-gradient(rgba(0,0,0,${o}),rgba(0,0,0,${o}))` : '';
    css.backgroundImage = `${layer ? layer + ',' : ''}url("${s.bgImage}")`;
    css.backgroundSize = 'cover'; css.backgroundPosition = 'center';
    if (s.parallax) css.backgroundAttachment = 'fixed';
  } else if (grad && !s.textGrad) css.backgroundImage = grad;
  if (s.padT !== undefined) css.paddingTop = px(s.padT);
  if (s.padR !== undefined) css.paddingRight = px(s.padR);
  if (s.padB !== undefined) css.paddingBottom = px(s.padB);
  if (s.padL !== undefined) css.paddingLeft = px(s.padL);
  if (s.gap !== undefined) css.gap = px(s.gap);
  if (s.marT !== undefined) css.marginTop = px(s.marT);
  if (s.marB !== undefined) css.marginBottom = px(s.marB);
  if (s.radius !== undefined) { css.borderRadius = px(s.radius); css.overflow = s.radius > 0 ? 'hidden' : undefined; }
  if (s.borderW) css.border = `${s.borderW}px solid ${tokenColor(s.borderColor || 'muted', t)}`;
  if (s.shadow) css.boxShadow = SHADOWS[s.shadow];
  if (s.maxW) { css.maxWidth = px(s.maxW); css.width = '100%'; css.marginLeft = s.align === 'left' ? 0 : 'auto'; css.marginRight = s.align === 'right' ? 0 : 'auto'; }
  if (s.minH) css.minHeight = px(s.minH);
  return css;
}

/** CSS text for one node's declarations; every property is !important so a device rule beats the inline base style. */
const decl = (css: Record<string, any>) => Object.entries(css).filter(([, v]) => v !== undefined && v !== null && v !== '')
  .map(([k, v]) => `${k.startsWith('--') ? k : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}:${typeof v === 'number' && !k.startsWith('--') && !['fontWeight', 'lineHeight', 'opacity', 'zIndex'].includes(k) ? v + 'px' : v}!important`).join(';');
const BP = { desktop: '(min-width:1024px)', tablet: '(min-width:720px) and (max-width:1023px)', mobile: '(max-width:719px)' };

/** Builds the per-device (@container) override rules for every node in the page. */
export function sectionDeviceRules(content: SectionPageContent, theme: SectionTheme): string {
  const out: string[] = [];
  const one = (id: string, st: SectionStyle, isCol: boolean) => {
    for (const dev of ['desktop', 'tablet', 'mobile'] as const) {
      const o: any = dev === 'desktop' ? (st.hide ? { hide: true } : null) : dev === 'tablet' ? st.t : st.m;
      if (!o) continue;
      const { hide, span, ...rest } = o as SectionStyle;
      const css: Record<string, any> = dev === 'desktop' ? {} : sectionStyleCss(rest, theme);
      if (hide) css.display = 'none';
      if (span && isCol) css.gridColumn = `span ${span}`;
      const d = decl(css);
      if (d) out.push(`@container ${BP[dev]}{.lp2-root [data-id="${id}"]{${d}}}`);
    }
  };
  for (const s of content.sections) {
    one(s.id, s.style, false);
    for (const c of s.columns) { one(c.id, c.style, true); for (const w of c.widgets) one(w.id, w.style, false); }
  }
  return out.join('\n');
}

const fx = (s: SectionStyle) => [s.loop ? `lp2-l-${s.loop}` : '', s.hover ? `lp2-h-${s.hover}` : ''].filter(Boolean).join(' ');

/** Structural + animation CSS shared by every page. Widget-specific decorative CSS (price cards,
 *  offer banners, comparison tables, ...) is added alongside each of those widget types in a later
 *  slice, once that widget is actually implemented -- there is no point shipping CSS for markup
 *  this file doesn't render yet.
 *
 *  Section deco backgrounds (`.lp2-d-*`, read from `style.deco`) are ported in spirit from Zabely's
 *  own `.lp-d-*` classes (Render.tsx) -- same subtle dotted-noise-plus-gradient idea, but built from
 *  this page's own CSS custom properties (--lp-accent/--lp-surface/--lp-bg/--lp-deep/--lp-text)
 *  instead of Zabely's hardcoded brand hex, so every Aziz Bazar page gets its own theme's colors
 *  rather than Zabely's. */
const CSS = `
@keyframes lp2-fade{from{opacity:0}to{opacity:1}}
@keyframes lp2-up{from{opacity:0;transform:translateY(34px)}to{opacity:1;transform:none}}
@keyframes lp2-down{from{opacity:0;transform:translateY(-34px)}to{opacity:1;transform:none}}
@keyframes lp2-left{from{opacity:0;transform:translateX(-44px)}to{opacity:1;transform:none}}
@keyframes lp2-right{from{opacity:0;transform:translateX(44px)}to{opacity:1;transform:none}}
@keyframes lp2-zoom{from{opacity:0;transform:scale(.8)}to{opacity:1;transform:none}}
@keyframes lp2-flip{from{opacity:0;transform:perspective(600px) rotateX(-40deg)}to{opacity:1;transform:none}}
@keyframes lp2-bounce{0%{opacity:0;transform:translateY(40px)}55%{opacity:1;transform:translateY(-12px)}75%{transform:translateY(5px)}100%{transform:none}}
@keyframes lp2-blur{from{opacity:0;filter:blur(14px)}to{opacity:1;filter:none}}
@keyframes lp2-rise{from{opacity:0;transform:translateY(60px) scale(.92)}to{opacity:1;transform:none}}
@keyframes lp2-rotate{from{opacity:0;transform:rotate(-8deg) scale(.9)}to{opacity:1;transform:none}}
@keyframes lp2-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
@keyframes lp2-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
@keyframes lp2-shake{0%,86%,100%{transform:none}88%{transform:translateX(-5px)}91%{transform:translateX(5px)}94%{transform:translateX(-4px)}97%{transform:translateX(4px)}}
@keyframes lp2-glow{0%,100%{filter:drop-shadow(0 0 0 transparent)}50%{filter:drop-shadow(0 0 14px var(--lp-accent))}}
@keyframes lp2-swing{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
@keyframes lp2-spin{to{transform:rotate(360deg)}}
@keyframes lp2-heartbeat{0%,40%,100%{transform:scale(1)}10%,30%{transform:scale(1.08)}20%{transform:scale(.97)}}
@keyframes lp2-wobble{0%,70%,100%{transform:none}75%{transform:rotate(-4deg)}80%{transform:rotate(4deg)}85%{transform:rotate(-3deg)}90%{transform:rotate(2deg)}}
.lp2-l-heartbeat{animation:lp2-heartbeat 1.6s ease-in-out infinite}.lp2-l-wobble{animation:lp2-wobble 3s ease-in-out infinite}
.lp2-h-shine{position:relative;overflow:hidden}.lp2-h-shine:after{content:'';position:absolute;top:0;bottom:0;left:-70%;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.5),transparent);transform:skewX(-20deg);transition:left .7s;pointer-events:none}.lp2-h-shine:hover:after{left:130%}
@media (hover:none){.lp2-root [style*="background-attachment: fixed"]{background-attachment:scroll!important}}
[data-anim]:not(.lp2-in){opacity:0}
[data-anim].lp2-in{animation-duration:var(--ad,.7s);animation-delay:var(--adl,0s);animation-fill-mode:both;animation-timing-function:ease-out}
[data-anim=fade].lp2-in{animation-name:lp2-fade}[data-anim=up].lp2-in{animation-name:lp2-up}[data-anim=down].lp2-in{animation-name:lp2-down}[data-anim=left].lp2-in{animation-name:lp2-left}
[data-anim=right].lp2-in{animation-name:lp2-right}[data-anim=zoom].lp2-in{animation-name:lp2-zoom}[data-anim=flip].lp2-in{animation-name:lp2-flip}[data-anim=bounce].lp2-in{animation-name:lp2-bounce}
[data-anim=blur].lp2-in{animation-name:lp2-blur}[data-anim=rise].lp2-in{animation-name:lp2-rise}[data-anim=rotate].lp2-in{animation-name:lp2-rotate}
.lp2-l-pulse{animation:lp2-pulse 1.8s ease-in-out infinite}.lp2-l-float{animation:lp2-float 3.2s ease-in-out infinite}.lp2-l-shake{animation:lp2-shake 3s ease-in-out infinite}
.lp2-l-glow{animation:lp2-glow 2s ease-in-out infinite}.lp2-l-swing{animation:lp2-swing 2.4s ease-in-out infinite;transform-origin:top center}.lp2-l-spin{animation:lp2-spin 6s linear infinite}
.lp2-h-lift,.lp2-h-scale,.lp2-h-glow,.lp2-h-tilt{transition:transform .25s,box-shadow .25s,filter .25s}
.lp2-h-lift:hover{transform:translateY(-8px);box-shadow:0 18px 40px rgba(0,0,0,.2)}.lp2-h-scale:hover{transform:scale(1.05)}
.lp2-h-glow:hover{box-shadow:0 0 0 3px var(--lp-accent),0 10px 30px color-mix(in srgb,var(--lp-accent) 45%,transparent)}.lp2-h-tilt:hover{transform:rotate(-2deg) scale(1.03)}
@media (prefers-reduced-motion:reduce){[data-anim]{opacity:1!important;animation:none!important}.lp2-l-pulse,.lp2-l-float,.lp2-l-shake,.lp2-l-glow,.lp2-l-swing,.lp2-l-spin,.lp2-l-heartbeat,.lp2-l-wobble{animation:none}}
[data-stg]:not(.lp2-in)>:last-child>*{opacity:0}
[data-stg].lp2-in>:last-child>*{animation:lp2-up .55s ease-out both}
[data-stg].lp2-in>:last-child>:nth-child(2){animation-delay:.12s}[data-stg].lp2-in>:last-child>:nth-child(3){animation-delay:.24s}[data-stg].lp2-in>:last-child>:nth-child(4){animation-delay:.36s}[data-stg].lp2-in>:last-child>:nth-child(5){animation-delay:.48s}[data-stg].lp2-in>:last-child>:nth-child(6){animation-delay:.60s}[data-stg].lp2-in>:last-child>:nth-child(7){animation-delay:.72s}[data-stg].lp2-in>:last-child>:nth-child(8){animation-delay:.84s}[data-stg].lp2-in>:last-child>:nth-child(9){animation-delay:.96s}[data-stg].lp2-in>:last-child>:nth-child(10){animation-delay:1.08s}[data-stg].lp2-in>:last-child>:nth-child(11){animation-delay:1.20s}[data-stg].lp2-in>:last-child>:nth-child(12){animation-delay:1.32s}
@media (prefers-reduced-motion:reduce){[data-stg]>:last-child>*{opacity:1!important;animation:none!important}}
.lp2-d-hero,.lp2-d-dots,.lp2-d-load,.lp2-d-offer{position:relative;background-repeat:repeat;background-image:radial-gradient(circle,color-mix(in srgb,var(--lp-text) 14%,transparent) 1.1px,transparent 1.2px);background-size:26px 26px}
.lp2-d-hero{background-image:radial-gradient(circle at 88% 12%,color-mix(in srgb,var(--lp-accent) 10%,transparent),transparent 36%),radial-gradient(circle at 8% 95%,color-mix(in srgb,var(--lp-deep) 20%,transparent),transparent 42%),radial-gradient(circle,color-mix(in srgb,var(--lp-text) 11%,transparent) 1.1px,transparent 1.2px),linear-gradient(120deg,var(--lp-surface) 0%,var(--lp-bg) 100%);overflow:hidden}
.lp2-d-dots{background-image:radial-gradient(circle,color-mix(in srgb,var(--lp-text) 11%,transparent) 1.1px,transparent 1.2px),linear-gradient(180deg,var(--lp-surface),var(--lp-bg))}
.lp2-d-load{background-image:repeating-linear-gradient(90deg,color-mix(in srgb,var(--lp-text) 18%,transparent) 0 2px,transparent 2px 24px),radial-gradient(circle at 20% 50%,color-mix(in srgb,#fff 60%,transparent),transparent 55%),linear-gradient(120deg,var(--lp-surface) 0%,var(--lp-bg) 100%);border-top:1px solid color-mix(in srgb,var(--lp-text) 14%,transparent);border-bottom:1px solid color-mix(in srgb,var(--lp-text) 14%,transparent)}
.lp2-d-offer{background-image:radial-gradient(circle at 85% 0%,color-mix(in srgb,var(--lp-accent) 9%,transparent),transparent 42%),radial-gradient(circle,color-mix(in srgb,var(--lp-text) 11%,transparent) 1.1px,transparent 1.2px),linear-gradient(var(--lp-surface),var(--lp-surface))}
.lp2-root{container-type:inline-size;position:relative;margin:0 auto;-webkit-text-size-adjust:100%}
.lp2-root *{box-sizing:border-box}
.lp2-root img{max-width:100%;display:block}
.lp2-row{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));margin:0 auto;width:100%}
.lp2-col{min-width:0;display:flex;flex-direction:column}
@container (max-width:719px){
 .lp2-row{display:flex;flex-direction:column}
 .lp2-col{grid-column:1/-1!important;width:100%}
 .lp2-rev{flex-direction:column-reverse}
}
.lp2-placeholder{padding:20px;border:2px dashed color-mix(in srgb,var(--lp-accent) 40%,transparent);border-radius:12px;text-align:center;color:var(--lp-muted);font-size:14px}
.lp2-cdb{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 16px;font-size:15px;color:var(--lp-deep)}
.lp2-cdb-t{display:inline-flex;align-items:center;gap:6px}
.lp2-cdb-n{background:#fff;color:var(--lp-deep);border-radius:6px;padding:2px 9px;min-width:30px;text-align:center;font:800 17px 'Baloo Da 2','Hind Siliguri',sans-serif;box-shadow:0 1px 2px rgba(14,34,56,.12)}
.lp2-cdb-c{color:color-mix(in srgb,var(--lp-accent) 80%,#000);font-weight:700}
.lp2-cdb-s{color:color-mix(in srgb,var(--lp-accent) 80%,#000);font-weight:600}
.lp2-cdi{font-size:17px;color:var(--lp-muted)}.lp2-cdi b{color:var(--lp-accent);font-family:'Baloo Da 2','Hind Siliguri',sans-serif}
.lp2-faq summary{list-style:none;cursor:pointer}.lp2-faq summary::-webkit-details-marker{display:none}
.lp2-zoomable{cursor:zoom-in}
.lp2-snap{padding:8px 4px 34px;margin:-8px -4px -26px;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;scroll-behavior:smooth}.lp2-snap::-webkit-scrollbar{display:none}
.lp2-snap>*{scroll-snap-align:start;flex:0 0 calc((100% - var(--gap,12px)*(var(--cols,3) - 1))/var(--cols,3))}
.lp2-rc{display:flex;gap:14px;align-items:center;background:var(--lp-surface);border-radius:22px;padding:14px;box-shadow:0 8px 24px rgba(120,60,0,.09);height:100%}
.lp2-rc img{width:76px;height:76px;border-radius:99px;object-fit:cover;flex:none}
.lp2-mx{width:100%;border:1px solid #e9e3da;border-radius:20px;overflow:hidden;background:var(--lp-surface);font-size:var(--fs,16px)}
.lp2-mx-r{display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;border-top:1px solid #eee8df}
.lp2-mx-r:first-child{border-top:0}
.lp2-mx-c{padding:14px 12px;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.35;color:var(--lp-muted);min-width:0}
.lp2-mx-c:first-child{justify-content:flex-start;text-align:left;color:var(--lp-text);font-weight:600;padding-left:20px}
.lp2-mx-c.hl{background:color-mix(in srgb,var(--lp-accent) 9%,transparent);color:var(--lp-deep);font-weight:700}
.lp2-mx-h .lp2-mx-c{font-weight:700;color:var(--lp-deep);font-size:.95em;padding-top:16px;padding-bottom:16px}
.lp2-mx-h .lp2-mx-c.hl{background:var(--lp-accent);color:var(--lp-accentText)}
.lp2-mx-y,.lp2-mx-n{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;font-weight:800;font-size:15px}
.lp2-mx-y{background:#16a34a;color:#fff}.lp2-mx-n{background:#fee2e2;color:#dc2626}
.lp2-gg-t{height:12px;border-radius:999px;background:#CFE0EE;overflow:hidden}
.lp2-gg-f{height:100%;width:100%;border-radius:999px;background:linear-gradient(90deg,#F08A4B,var(--lp-accent));transform-origin:left center}
.lp2-gg-l{display:flex;justify-content:space-between;gap:12px;margin-top:10px;font-size:14px;color:var(--lp-muted)}.lp2-gg-l b{color:color-mix(in srgb,var(--lp-accent) 80%,#000)}
@keyframes lp2-marq{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.lp2-pill{display:inline-flex;justify-content:center;align-items:center;gap:13px;min-height:58px;padding:0 30px;border-radius:999px;color:var(--lp-accentText);background:var(--lp-accent);font:700 19px inherit;font-family:inherit;border:0;cursor:pointer;box-shadow:0 12px 26px color-mix(in srgb,var(--lp-accent) 28%,transparent);text-decoration:none}
@keyframes lp2-ctapulse{0%,100%{box-shadow:0 12px 26px color-mix(in srgb,var(--lp-accent) 28%,transparent)}50%{box-shadow:0 12px 30px color-mix(in srgb,var(--lp-accent) 48%,transparent)}}
@keyframes lp2-sheen{0%{left:-60%}100%{left:120%}}
.lp2-cta{position:relative;overflow:hidden;animation:lp2-ctapulse 2.6s ease-in-out infinite}
.lp2-cta:after{content:'';position:absolute;top:0;bottom:0;left:-60%;width:38%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-20deg);animation:lp2-sheen 2.8s ease-in-out infinite;pointer-events:none}
.lp2-fd{display:inline-flex;align-items:center;gap:7px;background:var(--lp-deep,#0f2a4a);color:#fff;border-radius:999px;padding:9px 16px;font-size:16px;font-weight:700;line-height:1;white-space:nowrap}
.lp2-pc{background:#fff;border:1px solid #E6E0D5;border-radius:20px;padding:26px 28px;display:flex;flex-direction:column;gap:20px;box-shadow:0 16px 40px rgba(14,34,56,.1);width:100%;max-width:560px;font-family:'Hind Siliguri',system-ui,sans-serif}
.lp2-pc-top{display:flex;align-items:flex-end;justify-content:space-between;gap:16px}
.lp2-pc-l{display:block;font-size:14px;color:var(--lp-muted);font-weight:500;margin-bottom:8px}
.lp2-pc-p{display:flex;align-items:baseline;gap:14px}.lp2-pc-p b{font:800 clamp(42px,4.5cqw,58px)/1 'Baloo Da 2','Hind Siliguri',sans-serif;color:var(--lp-accent)}.lp2-pc-p s{font-size:22px;color:var(--lp-muted)}
.lp2-pc-pills{display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.lp2-pc-off{background:color-mix(in srgb,var(--lp-accent) 14%,#fff);color:color-mix(in srgb,var(--lp-accent) 80%,#000);border-radius:999px;padding:6px 15px;font-size:15px;font-weight:700}
.lp2-pc-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;border:0;cursor:pointer;background:var(--lp-accent);color:var(--lp-accentText);border-radius:14px;padding:17px 24px;font:700 24px 'Baloo Da 2','Hind Siliguri',sans-serif;box-shadow:0 10px 22px color-mix(in srgb,var(--lp-accent) 28%,transparent)}
.lp2-pc-note{text-align:center;font-size:15px;color:var(--lp-muted);font-weight:500}
.lp2-pp{display:grid;grid-template-columns:.8fr 1.2fr;align-items:center;min-height:112px;background:rgba(255,255,255,.94);border:1px solid #eee8df;border-radius:22px;padding:17px 22px;box-shadow:0 12px 36px rgba(0,0,0,.08);position:relative;overflow:hidden;text-align:left;width:100%}
.lp2-pp-r{padding-right:18px;border-right:1px solid #e9e3da}.lp2-pp-o{padding-left:22px;position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px}
.lp2-pp-l{display:block;color:#7b8491;font-size:15px;font-weight:500;margin-bottom:2px}
.lp2-pp-rv{display:block;color:#7d8794;font-size:27px;font-weight:600;text-decoration:line-through}
.lp2-pp-ov{display:block;color:var(--lp-accent);font-size:clamp(34px,4cqw,46px);line-height:1.05;font-weight:700;white-space:nowrap}
.lp2-ob{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:30px;padding:38px 48px;border-radius:28px;color:#fff;background:linear-gradient(112deg,var(--ob1,var(--lp-deep)) 0%,color-mix(in srgb,var(--ob1,var(--lp-deep)) 90%,#fff) 72%,color-mix(in srgb,var(--ob1,var(--lp-deep)) 80%,#fff) 100%)}
.lp2-ob>*{position:relative;z-index:1}
.lp2-ob h2{margin:0 0 7px;font-size:clamp(27px,3cqw,37px);line-height:1.2;font-weight:700}
.lp2-ob-s{margin:0;color:rgba(255,255,255,.72);font-size:17px}
.lp2-ob-p{display:flex;align-items:center;gap:25px}
.lp2-ob-r{color:rgba(255,255,255,.68);font-size:16px;white-space:nowrap}.lp2-ob-r s{display:block;font:21px Arial,sans-serif}
.lp2-ob-b{color:color-mix(in srgb,var(--lp-accent) 70%,#fff);font:800 clamp(38px,4.4cqw,55px) Arial,sans-serif;white-space:nowrap}
.lp2-ob-cd{margin-top:12px;font-size:15px;opacity:.9}
.lp2-ob.lt{background:#fff;color:var(--lp-text);box-shadow:0 12px 36px rgba(0,0,0,.08)}.lp2-ob.lt .lp2-ob-s,.lp2-ob.lt .lp2-ob-r{color:var(--lp-muted)}.lp2-ob.lt .lp2-ob-b{color:var(--lp-accent)}
.lp2-offer{position:relative;overflow:hidden;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);align-items:center;gap:28px;color:#fff;border-radius:30px;padding:26px 30px;background:linear-gradient(120deg,var(--ob1,#0b2a57),var(--ob2,#143a70))}
.lp2-offer:after{content:'';position:absolute;right:0;bottom:0;width:130px;height:30px;background:var(--lp-accent);border-top-left-radius:130px 30px}
.lp2-offer-t{padding-right:28px;border-right:1px solid rgba(255,255,255,.28)}
.lp2-offer-h{font-family:'Baloo Da 2','Hind Siliguri',sans-serif;font-size:44px;font-weight:800;line-height:1.1;margin:0}.lp2-offer-h b{color:#ff8a1f}
.lp2-offer-s{margin:6px 0 0;font-size:18px;line-height:1.5;opacity:.95}
.lp2-cards{display:grid;gap:var(--cg,18px);grid-template-columns:repeat(var(--cols,3),minmax(0,1fr));position:relative}
.lp2-card{display:flex;flex-direction:row;align-items:center;gap:14px;background:var(--lp-surface);color:var(--lp-text);border-radius:22px;padding:12px;box-shadow:0 8px 24px rgba(120,60,0,.09);min-width:0}
.lp2-ci{flex:none;width:var(--iw,40%);height:auto;aspect-ratio:var(--ratio,auto);object-fit:cover;border-radius:16px}
.lp2-cb{min-width:0;flex:1}
.lp2-ct-t{font-family:'Baloo Da 2','Hind Siliguri',sans-serif;font-weight:800;line-height:1.15;font-size:var(--ts,22px)}.lp2-ct-s{font-weight:800;font-style:italic;font-size:calc(var(--ts,22px) * .85);margin-top:4px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lp2-ct-b{background:linear-gradient(135deg,#ff8a1f,var(--lp-accent));color:var(--lp-accentText);border-radius:8px;padding:1px 10px;font-style:normal}
.lp2-ct-x{margin-top:6px;line-height:1.5;color:var(--lp-muted);font-size:var(--xs,15px)}
.lp2-cards[data-d=stack] .lp2-card{flex-direction:column;text-align:center}.lp2-cards[data-d=stack] .lp2-ci{width:100%}
.lp2-card.ov{position:relative;display:block;padding:0;border-radius:24px;overflow:hidden;min-height:var(--mh,300px);background:#e9e1d7;box-shadow:none}
.lp2-card.ov .lp2-ci{position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto;border-radius:0}
.lp2-card.ov:after{content:'';position:absolute;inset:35% 0 0;background:linear-gradient(transparent,var(--tint,rgba(13,27,45,.72)))}
.lp2-card.ov .lp2-cb{position:absolute;z-index:2;left:24px;right:24px;bottom:22px;color:#fff}
.lp2-card.ov .lp2-ct-t{font-size:var(--ts,23px);font-weight:600;line-height:1.3}
.lp2-card.inf{display:block;border:1px solid #e9e3da;border-radius:19px;padding:25px 21px 24px;min-height:175px;box-shadow:none;background:var(--lp-surface)}
.lp2-ck{color:var(--lp-accent);font:700 13px Arial,sans-serif;letter-spacing:.08em}
.lp2-card.inf .lp2-ct-t{color:var(--lp-deep);font-size:var(--ts,21px);font-weight:700;margin:13px 0 7px;line-height:1.25}
.lp2-card.inf .lp2-ct-x{margin:0;font-size:var(--xs,16px);line-height:1.55}
.lp2-conn{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:44px;height:44px;border-radius:99px;background:var(--lp-accent);color:var(--lp-accentText);display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(0,0,0,.2);z-index:2}
.lp2-conn .dn{display:none}
@container (max-width:719px){
 .lp2-mx-c{padding:11px 5px;font-size:.88em}.lp2-mx-c:first-child{padding-left:11px}.lp2-mx-r{grid-template-columns:1.2fr 1fr 1fr 1fr}.lp2-mx-y,.lp2-mx-n{width:22px;height:22px;font-size:13px}
 .lp2-steps-row{grid-template-columns:1fr!important}.lp2-counter{grid-template-columns:repeat(2,minmax(0,1fr))!important}
 .lp2-pc{padding:14px 18px;gap:8px;align-items:center;text-align:center;border-radius:18px}.lp2-pc-top{flex-direction:column;align-items:center;gap:8px}.lp2-pc-p{justify-content:center}.lp2-pc-p b{font-size:38px}.lp2-pc-p s{font-size:16px}.lp2-pc-pills{flex-direction:row;align-items:center}.lp2-pc-off{font-size:13px;padding:5px 12px}.lp2-pc-btn,.lp2-pc-note{display:none}
 .lp2-pp{max-width:430px;margin:0 auto;padding:15px 14px;border-radius:18px;min-height:104px;grid-template-columns:.85fr 1.15fr}.lp2-pp-r{padding-right:10px}.lp2-pp-o{padding-left:14px}.lp2-pp-l{font-size:13px}.lp2-pp-rv{font-size:clamp(21px,6cqw,25px)}.lp2-pp-ov{font-size:clamp(31px,8.5cqw,39px)}
 .lp2-ob{display:block;padding:27px 20px 25px;border-radius:22px;text-align:center}.lp2-ob h2{font-size:26px}.lp2-ob-s{font-size:15px}.lp2-ob-p{justify-content:center;gap:18px;margin:22px 0 20px}.lp2-ob-r{font-size:13px;text-align:left}.lp2-ob-r s{font-size:18px}.lp2-ob-b{font-size:clamp(35px,10cqw,45px)}.lp2-ob .lp2-pill{width:100%;min-height:56px;font-size:18px}
 .lp2-offer{grid-template-columns:1fr;gap:14px;padding:20px 14px 28px;text-align:center;border-radius:26px}.lp2-offer-t{padding:0;border:0}.lp2-offer-h{font-size:30px}.lp2-offer-s{font-size:15px}
 .lp2-cards[data-t=stack] .lp2-card{flex-direction:column;text-align:center}.lp2-cards[data-t=stack] .lp2-ci{width:100%}
 .lp2-cards[data-t=row] .lp2-card{flex-direction:row;text-align:left}.lp2-cards[data-t=row] .lp2-ci{width:var(--iw,40%)}
 .lp2-cards[data-m=stack] .lp2-card{flex-direction:column;text-align:center;padding:8px;gap:8px}.lp2-cards[data-m=stack] .lp2-ci{width:100%}
 .lp2-cards[data-m=row] .lp2-card{flex-direction:row;text-align:left}.lp2-cards[data-m=row] .lp2-ci{width:var(--iw,40%)}
 .lp2-cards[data-mt="0"] .lp2-ct-x{display:none}
 .lp2-ct-t{font-size:var(--tsm,var(--ts,18px))}.lp2-ct-s{font-size:calc(var(--tsm,var(--ts,18px)) * .8);gap:6px}.lp2-ct-b{padding:0 8px}.lp2-ct-x{font-size:var(--xsm,var(--xs,14px))}
 .lp2-conn{position:static;transform:none;background:none;box-shadow:none;color:var(--lp-accent);width:auto;height:34px;justify-self:center;grid-column:1/-1}
 .lp2-conn .rt{display:none}.lp2-conn .dn{display:block}
}
@media (prefers-reduced-motion:reduce){.lp2-cta{animation:none}.lp2-cta:after{display:none}}
.lp2-edit [data-lp2]{cursor:pointer}
.lp2-edit [data-lp2="section"]:hover,.lp2-edit [data-lp2="column"]:hover,.lp2-edit [data-lp2="widget"]:hover{outline:1px dashed color-mix(in srgb,var(--lp-accent) 50%,transparent);outline-offset:-1px}
.lp2-sel{outline:2px solid #2563eb!important;outline-offset:-2px}
.lp2-tb{position:absolute;top:-30px;left:0;z-index:5;display:flex;align-items:center;background:#111827;border-radius:8px;box-shadow:0 6px 16px rgba(0,0,0,.25);white-space:nowrap}
.lp2-empty-col{border:2px dashed color-mix(in srgb,var(--lp-accent) 50%,#60a5fa);border-radius:10px;padding:18px;text-align:center;font-size:13px;color:#2563eb}
`;

/** Scrolls to the order form and fires a `lp2:order` event (for analytics code elsewhere to
 *  listen for, same spirit as Zabely's `goOrder`), used by the Popup widget's CTA button. */
function sectionGoOrder() {
  try { window.dispatchEvent(new Event('lp2:order')); } catch { /* tracking only */ }
  document.getElementById('order')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** A horizontally snap-scrolling row of slides with prev/next arrows and page dots -- used by the
 *  `slider` and `reviews` (carousel layout) widgets. */
function Carousel({ children, autoplay, interval = 4, arrows = true, dots = true, gap = 12 }: { children: ReactNode[]; autoplay?: boolean; interval?: number; arrows?: boolean; dots?: boolean; gap?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [pages, setPages] = useState(1);
  const measure = () => {
    const el = ref.current; if (!el || !el.children.length) return;
    const step = (el.children[0] as HTMLElement).offsetWidth + gap;
    const per = Math.max(1, Math.round((el.clientWidth + gap) / step));
    setPages(Math.max(1, el.children.length - per + 1)); setIdx(Math.min(Math.round(el.scrollLeft / step), Math.max(0, el.children.length - per)));
  };
  useEffect(() => { measure(); const ro = new ResizeObserver(measure); if (ref.current) ro.observe(ref.current); return () => ro.disconnect(); }); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (dir: number | 'next') => {
    const el = ref.current; if (!el) return;
    const step = (el.children[0] as HTMLElement).offsetWidth + gap;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    if (dir === 'next') { atEnd ? el.scrollTo({ left: 0 }) : el.scrollBy({ left: step }); } else el.scrollBy({ left: dir * step });
  };
  useEffect(() => {
    if (!autoplay) return;
    const id = setInterval(() => go('next'), Math.max(1.5, interval) * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, interval]);
  const btn: CSSProperties = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 38, height: 38, borderRadius: 99, border: 0, background: 'rgba(0,0,0,.55)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2, cursor: 'pointer', fontSize: 20, lineHeight: 1 };
  return (
    <div style={{ position: 'relative' }}>
      <div ref={ref} className="lp2-snap" onScroll={measure} style={{ gap, ['--gap' as any]: `${gap}px` }}>{children}</div>
      {arrows && children.length > 1 && <><button type="button" aria-label="Previous" style={{ ...btn, left: 6 }} onClick={(e) => { e.stopPropagation(); go(-1); }}>‹</button><button type="button" aria-label="Next" style={{ ...btn, right: 6 }} onClick={(e) => { e.stopPropagation(); go(1); }}>›</button></>}
      {dots && pages > 1 && <div style={{ display: 'flex', justifyContent: 'center', gap: 7, marginTop: 12 }}>{Array.from({ length: pages }).map((_, i) => <span key={i} style={{ width: i === idx ? 22 : 8, height: 8, borderRadius: 99, background: i === idx ? 'var(--lp-accent)' : 'color-mix(in srgb, var(--lp-muted) 40%, transparent)', transition: 'width .2s' }} />)}</div>}
    </div>
  );
}

function ReviewCard({ it, compact }: { it: any; compact?: boolean }) {
  if (compact) {
    const av = it.image || it.photo;
    return (
      <figure className="lp2-rc" style={{ margin: 0 }}>
        {av && <img src={av} alt="" loading="lazy" />}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 2, marginBottom: 4, color: '#f59e0b' }}>{Array.from({ length: Math.round(it.stars || 5) }).map((_, k) => <span key={k}>★</span>)}</div>
          <blockquote style={{ margin: 0, lineHeight: 1.5, fontSize: 'var(--fs, 15px)' }}>{it.text || ''}</blockquote>
          <figcaption style={{ marginTop: 6, fontWeight: 700, fontSize: 14, color: 'var(--lp-accent)' }}>— {it.name || ''}{it.place ? `, ${it.place}` : ''}</figcaption>
        </div>
      </figure>
    );
  }
  return (
    <figure style={{ margin: 0, background: 'var(--lp-surface)', color: 'var(--lp-text)', borderRadius: 12, overflow: 'hidden', boxShadow: SHADOWS[1], height: '100%', display: 'flex', flexDirection: 'column' }}>
      {it.photo && <img src={it.photo} alt="" loading="lazy" style={{ width: '100%', aspectRatio: 'var(--ratio, auto)', objectFit: 'cover' }} />}
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ display: 'flex', gap: 3, marginBottom: 8, color: '#f59e0b' }}>{Array.from({ length: Math.round(it.stars || 5) }).map((_, k) => <span key={k}>★</span>)}</div>
        <blockquote style={{ margin: 0, lineHeight: 1.65, fontSize: 'var(--fs, clamp(15px,2.4cqw,17px))', flex: 1 }}>{it.text || ''}</blockquote>
        <figcaption style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, fontWeight: 700 }}>
          {it.image && <img src={it.image} alt="" loading="lazy" style={{ width: 42, height: 42, borderRadius: 99, objectFit: 'cover' }} />}
          <span>{it.name || ''}<br /><span style={{ fontSize: 13, fontWeight: 400, opacity: .65 }}>{it.place || ''}</span></span>
        </figcaption>
      </div>
    </figure>
  );
}

/** Figures out how to embed a video URL (YouTube/Vimeo/Facebook -> iframe embed, anything else -> a direct <video> file). */
function sectionVideoEmbed(url: string): { kind: 'iframe' | 'file'; src: string } | null {
  if (!url) return null;
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  if (yt) return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0` };
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return { kind: 'iframe', src: `https://player.vimeo.com/video/${vm[1]}` };
  if (/facebook\.com|fb\.watch/.test(url)) return { kind: 'iframe', src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false` };
  return { kind: 'file', src: url };
}

/** A tappable video-review card: poster/thumbnail with a play button, swaps to the embedded
 *  player (YouTube/Vimeo/Facebook iframe, or a plain <video>) once clicked. */
function VideoReviewCard({ it, shape }: { it: any; shape: string }) {
  const [play, setPlay] = useState(false);
  const v = sectionVideoEmbed(it.url || '');
  const yt = (it.url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/)?.[1];
  const poster = it.poster || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '');
  const frame: CSSProperties = { position: 'relative', width: '100%', aspectRatio: shape, borderRadius: 16, overflow: 'hidden', background: '#111' };
  return (
    <div style={{ background: 'var(--lp-surface)', color: 'var(--lp-text)', borderRadius: 22, padding: 10, boxShadow: SHADOWS[1], height: '100%' }}>
      <div style={frame}>
        {play && v ? (
          v.kind === 'file'
            ? <video src={v.src} controls autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <iframe src={`${v.src}${v.src.includes('?') ? '&' : '?'}autoplay=1`} title={it.name || 'Video review'} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
        ) : (
          <button type="button" aria-label={`Play video review${it.name ? ` by ${it.name}` : ''}`} onClick={() => setPlay(true)} disabled={!v}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, padding: 0, cursor: v ? 'pointer' : 'default', background: '#1f1f1f' }}>
            {poster ? <img src={poster} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: .9 }} />
              : v?.kind === 'file' ? <video src={`${v.src}#t=0.5`} preload="metadata" muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
            <span aria-hidden style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 62, height: 62, borderRadius: 99, background: 'var(--lp-accent)', color: 'var(--lp-accentText)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 24px rgba(0,0,0,.35)' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            </span>
            {!v && <span style={{ position: 'absolute', bottom: 10, left: 0, right: 0, color: '#fff', fontSize: 12, opacity: .8 }}>Add a video link</span>}
          </button>
        )}
      </div>
      {(it.name || it.text) && <div style={{ padding: '10px 6px 4px' }}>
        <div style={{ color: '#f59e0b', fontSize: 14, letterSpacing: 2 }} aria-label="5 stars">★★★★★</div>
        <div style={{ fontWeight: 800, marginTop: 2 }}>{it.name || ''}</div>
        {it.text && <div style={{ marginTop: 4, opacity: .8, fontSize: 14, lineHeight: 1.5 }}>{it.text}</div>}
      </div>}
    </div>
  );
}

/** Numbers that count up once when they scroll into view (static for reduced motion, or when SSR/tests have no IntersectionObserver). */
function CountUp({ value, en }: { value: number; en?: boolean }) {
  const [n, setN] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setN(value); return; }
    let raf = 0;
    const io = new IntersectionObserver(([en0]) => {
      if (!en0.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now(), dur = 1400;
      const tick = (t: number) => { const k = Math.min(1, (t - t0) / dur); setN(Math.round(value * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return <span ref={ref}>{en ? n.toLocaleString('en-US') : n.toLocaleString('bn-BD')}</span>;
}

function Steps({ w }: { w: SectionWidget }) {
  const p = w.props, items: any[] = p.items || [];
  const col = p.dir === 'stack';
  return (
    <div style={{ display: 'grid', gap: col ? 0 : 18, gridTemplateColumns: col ? '1fr' : `repeat(${Math.max(1, Math.min(items.length, 4))}, minmax(0,1fr))` }} className={col ? undefined : 'lp2-steps-row'}>
      {items.map((it, i) => (
        <div key={i} style={{ display: 'flex', flexDirection: col ? 'row' : 'column', alignItems: col ? 'flex-start' : 'center', gap: 14, textAlign: col ? 'left' : 'center', position: 'relative', paddingBottom: col && i < items.length - 1 ? 22 : 0 }}>
          {col && i < items.length - 1 && <span aria-hidden style={{ position: 'absolute', left: 25, top: 52, bottom: 0, width: 2, background: 'color-mix(in srgb, var(--lp-accent) 30%, transparent)' }} />}
          <span style={{ flex: 'none', width: 52, height: 52, borderRadius: 99, background: 'var(--lp-accent)', color: 'var(--lp-accentText)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 20 }}>{(i + 1).toLocaleString('bn-BD')}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 'var(--fs, 18px)' }}>{it.title || ''}</div>
            <div style={{ marginTop: 4, opacity: .8, lineHeight: 1.55, fontSize: 15 }}>{it.text || ''}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Tabs({ w }: { w: SectionWidget }) {
  const p = w.props, items: any[] = p.items || [];
  const [a, setA] = useState(0);
  const cur = items[Math.min(a, Math.max(0, items.length - 1))];
  if (!cur) return null;
  return (
    <div>
      <div role="tablist" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, justifyContent: 'var(--jc, center)', scrollbarWidth: 'none' }}>
        {items.map((it, i) => (
          <button key={i} type="button" role="tab" aria-selected={i === a} onClick={(ev) => { ev.stopPropagation(); setA(i); }}
            style={{ flex: 'none', cursor: 'pointer', border: `1.5px solid ${i === a ? 'var(--lp-accent)' : 'color-mix(in srgb, var(--lp-muted) 35%, transparent)'}`, background: i === a ? 'var(--lp-accent)' : 'transparent', color: i === a ? 'var(--lp-accentText)' : 'var(--lp-text)', borderRadius: 99, padding: '9px 18px', fontWeight: 700, fontSize: 'var(--fs, 15px)', fontFamily: 'inherit' }}>
            {it.label || `Tab ${i + 1}`}
          </button>
        ))}
      </div>
      <div role="tabpanel" key={a} style={{ marginTop: 14, background: 'var(--lp-surface)', color: 'var(--lp-text)', borderRadius: 20, padding: 20, boxShadow: SHADOWS[1], display: 'grid', gap: 16, gridTemplateColumns: cur.image ? 'repeat(auto-fit, minmax(240px, 1fr))' : '1fr', alignItems: 'center' }}>
        {cur.image && <img src={cur.image} alt={cur.title || ''} loading="lazy" style={{ width: '100%', borderRadius: 14, objectFit: 'cover' }} />}
        <div>
          <div style={{ fontWeight: 800, fontSize: 'var(--fs, 20px)' }}>{cur.title || ''}</div>
          <div style={{ marginTop: 8, opacity: .85, lineHeight: 1.65 }}>{cur.text || ''}</div>
        </div>
      </div>
    </div>
  );
}

/** A popup offer: after a delay, on scroll, or when the mouse leaves the top of the window. Once per visit (sessionStorage). */
function Popup({ w }: { w: SectionWidget }) {
  const p = w.props;
  const [open, setOpen] = useState(false);
  const key = `lp2:popup:${w.id}`;
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { if (p.once !== false && sessionStorage.getItem(key)) return; } catch { /* storage blocked: it may show again */ }
    const show = () => setOpen(true);
    const clean: (() => void)[] = [];
    const delay = Math.max(1, Number(p.delay) || 12) * 1000;
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    if (p.trigger === 'exit' && !touch) {
      const onOut = (e: MouseEvent) => { if (e.clientY <= 0) show(); };
      const armed = window.setTimeout(() => document.addEventListener('mouseout', onOut), 5000);
      clean.push(() => { clearTimeout(armed); document.removeEventListener('mouseout', onOut); });
    } else if (p.trigger === 'scroll') {
      const onScroll = () => { const h = document.documentElement; if ((h.scrollTop + innerHeight) / h.scrollHeight > 0.6) show(); };
      window.addEventListener('scroll', onScroll, { passive: true }); clean.push(() => window.removeEventListener('scroll', onScroll));
    } else { const id = window.setTimeout(show, delay); clean.push(() => clearTimeout(id)); }
    return () => clean.forEach((f) => f());
  }, [p.trigger, p.delay, p.once, key]);
  const close = () => { setOpen(false); try { sessionStorage.setItem(key, '1'); } catch { /* ignore */ } };
  useEffect(() => { if (!open) return; const on = (e: KeyboardEvent) => e.key === 'Escape' && close(); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  return (
    <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <div role="dialog" aria-modal="true" aria-label={p.title || 'Offer'} onClick={(ev) => ev.stopPropagation()}
        style={{ position: 'relative', width: 'min(92vw, 420px)', maxHeight: '90dvh', overflowY: 'auto', background: 'var(--lp-surface)', color: 'var(--lp-text)', borderRadius: 26, boxShadow: SHADOWS[3], textAlign: 'center' }}>
        <button type="button" aria-label="Close" onClick={close} style={{ position: 'absolute', top: 8, right: 8, width: 36, height: 36, borderRadius: 99, border: 0, background: 'rgba(0,0,0,.08)', cursor: 'pointer', fontSize: 20, lineHeight: 1, color: 'inherit' }}>×</button>
        {p.image && <img src={p.image} alt="" style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: '26px 26px 0 0' }} />}
        <div style={{ padding: '22px 22px 24px' }}>
          <div style={{ fontWeight: 800, fontSize: 24, lineHeight: 1.25 }}>{p.title || ''}</div>
          <div style={{ marginTop: 8, opacity: .85, lineHeight: 1.6 }}>{p.text || ''}</div>
          <button type="button" onClick={() => { close(); sectionGoOrder(); }} style={{ marginTop: 18, width: '100%', border: 0, cursor: 'pointer', background: 'var(--lp-accent)', color: 'var(--lp-accentText)', borderRadius: 99, padding: '14px 20px', fontWeight: 800, fontSize: 17, fontFamily: 'inherit' }}>{p.button || 'অর্ডার করুন'}</button>
        </div>
      </div>
    </div>
  );
}

/** Offer/regular price + discount %, from the page's attached combo-cart products (ctx.products/
 *  comboPrice) -- same source the `price` widget uses. Falls back to placeholder figures so the
 *  widget still looks right while no product is attached yet (matches Zabely's own fallback). */
function sectionOfferPrice(ctx: SectionRenderCtx) {
  const products = ctx.products || [];
  if (!products.length) return { offer: '৳2,999', reg: '৳4,500', off: 33 };
  const sum = products.reduce((a, pr) => a + (pr.effective_price ?? pr.price) * pr.quantity, 0);
  const sale = ctx.comboPrice ?? sum;
  const original = products.reduce((a, pr) => a + (pr.compare_price || pr.price) * pr.quantity, 0);
  return { offer: money(sale), reg: original > sale ? money(original) : '', off: original > sale ? Math.round((1 - sale / original) * 100) : 0 };
}

/** An opt-in "ফ্রি ডেলিভারি" pill. Zabely gates this on a per-product `free_shipping` flag and a
 *  store-wide setting that Aziz Bazar's product model does not have, so here it shows only when
 *  the page author explicitly turns it on for this widget (`showFree === true`), never by default
 *  -- avoiding an unsubstantiated delivery claim on a product that may not actually qualify. */
function SectionFreeDeliveryPill({ show, className }: { show?: boolean; className?: string }) {
  if (!show) return null;
  return <span className={className}><Truck size={18} aria-hidden="true" />ফ্রি ডেলিভারি</span>;
}

function PriceTiles({ w, ctx }: { w: SectionWidget; ctx: SectionRenderCtx }) {
  const p = w.props;
  const { offer, reg, off } = sectionOfferPrice(ctx);
  const cdOn = p.variant === 'offer' && !!p.cdLabel;
  const cdLeft = useSectionCountdownLeft({ mode: p.cdMode || 'daily', endAt: p.cdEndAt, hours: p.cdHours }, `${w.id}-cd`, cdOn);
  if (p.variant === 'card') {
    return (
      <div className="lp2-pc" aria-label="Offer price">
        <div className="lp2-pc-top">
          <div><span className="lp2-pc-l">{p.offerLabel ?? 'অফার মূল্য'}</span><div className="lp2-pc-p"><b>{offer}</b>{reg && <s>{reg}</s>}</div></div>
          <div className="lp2-pc-pills">{off > 0 && <span className="lp2-pc-off">{off.toLocaleString('bn-BD')}% ছাড়</span>}{p.showFree === true && <SectionFreeDeliveryPill show className="lp2-fd lp2-sheen" />}</div>
        </div>
        <button type="button" className="lp2-pc-btn lp2-cta" onClick={sectionGoOrder}>{p.btnText ?? 'এখনই অর্ডার করুন'}<ArrowRight size={24} /></button>
        {p.note && <div className="lp2-pc-note">{p.note}</div>}
      </div>
    );
  }
  if (p.variant === 'panel') return (
    <div className="lp2-pp" aria-label="Regular and offer price">
      {reg && <div className="lp2-pp-r"><span className="lp2-pp-l">{p.regLabel ?? 'নিয়মিত মূল্য'}</span><span className="lp2-pp-rv">{reg}</span></div>}
      <div className="lp2-pp-o" style={reg ? undefined : { gridColumn: '1 / -1', paddingLeft: 0 }}>
        <div><span className="lp2-pp-l">{p.offerLabel ?? 'অফার মূল্য'}</span><span className="lp2-pp-ov">{offer}</span></div>
        {p.showFree === true && <SectionFreeDeliveryPill show className="lp2-fd" />}
      </div>
    </div>
  );
  if (p.variant === 'offer') {
    return (
      <div className={`lp2-ob${p.light ? ' lt' : ''}`} style={{ ['--ob1' as any]: p.bgA || undefined }}>
        <div>
          <h2>{p.title ?? ''}</h2>
          <p className="lp2-ob-s">{p.sub ?? ''}</p>
          {cdOn && cdLeft !== null && (p.cdMode !== 'fixed' || cdLeft > 0) && <div className="lp2-ob-cd" role="timer">{p.cdLabel ?? ''} <b>{bnPad(Math.floor(cdLeft / 3600))}:{bnPad(Math.floor((cdLeft % 3600) / 60))}:{bnPad(cdLeft % 60)}</b></div>}
        </div>
        <div className="lp2-ob-p">
          {reg && <div className="lp2-ob-r">{p.regLabel ?? 'নিয়মিত মূল্য'}<s>{reg}</s></div>}
          <div className="lp2-ob-b">{offer}</div>
        </div>
        <button type="button" className={p.light ? 'lp2-pill lp2-cta' : 'lp2-pill'} onClick={sectionGoOrder}>{p.btnText ?? 'এখনই অর্ডার করুন'}<ArrowRight size={22} /></button>
      </div>
    );
  }
  const tiles = (
    <div className="lp2-pt" data-v={p.variant === 'banner' ? 'banner' : 'strip'}>
      {reg && <div className="lp2-pt-c"><span className="lp2-pt-l">{p.regLabel ?? 'নিয়মিত মূল্য:'}</span><span className="lp2-pt-n r">{reg}</span></div>}
      <div className="lp2-pt-c lp2-pt-o"><span className="lp2-pt-l">{p.offerLabel ?? 'অফার মূল্য:'}</span><span className="lp2-pt-n o">{offer}</span></div>
      {p.showDelivery !== false && <div className="lp2-pt-c"><span className="lp2-pt-l">{p.delLabel ?? 'ডেলিভারি'}</span><span className="lp2-pt-n f">{p.delValue ?? 'FREE'}</span></div>}
    </div>
  );
  if (p.variant !== 'banner') return tiles;
  return (
    <div className="lp2-offer" style={{ ['--ob1' as any]: p.bgA || undefined, ['--ob2' as any]: p.bgB || undefined }}>
      <div className="lp2-offer-t">
        <h2 className="lp2-offer-h">{p.title1 ?? 'বিশেষ'} <b>{p.title2 ?? 'অফার'}</b></h2>
        <p className="lp2-offer-s">{p.sub ?? ''}</p>
      </div>
      {tiles}
    </div>
  );
}

function Cards({ w }: { w: SectionWidget }) {
  const p = w.props, items: any[] = p.items || [];
  const dir = p.dir === 'stack' ? 'stack' : 'row';
  const kind = p.variant === 'overlay' ? (p.below ? 'ov bl' : 'ov') : p.variant === 'info' ? 'inf' : '';
  const vars: Record<string, string> = {};
  if (p.minH) vars['--mh'] = `${p.minH}px`;
  if (p.imgW) vars['--iw'] = `${p.imgW}%`;
  if (p.gap !== undefined) vars['--cg'] = `${p.gap}px`;
  if (p.titleSize) vars['--ts'] = `${p.titleSize}px`;
  if (p.textSize) vars['--xs'] = `${p.textSize}px`;
  if (!items.length) return <div style={{ padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12 }}>Add cards</div>;
  const out: ReactNode[] = [];
  items.forEach((it, i) => {
    if (i === 1 && p.connector) out.push(<span key="conn" className="lp2-conn" aria-hidden><ArrowRight className="rt" width={24} height={24} /><ChevronsDown className="dn" width={34} height={34} strokeWidth={2.6} /></span>);
    out.push(
      <div key={i} className={`lp2-card ${kind}`} style={it.tint ? ({ ['--tint' as any]: it.tint } as CSSProperties) : undefined}>
        {it.image && <img className="lp2-ci" src={it.image} alt={it.alt || it.title || ''} loading="lazy" />}
        <div className="lp2-cb">
          {it.kicker && <div className="lp2-ck">{it.kicker}</div>}
          <div className="lp2-ct-t">{it.title || ''}</div>
          {(it.sub || it.badge) && <div className="lp2-ct-s">{it.sub}{it.badge && <span className="lp2-ct-b">{it.badge}</span>}</div>}
          {it.text && <div className="lp2-ct-x">{it.text}</div>}
        </div>
      </div>,
    );
  });
  return <div className="lp2-cards" data-d={dir} style={vars as CSSProperties}>{out}</div>;
}

const bnPad = (n: number) => String(n).padStart(2, '0').replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);

/** Seconds left, per the widget's mode: `daily` = until midnight Bangladesh time, `fixed` = a real
 *  end date (Bangladesh time), `visitor` (the default) = hours counted from each visitor's first
 *  visit (persisted in localStorage so a reload doesn't restart the clock). */
export function useSectionCountdownLeft(p: Record<string, any>, id: string, on = true): number | null {
  const mode: string = p.mode || 'visitor';
  const hours = Number(p.hours) || 24;
  const endAt: string = p.endAt || '';
  const [left, setLeft] = useState<number | null>(mode === 'visitor' ? hours * 3600 : 0);
  useEffect(() => {
    if (!on) return;
    let end = 0;
    if (mode === 'daily') end = endOfDayBd(new Date()).getTime() + 1;
    else if (mode === 'fixed') {
      const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(endAt.trim());
      end = m ? fromBdWall(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])).getTime() : 0;
    } else {
      const key = `lp2_cd_${id}`;
      try { end = Number(localStorage.getItem(key)) || 0; } catch { /* storage blocked */ }
      if (end < Date.now()) { end = Date.now() + hours * 3600_000; try { localStorage.setItem(key, String(end)); } catch { /* ignore */ } }
    }
    if (!end) { setLeft(mode === 'visitor' ? hours * 3600 : null); return; }
    const tick = () => {
      const now = Date.now();
      if (mode === 'daily' && now >= end) end = endOfDayBd(new Date()).getTime() + 1;
      setLeft(Math.max(0, Math.floor((end - now) / 1000)));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [mode, hours, endAt, id, on]);
  return left;
}

function Countdown({ w }: { w: SectionWidget }) {
  const p = w.props;
  const left = useSectionCountdownLeft(p, w.id);
  if (left === null || (p.mode === 'fixed' && left <= 0)) return null; // no / ended date: show nothing rather than a stale timer
  const hh = bnPad(Math.floor(left / 3600)), mm = bnPad(Math.floor((left % 3600) / 60)), ss = bnPad(left % 60);
  if (p.variant === 'bar') return (
    <div className="lp2-cdb" role="timer">
      {p.label && <span style={{ fontWeight: 500 }}>{p.label}</span>}
      <span className="lp2-cdb-t"><span className="lp2-cdb-n">{hh}</span><span className="lp2-cdb-c">:</span><span className="lp2-cdb-n">{mm}</span><span className="lp2-cdb-c">:</span><span className="lp2-cdb-n">{ss}</span></span>
      {p.suffix && <span className="lp2-cdb-s">{p.suffix}</span>}
    </div>
  );
  if (p.variant === 'inline') return <div className="lp2-cdi" role="timer">{p.label} <b>{hh}:{mm}:{ss}</b></div>;
  const parts = [[Math.floor(left / 3600), 'ঘণ্টা'], [Math.floor((left % 3600) / 60), 'মিনিট'], [left % 60, 'সেকেন্ড']] as const;
  return (
    <div style={{ display: 'flex', gap: 10, justifyContent: 'var(--jc, center)' }}>
      {parts.map(([n, l]) => (
        <div key={l} style={{ background: 'var(--lp-deep)', color: '#fff', borderRadius: 14, padding: '10px 14px', minWidth: 70, textAlign: 'center' }}>
          <div style={{ fontSize: 'var(--fs, 28px)', fontWeight: 800, lineHeight: 1.1 }}>{bnPad(n)}</div><div style={{ fontSize: 12, opacity: .8 }}>{l}</div>
        </div>
      ))}
    </div>
  );
}

function Compare({ w }: { w: SectionWidget }) {
  const [pos, setPos] = useState(50);
  const before = w.props.before, after = w.props.after;
  if (!before || !after) return <div style={{ padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12 }}>Add a before and an after image</div>;
  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 12, aspectRatio: w.props.ratio || '4/3', userSelect: 'none' }}>
      <img src={after} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      <img src={before} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${pos}%`, width: 3, background: '#fff', boxShadow: '0 0 6px #0008' }} />
      <span style={{ position: 'absolute', top: 10, left: 10, background: '#000a', color: '#fff', padding: '2px 10px', borderRadius: 99, fontSize: 13 }}>{w.props.labelBefore || 'Before'}</span>
      <span style={{ position: 'absolute', top: 10, right: 10, background: '#000a', color: '#fff', padding: '2px 10px', borderRadius: 99, fontSize: 13 }}>{w.props.labelAfter || 'After'}</span>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} aria-label="Compare" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'ew-resize' }} />
    </div>
  );
}

function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>))}</>;
}

function RichTxt({ v, as: Tag = 'span', className, style }: { v: string; as?: any; className?: string; style?: CSSProperties }) {
  return <Tag className={className} style={{ ...style, whiteSpace: 'pre-line' }}><Rich text={v} /></Tag>;
}

/** A RichTxt that becomes an inline-editable field when `ctx.edit` is set -- ported from Zabely's
 *  own `Txt` component (Render.tsx). Edits commit on blur only (never on every keystroke), so a
 *  re-render triggered by the committed value never fights the DOM mid-edit: by the time React
 *  re-renders with the new `value`, the contentEditable element's own text already matches it. */
function SectionTxt({ ctx, w, path, v, as: Tag = 'span', className, style }: { ctx: SectionRenderCtx; w: SectionWidget; path: string; v: string; as?: any; className?: string; style?: CSSProperties }) {
  const e = ctx.edit;
  if (!e) return <RichTxt v={v} as={Tag} className={className} style={style} />;
  return (
    <Tag
      contentEditable
      suppressContentEditableWarning
      className={className}
      style={{ ...style, whiteSpace: 'pre-line', outline: 'none' }}
      onClick={(ev: any) => { ev.stopPropagation(); e.onSelect(w.id); }}
      onBlur={(ev: any) => e.onText(w.id, path, ev.currentTarget.textContent || '')}
    >
      {v}
    </Tag>
  );
}

function Btn({ w, ctx }: { w: SectionWidget; ctx: SectionRenderCtx }) {
  const p = w.props, t = ctx.theme;
  const kind = p.variant || 'solid';
  const bg = kind === 'solid' ? (p.pill && p.grad ? `linear-gradient(135deg,color-mix(in srgb,${t.accent} 78%,#ffb066),${t.accent})` : t.accent) : 'transparent';
  const fg = kind === 'solid' ? t.accentText : t.accent;
  const st: CSSProperties = {
    background: bg, color: fg, border: kind === 'solid' ? 'none' : `2px solid ${t.accent}`, borderRadius: p.pill ? 999 : t.radius, padding: p.pill ? '0 30px' : '16px 28px', minHeight: p.pill ? 58 : undefined,
    fontWeight: p.pill ? 700 : 800, fontSize: 'var(--fs, 18px)', display: p.full ? 'flex' : 'inline-flex', width: p.full ? '100%' : undefined, justifyContent: 'center', alignItems: 'center', gap: 10, textDecoration: 'none',
    boxShadow: kind === 'solid' ? (p.pill ? `0 12px 26px color-mix(in srgb,${t.accent} 28%,transparent)` : '0 8px 20px rgba(0,0,0,.18)') : 'none', fontFamily: 'inherit',
  };
  const inner = <SectionTxt ctx={ctx} w={w} path="text" v={p.text || ''} />;
  const cls = p.attn ? 'lp2-cta' : undefined;
  const action = p.action || 'order';
  if (action === 'order') return <a style={st} className={cls} href="#order">{inner}</a>;
  const href = action === 'call' ? `tel:${p.href}` : action === 'whatsapp' ? `https://wa.me/${String(p.href || '').replace(/\D/g, '')}` : p.href;
  return <a style={st} className={cls} href={href} target={action === 'link' ? undefined : '_blank'} rel="noopener noreferrer">{inner}</a>;
}

/** Widgets implemented so far: heading, text, image, button, spacer, divider, checkout. Everything
 *  else is a labelled placeholder until its own slice ports it from Zabely's Render.tsx. */
function WidgetView({ w, ctx }: { w: SectionWidget; ctx: SectionRenderCtx }) {
  const t = ctx.theme, p = w.props;
  switch (w.type) {
    case 'heading': {
      const Tag = (p.tag || 'h2') as 'h1' | 'h2' | 'h3';
      const dflt = Tag === 'h1' ? 'clamp(30px,8cqw,56px)' : Tag === 'h2' ? 'clamp(24px,5.4cqw,40px)' : 'clamp(19px,3.6cqw,26px)';
      return <SectionTxt ctx={ctx} w={w} path="text" as={Tag} v={p.text || ''} style={{ margin: 0, fontSize: `var(--fs, ${dflt})`, fontWeight: w.style.weight || 800, lineHeight: w.style.lineHeight || 1.25 }} />;
    }
    case 'text':
      return <SectionTxt ctx={ctx} w={w} path="text" as="p" v={p.text || ''} style={{ margin: 0, fontSize: 'var(--fs, clamp(16px,2.6cqw,19px))', lineHeight: w.style.lineHeight || 1.7 }} />;
    case 'image': {
      const src = p.src || '';
      if (!src) return <div style={{ aspectRatio: `var(--ratio, ${p.ratio || '4/3'})`, background: '#0001', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0007', fontSize: 14, borderRadius: 12 }}>Choose an image</div>;
      const zoom = p.zoom && !!ctx.openLightbox;
      return <img src={src} alt={p.alt || ''} loading={p.eager ? 'eager' : 'lazy'} className={zoom ? 'lp2-zoomable' : undefined} onClick={zoom ? () => ctx.openLightbox!([src], 0) : undefined} style={{ width: '100%', height: 'auto', aspectRatio: `var(--ratio, ${p.ratio || 'auto'})`, objectFit: p.fit || 'cover', borderRadius: 'inherit' }} />;
    }
    case 'video': {
      // Simplified vs. Zabely's own VideoW: no YouTube-oEmbed auto-shape-detection and no
      // autoplay-on-scroll-into-view (AutoVideo) -- both call out to extra browser APIs/network
      // requests that aren't worth the added complexity for this slice. `shape` (e.g. "16/9",
      // "9/16") picks the aspect ratio explicitly instead of being auto-detected.
      const v = sectionVideoEmbed(p.url || '');
      if (!v) return <div style={{ aspectRatio: 'var(--ratio, 16/9)', background: '#0001', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0007', fontSize: 14, borderRadius: 12 }}>Paste a YouTube, Facebook or video file link</div>;
      const frame: CSSProperties = { width: '100%', aspectRatio: `var(--ratio, ${p.shape || '16/9'})`, border: 0, display: 'block', borderRadius: 12, background: '#000' };
      const player = v.kind === 'iframe'
        ? <iframe src={v.src} title="Video" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen style={frame} />
        : <video src={v.src} controls playsInline preload="metadata" poster={p.poster || undefined} style={{ ...frame, objectFit: 'cover' }} />;
      return p.caption ? <div>{player}<div style={{ marginTop: 8, textAlign: 'center', fontSize: 14, opacity: .8 }}>{p.caption}</div></div> : player;
    }
    case 'button': return <Btn w={w} ctx={ctx} />;
    case 'spacer': return <div style={{ height: p.h ?? 32 }} aria-hidden />;
    case 'divider':
      return <hr style={{ border: 0, borderTop: `${p.thickness || 2}px ${p.line || 'solid'} ${tokenColor(p.color || 'muted', t)}`, opacity: p.color ? 1 : .4, margin: 0 }} />;
    case 'badge':
      return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: p.bgColor ? tokenColor(p.bgColor, t) : t.accent, color: p.color ? tokenColor(p.color, t) : t.accentText, borderRadius: 99, padding: '6px 16px', fontWeight: 700, fontSize: 'var(--fs, 14px)' }}>{p.text || ''}</span>;
    case 'icon-box': {
      const row = p.layout === 'row';
      return (
        <div style={{ display: 'flex', flexDirection: `var(--fd, ${row ? 'row' : 'column'})` as any, alignItems: 'var(--ai, center)', gap: 14, textAlign: row ? 'left' : 'inherit' }}>
          <span style={{ flex: 'none', width: (p.iconSize || 28) + 28, height: (p.iconSize || 28) + 28, borderRadius: p.round === false ? t.radius : 99, background: p.iconBg ? tokenColor(p.iconBg, t) : 'color-mix(in srgb, var(--lp-accent) 14%, transparent)' }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 'var(--fst, clamp(17px,2.8cqw,21px))', marginBottom: 4 }}>{p.title || ''}</div>
            <div style={{ opacity: .85, lineHeight: 1.6, fontSize: 'var(--fs, clamp(15px,2.4cqw,17px))' }}>{p.text || ''}</div>
          </div>
        </div>
      );
    }
    case 'icon-list':
      return (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
          {(p.items || []).map((it: any, i: number) => (
            <li key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ flex: 'none', color: p.iconColor ? tokenColor(p.iconColor, t) : t.accent, marginTop: 3 }}>✓</span>
              <span style={{ fontSize: 'var(--fs, clamp(16px,2.6cqw,19px))', lineHeight: 1.55 }}>{it.text || ''}</span>
            </li>
          ))}
        </ul>
      );
    case 'gallery': {
      const imgs: string[] = (p.images || []).filter(Boolean);
      const zoom = p.zoom !== false && !!ctx.openLightbox;
      return (
        <div style={{ display: 'grid', gap: p.gap ?? 10, gridTemplateColumns: `repeat(var(--cols, ${p.cols || 3}),minmax(0,1fr))` }}>
          {imgs.map((src, i) => <img key={i} src={src} alt="" loading="lazy" className={zoom ? 'lp2-zoomable' : undefined} onClick={zoom ? () => ctx.openLightbox!(imgs, i) : undefined} style={{ width: '100%', aspectRatio: `var(--ratio, ${p.ratio || 'auto'})`, objectFit: 'cover', borderRadius: 12 }} />)}
          {imgs.length === 0 && <div style={{ gridColumn: '1/-1', padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12, color: '#0007' }}>Add gallery images</div>}
        </div>
      );
    }
    case 'review':
      return (
        <figure style={{ margin: 0, background: t.surface, color: t.text, borderRadius: t.radius, padding: 20, boxShadow: SHADOWS[1], height: '100%' }}>
          <div style={{ display: 'flex', gap: 3, color: '#f59e0b', marginBottom: 10 }}>{Array.from({ length: Math.round(p.stars || 5) }).map((_, i) => <span key={i} aria-hidden>★</span>)}</div>
          <blockquote style={{ margin: 0, lineHeight: 1.65, fontSize: 'var(--fs, clamp(15px,2.4cqw,17px))' }}>{p.text || ''}</blockquote>
          <figcaption style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, fontWeight: 700 }}>
            {p.image && <img src={p.image} alt="" loading="lazy" style={{ width: 40, height: 40, borderRadius: 99, objectFit: 'cover' }} />}
            <span>{p.name || ''}<br /><span style={{ fontSize: 13, fontWeight: 400, opacity: .65 }}>{p.place || ''}</span></span>
          </figcaption>
        </figure>
      );
    case 'faq':
      return (
        <div style={{ display: 'grid', gap: 10 }}>
          {(p.items || []).map((it: any, i: number) => (
            <details key={i} className="lp2-faq" style={{ fontSize: 'var(--fs, 16px)', background: t.surface, color: t.text, borderRadius: Math.min(t.radius, 16), padding: '14px 18px', boxShadow: SHADOWS[1] }}>
              <summary style={{ fontWeight: 700, display: 'flex', justifyContent: 'space-between', gap: 10 }}>{it.q || ''}<span aria-hidden style={{ color: t.accent }}>+</span></summary>
              <div style={{ marginTop: 10, opacity: .85, lineHeight: 1.65 }}>{it.a || ''}</div>
            </details>
          ))}
        </div>
      );
    case 'compare': return <Compare w={w} />;
    case 'countdown': return <Countdown w={w} />;
    case 'vreviews': {
      const items: any[] = p.items || [];
      const shape = p.shape || '9/16';
      if (p.layout === 'grid') return <div style={{ display: 'grid', gap: p.gap ?? 16, gridTemplateColumns: 'repeat(var(--cols, 3),minmax(0,1fr))' }}>{items.map((it, i) => <VideoReviewCard key={i} it={it} shape={shape} />)}</div>;
      return <Carousel arrows={p.arrows !== false} dots={p.dots !== false} gap={p.gap ?? 16}>{items.map((it, i) => <div key={i}><VideoReviewCard it={it} shape={shape} /></div>)}</Carousel>;
    }
    case 'slider': {
      const items: any[] = p.items || [];
      if (!items.length) return <div style={{ padding: 24, textAlign: 'center', background: '#0001', borderRadius: 12 }}>Add slides</div>;
      return (
        <Carousel autoplay={p.autoplay} interval={p.interval} arrows={p.arrows !== false} dots={p.dots !== false} gap={p.gap ?? 12}>
          {items.map((it, i) => {
            const img = <img src={it.image || ''} alt={it.caption || ''} loading="lazy" draggable={false} style={{ width: '100%', aspectRatio: 'var(--ratio, auto)', objectFit: 'cover', borderRadius: p.radius ?? 14, display: 'block' }} />;
            return <div key={i}>{it.link ? <a href={it.link} target="_blank" rel="noopener noreferrer">{img}</a> : img}{it.caption && <div style={{ textAlign: 'center', marginTop: 8, fontSize: 14, opacity: .85 }}>{it.caption}</div>}</div>;
          })}
        </Carousel>
      );
    }
    case 'reviews': {
      const items: any[] = p.items || [];
      if (p.layout === 'grid') return <div style={{ display: 'grid', gap: p.gap ?? 16, gridTemplateColumns: 'repeat(var(--cols, 3),minmax(0,1fr))' }}>{items.map((it, i) => <ReviewCard key={i} it={it} compact={p.card === 'compact'} />)}</div>;
      return <Carousel autoplay={p.autoplay} interval={p.interval} arrows={p.arrows !== false} dots={p.dots !== false} gap={p.gap ?? 16}>{items.map((it, i) => <div key={i} style={{ height: 'auto' }}><ReviewCard it={it} compact={p.card === 'compact'} /></div>)}</Carousel>;
    }
    case 'marquee': {
      const items: any[] = p.items?.length ? p.items : [{ text: 'Your text' }];
      const row = items.map((it: any, i: number) => <span key={i} style={{ padding: '0 28px', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 28 }}>{it.text || ''}<span aria-hidden style={{ opacity: .6 }}>{p.sep ?? '✦'}</span></span>);
      return (
        <div style={{ overflow: 'hidden', width: '100%', fontWeight: 700, fontSize: 'var(--fs, 18px)' }}>
          <div style={{ display: 'flex', width: 'max-content', animation: `lp2-marq ${p.speed || 24}s linear infinite` }}><div style={{ display: 'flex' }}>{row}</div><div style={{ display: 'flex' }} aria-hidden>{row}</div></div>
        </div>
      );
    }
    case 'counter': {
      const items: any[] = p.items || [];
      return (
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: `repeat(${Math.max(1, Math.min(items.length, 4))}, minmax(0, 1fr))` }} className="lp2-counter">
          {items.map((it, i) => (
            <div key={i} style={{ textAlign: 'center', background: t.surface, borderRadius: 18, padding: '18px 10px', boxShadow: SHADOWS[1] }}>
              <div style={{ fontWeight: 800, fontSize: 'var(--fs, clamp(28px, 6cqw, 44px))', color: t.accent, lineHeight: 1.1, fontFamily: "'Baloo Da 2','Hind Siliguri',sans-serif" }}>
                {it.prefix}<CountUp value={Number(it.value) || 0} en={!!p.en} />{it.suffix}
              </div>
              <div style={{ marginTop: 6, fontSize: 15, opacity: .8 }}>{it.label || ''}</div>
            </div>
          ))}
        </div>
      );
    }
    case 'steps': return <Steps w={w} />;
    case 'tabs': return <Tabs w={w} />;
    case 'popup': return <Popup w={w} />;
    case 'stockbar': {
      if (p.variant === 'gauge') return (
        <div>
          {p.text && <div style={{ fontWeight: 700, marginBottom: 10, fontSize: 'var(--fs, 17px)' }}>{p.text}</div>}
          <div className="lp2-gg-t"><div className="lp2-gg-f" style={{ width: `${Math.min(100, Math.max(3, Number(p.percent ?? 100)))}%` }} /></div>
          <div className="lp2-gg-l"><span>{p.left || ''}</span><b>{p.right || ''}</b></div>
        </div>
      );
      const pct = Math.min(100, Math.max(3, Number(p.percent ?? 70)));
      return (
        <div>
          <div style={{ fontWeight: 800, marginBottom: 8, fontSize: 'var(--fs, 17px)' }}>{p.text || ''}</div>
          <div style={{ height: 16, borderRadius: 99, background: 'color-mix(in srgb, var(--lp-muted) 25%, transparent)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg,var(--lp-accent),color-mix(in srgb,var(--lp-accent) 60%,#fff))' }} />
          </div>
        </div>
      );
    }
    case 'matrix': {
      const heads: string[] = p.heads || [];
      const cell = (v: string) => { const vv = (v || '').trim(); return vv === '+' || vv === '✓' ? <span className="lp2-mx-y">✓</span> : vv === '-' || vv === '−' || vv === '✗' ? <span className="lp2-mx-n">✕</span> : vv; };
      return (
        <div className="lp2-mx">
          <div className="lp2-mx-r lp2-mx-h"><div className="lp2-mx-c">{p.corner || ''}</div>{[0, 1, 2].map((i) => <div key={i} className={`lp2-mx-c ${i === 0 ? 'hl' : ''}`}>{heads[i] || ''}</div>)}</div>
          {(p.rows || []).map((r: any, i: number) => (
            <div key={i} className="lp2-mx-r"><div className="lp2-mx-c">{r.l}</div>{(['a', 'b', 'c'] as const).map((k, j) => <div key={k} className={`lp2-mx-c ${j === 0 ? 'hl' : ''}`}>{cell(r[k])}</div>)}</div>
          ))}
        </div>
      );
    }
    case 'table':
      return (
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', overflowWrap: 'anywhere', fontSize: 'var(--fs, 16px)' }}>
          <tbody>{(p.rows || []).map((r: any, i: number) => (
            <tr key={i} style={{ background: i % 2 === 0 ? 'color-mix(in srgb, var(--lp-accent) 7%, transparent)' : 'transparent' }}>
              <td style={{ padding: '12px 14px', fontWeight: 700, width: '40%', borderBottom: '1px solid color-mix(in srgb, var(--lp-muted) 25%, transparent)' }}>{r.a || ''}</td>
              <td style={{ padding: '12px 14px', borderBottom: '1px solid color-mix(in srgb, var(--lp-muted) 25%, transparent)' }}>{r.b || ''}</td>
            </tr>))}</tbody>
        </table>
      );
    case 'html': {
      const clean = DOMPurify.sanitize(p.code || '', { ADD_ATTR: ['data-order', 'target'] });
      return <div dangerouslySetInnerHTML={{ __html: clean }} />;
    }
    case 'price': {
      const products = ctx.products || [];
      if (!products.length) return <div style={{ opacity: .6 }}>Price shows once a product is attached</div>;
      const sum = products.reduce((a, pr) => a + (pr.effective_price ?? pr.price) * pr.quantity, 0);
      const sale = p.salePrice ?? ctx.comboPrice ?? sum;
      const original = p.originalPrice ?? (products.length ? products.reduce((a, pr) => a + (pr.compare_price || pr.price) * pr.quantity, 0) : null);
      const savings = original && original > sale ? original - sale : 0;
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 12, justifyContent: 'var(--jc, center)' }}>
            {original && original > sale && <span style={{ fontSize: 18, color: t.muted, textDecoration: 'line-through' }}>{money(original)}</span>}
            <span style={{ fontSize: 'var(--fs, clamp(34px,8cqw,56px))', fontWeight: 800, color: t.accent, lineHeight: 1 }}>{money(sale)}</span>
          </div>
          {savings > 0 && <span style={{ borderRadius: 99, background: '#d1fae5', color: '#047857', padding: '6px 16px', fontSize: 14, fontWeight: 700 }}>{p.savingsLabel || 'আপনি বাঁচাচ্ছেন'} {money(savings)}</span>}
        </div>
      );
    }
    case 'pricetiles': return <PriceTiles w={w} ctx={ctx} />;
    case 'cards': return <Cards w={w} />;
    case 'checkout':
      if (!ctx.checkout) return <div id="order" style={{ padding: 28, border: '2px dashed #2563eb88', borderRadius: 16, textAlign: 'center', color: t.text, background: t.surface }}><strong>Order form</strong><br /><span style={{ opacity: .7, fontSize: 14 }}>The real order form appears here on the live page.</span></div>;
      return <>{ctx.checkout(w)}</>;
    default:
      return <div className="lp2-placeholder">{w.type} (coming soon)</div>;
  }
}

/** Toolbar shown above a selected section/column/widget: move up/down, duplicate, delete, and
 *  (for a widget) a drag handle to move it into another column. Ported from Zabely's own Toolbar. */
function EditToolbar({ id, label, edit, grip }: { id: string; label: string; edit: SectionEditHooks; grip?: boolean }) {
  const btn: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 26, height: 26, border: 0, background: 'transparent', color: '#fff', cursor: 'pointer', borderRadius: 6 };
  return (
    <div className="lp2-tb" onClick={(e) => e.stopPropagation()}>
      {grip && <span draggable title="Drag to move" onDragStart={(e) => { e.dataTransfer.setData('text/lp2', JSON.stringify({ kind: 'move', id })); e.dataTransfer.effectAllowed = 'move'; }} style={{ cursor: 'grab', display: 'flex', padding: 4, color: '#fff' }}><GripVertical width={14} height={14} /></span>}
      <span style={{ padding: '0 6px', textTransform: 'capitalize', fontSize: 12, color: '#fff' }}>{label}</span>
      <button type="button" title="Move up" style={btn} onClick={() => edit.onAction(id, 'up')}><ArrowUp width={14} height={14} /></button>
      <button type="button" title="Move down" style={btn} onClick={() => edit.onAction(id, 'down')}><ArrowDown width={14} height={14} /></button>
      <button type="button" title="Duplicate" style={btn} onClick={() => edit.onAction(id, 'dup')}><Copy width={14} height={14} /></button>
      <button type="button" title="Delete" style={btn} onClick={() => edit.onAction(id, 'del')}><Trash2 width={14} height={14} /></button>
    </div>
  );
}

function ColumnView({ col, ctx }: { col: SectionColumn; ctx: SectionRenderCtx }) {
  const colCss = sectionStyleCss(col.style, ctx.theme);
  const justify = col.valign === 'center' ? 'center' : col.valign === 'end' ? 'flex-end' : 'flex-start';
  const e = ctx.edit;
  const sel = e?.selected === col.id;
  const [over, setOver] = useState(false);
  return (
    <div className={`lp2-col ${sel ? 'lp2-sel' : ''} ${fx(col.style)}`} data-anim={col.style.anim} data-stg={col.style.stagger ? '' : undefined} data-id={col.id} data-lp2={e ? 'column' : undefined}
      onClick={e ? (ev) => { ev.stopPropagation(); e.onSelect(col.id); } : undefined}
      style={{ gridColumn: `span ${col.span}`, justifyContent: justify, gap: 14, position: 'relative', ...colCss, ...(over ? { outline: '2px dashed #2563eb', outlineOffset: -2 } : {}) }}
      onDragOver={e ? (ev) => { ev.preventDefault(); setOver(true); } : undefined}
      onDragLeave={e ? () => setOver(false) : undefined}
      onDrop={e ? (ev) => {
        ev.preventDefault(); ev.stopPropagation(); setOver(false);
        let data: any; try { data = JSON.parse(ev.dataTransfer.getData('text/lp2')); } catch { return; }
        const kids = Array.from((ev.currentTarget as HTMLElement).querySelectorAll(':scope > [data-lp2="widget"]')) as HTMLElement[];
        let index = kids.length;
        for (let i = 0; i < kids.length; i++) { const r = kids[i].getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { index = i; break; } }
        e.onDrop(col.id, index, data);
      } : undefined}>
      {col.widgets.map((w) => <WidgetBox key={w.id} w={w} ctx={ctx} />)}
      {e && sel && <EditToolbar id={col.id} label="column" edit={e} />}
      {e && col.widgets.length === 0 && <div className="lp2-empty-col">Empty column — add a widget from the left</div>}
    </div>
  );
}

function WidgetBox({ w, ctx }: { w: SectionWidget; ctx: SectionRenderCtx }) {
  const css = sectionStyleCss(w.style, ctx.theme);
  const inline = w.type === 'button' || w.type === 'badge' || (w.type === 'image' && !!w.style.maxW);
  const e = ctx.edit;
  return (
    <div data-id={w.id} data-lp2={e ? 'widget' : undefined} className={`${e?.selected === w.id ? 'lp2-sel' : ''} ${fx(w.style)}`} data-anim={w.style.anim} data-stg={w.style.stagger ? '' : undefined}
      onClick={e ? (ev) => { ev.stopPropagation(); e.onSelect(w.id); } : undefined}
      style={{ position: 'relative', ...css, ...(inline ? { display: 'flex', justifyContent: 'var(--jc, center)' } : {}) }}>
      {e && e.selected === w.id && <EditToolbar id={w.id} label={w.type.replace('-', ' ')} edit={e} grip />}
      <WidgetView w={w} ctx={ctx} />
    </div>
  );
}

function SectionView({ s, ctx }: { s: Section; ctx: SectionRenderCtx }) {
  const img = s.style.bgImage;
  const blur = !!(img && s.style.bgBlur);
  const css = sectionStyleCss({ ...s.style, maxW: undefined, bgImage: blur ? undefined : img, ...(blur ? { gradA: undefined, gradB: undefined } : {}) }, ctx.theme);
  const e = ctx.edit;
  const sel = e?.selected === s.id;
  return (
    <section data-id={s.id} data-lp2={e ? 'section' : undefined} className={`${sel ? 'lp2-sel' : ''} ${fx(s.style)} ${s.style.deco ? `lp2-d-${s.style.deco}` : ''}`} data-anim={s.style.anim} data-stg={s.style.stagger ? '' : undefined}
      onClick={e ? (ev) => { ev.stopPropagation(); e.onSelect(s.id); } : undefined}
      style={{ position: 'relative', ...css, ...(blur ? { overflow: 'hidden', isolation: 'isolate' } : {}) }}>
      {blur && <div aria-hidden style={{ position: 'absolute', inset: -24, zIndex: 0, backgroundImage: `url("${img}")`, backgroundSize: 'cover', backgroundPosition: 'center 58%', transform: 'scale(1.06)', opacity: .24, filter: `blur(${s.style.bgBlur}px)`, pointerEvents: 'none' }} />}
      {e && sel && <EditToolbar id={s.id} label={s.name || 'section'} edit={e} />}
      <div className={`lp2-row ${s.reverseM ? 'lp2-rev' : ''}`} style={{ position: 'relative', zIndex: 1, maxWidth: s.maxW || undefined, columnGap: `min(${s.gap}px, 6cqw)`, rowGap: Math.min(s.gap, 24) }}>
        {s.columns.map((c) => <ColumnView key={c.id} col={c} ctx={ctx} />)}
      </div>
    </section>
  );
}

export interface SectionPageRendererProps {
  content: SectionPageContent;
  checkout?: (w: SectionWidget) => ReactNode;
  /** Selected products for a `price` widget (same shape LandingPageRenderer's own PriceBlock
   *  takes) and any combo-price override. */
  products?: LpProduct[];
  comboPrice?: number | null;
  width?: number;
  /** Editor hooks (selection, move/duplicate/delete, drag/drop). Omit for the plain public page --
   *  every selection outline, toolbar and drop target above is inert unless this is passed. */
  edit?: SectionEditHooks;
}

/** Draws a v2 (section-model) page -- the public page when `edit` is omitted, or the editor canvas
 *  (selection, move/duplicate/delete, drag/drop reordering) when it's passed. Inline contentEditable
 *  text editing and a Settings/Theme panel equivalent to Zabely's Inspector.tsx are their own,
 *  later slices (built on top of this, in a SectionPageBuilder.tsx page component). */
export default function SectionPageRenderer({ content, checkout, products, comboPrice, width, edit }: SectionPageRendererProps) {
  const t = content.theme;
  const vt = useMemo<SectionTheme>(() => ({ ...t, bg: 'var(--lp-bg)', surface: 'var(--lp-surface)', text: 'var(--lp-text)', muted: 'var(--lp-muted)', accent: 'var(--lp-accent)', accentText: 'var(--lp-accentText)', deep: 'var(--lp-deep)' }), [t]);
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const openLightbox = (images: string[], index: number) => setLightbox({ images, index });
  const ctx = useMemo<SectionRenderCtx>(() => ({ theme: vt, checkout, products, comboPrice, openLightbox, edit }), [vt, checkout, products, comboPrice, edit]);
  const rules = useMemo(() => sectionDeviceRules(content, vt), [content, vt]);
  const faces = useMemo(() => sectionFontFaces(sectionUsedFonts(content)), [content]);
  const vars: Record<string, string> = { '--lp-bg': t.bg, '--lp-surface': t.surface, '--lp-text': t.text, '--lp-muted': t.muted, '--lp-accent': t.accent, '--lp-accentText': t.accentText, '--lp-deep': t.deep };
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-anim],[data-stg]'));
    if (typeof IntersectionObserver === 'undefined') { targets.forEach((el) => el.classList.add('lp2-in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('lp2-in'); io.unobserve(en.target); } }), { threshold: 0.12 });
    targets.forEach((el) => { if (!el.classList.contains('lp2-in')) io.observe(el); });
    return () => io.disconnect();
  }, [content]);
  const page = content.pageStyle ? sectionStyleCss(content.pageStyle, vt) : {};
  return (
    <div ref={rootRef} className={`lp2-root${edit ? ' lp2-edit' : ''}`} style={{ ...vars, background: t.bg, ...page, color: t.text, fontFamily: SECTION_FONT_STACKS[t.font], width: width || '100%', maxWidth: '100%' } as CSSProperties}>
      <style>{faces}{CSS}{rules}</style>
      {content.sections.map((s) => <SectionView key={s.id} s={s} ctx={ctx} />)}
      {lightbox && <Lightbox images={lightbox.images} index={lightbox.index} onClose={() => setLightbox(null)} />}
    </div>
  );
}
