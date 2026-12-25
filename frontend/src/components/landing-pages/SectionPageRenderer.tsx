// Public renderer for the Section/Column(12-grid)/Widget model (sectionModel.ts, sectionOps.ts),
// ported from Zabely's `frontend/src/components/landing/v2/Render.tsx` (read-only reference repo).
//
// SCOPE SO FAR (built up slice by slice, each independently tested): structural rendering
// (section -> 12-col grid of columns -> widgets), per-device (desktop/tablet/mobile) style
// overrides via @container queries, entrance animations and hover/loop effects, and these widget
// types: heading, text, image (+zoom/lightbox), button, spacer, divider, checkout (render-prop
// slot -- same pattern Zabely uses: the host page supplies its own real order-form component),
// badge, icon-box, icon-list, gallery, review, faq, compare, countdown, html (DOMPurify-sanitized),
// price (adapted to Aziz Bazar's own combo-cart products, not Zabely's single-product shape),
// slider, reviews (carousel/grid layout), marquee, counter, steps, tabs, popup, stockbar
// (bar + gauge variants), matrix (comparison table), table (two-column rows), vreviews
// (video-review carousel/grid: YouTube/Vimeo/Facebook/direct-file embeds with a click-to-play
// poster).
// STILL A LABELLED PLACEHOLDER: pricetiles, cards -- these need Zabely's heavy, highly decorative
// CSS (lp-pc/pp/ob/pt/cards families in Zabely's source) plus a free-delivery-badge integration
// decision for Aziz Bazar; deliberately left for their own slice rather than rushed. Zabely's own renderer for the full set is ~1300
// lines of bespoke, richly-styled components (frontend/src/components/landing/v2/Render.tsx in the
// reference repo). This file, like sectionModel.ts/sectionOps.ts before it, is NOT wired into the
// live public page or the admin builder yet.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import DOMPurify from 'dompurify';
import type { Section, SectionColumn, SectionWidget, SectionTheme, SectionStyle, SectionPageContent } from './sectionModel';
import { SECTION_FONT_STACKS, sectionFontFaces, sectionUsedFonts } from './sectionFonts';
import { endOfDayBd, fromBdWall } from './sectionBdDate';
import { Lightbox, money, type LpProduct } from './LandingPageRenderer';

export interface SectionRenderCtx { theme: SectionTheme; checkout?: (w: SectionWidget) => ReactNode; products?: LpProduct[]; comboPrice?: number | null; openLightbox?: (images: string[], index: number) => void }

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
 *  this file doesn't render yet. */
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
@container (max-width:719px){
 .lp2-mx-c{padding:11px 5px;font-size:.88em}.lp2-mx-c:first-child{padding-left:11px}.lp2-mx-r{grid-template-columns:1.2fr 1fr 1fr 1fr}.lp2-mx-y,.lp2-mx-n{width:22px;height:22px;font-size:13px}
 .lp2-steps-row{grid-template-columns:1fr!important}.lp2-counter{grid-template-columns:repeat(2,minmax(0,1fr))!important}
}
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
  const inner = <RichTxt v={p.text || ''} />;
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
      return <Tag style={{ margin: 0, fontSize: `var(--fs, ${dflt})`, fontWeight: w.style.weight || 800, lineHeight: w.style.lineHeight || 1.25 }}><Rich text={p.text || ''} /></Tag>;
    }
    case 'text':
      return <RichTxt as="p" v={p.text || ''} style={{ margin: 0, fontSize: 'var(--fs, clamp(16px,2.6cqw,19px))', lineHeight: w.style.lineHeight || 1.7 }} />;
    case 'image': {
      const src = p.src || '';
      if (!src) return <div style={{ aspectRatio: `var(--ratio, ${p.ratio || '4/3'})`, background: '#0001', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0007', fontSize: 14, borderRadius: 12 }}>Choose an image</div>;
      const zoom = p.zoom && !!ctx.openLightbox;
      return <img src={src} alt={p.alt || ''} loading={p.eager ? 'eager' : 'lazy'} className={zoom ? 'lp2-zoomable' : undefined} onClick={zoom ? () => ctx.openLightbox!([src], 0) : undefined} style={{ width: '100%', height: 'auto', aspectRatio: `var(--ratio, ${p.ratio || 'auto'})`, objectFit: p.fit || 'cover', borderRadius: 'inherit' }} />;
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
    case 'checkout':
      if (!ctx.checkout) return <div id="order" style={{ padding: 28, border: '2px dashed #2563eb88', borderRadius: 16, textAlign: 'center', color: t.text, background: t.surface }}><strong>Order form</strong><br /><span style={{ opacity: .7, fontSize: 14 }}>The real order form appears here on the live page.</span></div>;
      return <>{ctx.checkout(w)}</>;
    default:
      return <div className="lp2-placeholder">{w.type} (coming soon)</div>;
  }
}

function ColumnView({ col, ctx }: { col: SectionColumn; ctx: SectionRenderCtx }) {
  const colCss = sectionStyleCss(col.style, ctx.theme);
  const justify = col.valign === 'center' ? 'center' : col.valign === 'end' ? 'flex-end' : 'flex-start';
  return (
    <div className={`lp2-col ${fx(col.style)}`} data-anim={col.style.anim} data-id={col.id}
      style={{ gridColumn: `span ${col.span}`, justifyContent: justify, gap: 14, position: 'relative', ...colCss }}>
      {col.widgets.map((w) => <WidgetBox key={w.id} w={w} ctx={ctx} />)}
    </div>
  );
}

function WidgetBox({ w, ctx }: { w: SectionWidget; ctx: SectionRenderCtx }) {
  const css = sectionStyleCss(w.style, ctx.theme);
  const inline = w.type === 'button' || w.type === 'badge' || (w.type === 'image' && !!w.style.maxW);
  return (
    <div data-id={w.id} className={fx(w.style)} data-anim={w.style.anim}
      style={{ position: 'relative', ...css, ...(inline ? { display: 'flex', justifyContent: 'var(--jc, center)' } : {}) }}>
      <WidgetView w={w} ctx={ctx} />
    </div>
  );
}

function SectionView({ s, ctx }: { s: Section; ctx: SectionRenderCtx }) {
  const img = s.style.bgImage;
  const blur = !!(img && s.style.bgBlur);
  const css = sectionStyleCss({ ...s.style, maxW: undefined, bgImage: blur ? undefined : img, ...(blur ? { gradA: undefined, gradB: undefined } : {}) }, ctx.theme);
  return (
    <section data-id={s.id} className={fx(s.style)} data-anim={s.style.anim} style={{ position: 'relative', ...css, ...(blur ? { overflow: 'hidden', isolation: 'isolate' } : {}) }}>
      {blur && <div aria-hidden style={{ position: 'absolute', inset: -24, zIndex: 0, backgroundImage: `url("${img}")`, backgroundSize: 'cover', backgroundPosition: 'center 58%', transform: 'scale(1.06)', opacity: .24, filter: `blur(${s.style.bgBlur}px)`, pointerEvents: 'none' }} />}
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
}

/** Draws a v2 (section-model) page. Public-page rendering only -- no edit hooks (selection,
 *  drag/drop, inline-editable text) yet; that's the editor-canvas slice, built on top of this. */
export default function SectionPageRenderer({ content, checkout, products, comboPrice, width }: SectionPageRendererProps) {
  const t = content.theme;
  const vt = useMemo<SectionTheme>(() => ({ ...t, bg: 'var(--lp-bg)', surface: 'var(--lp-surface)', text: 'var(--lp-text)', muted: 'var(--lp-muted)', accent: 'var(--lp-accent)', accentText: 'var(--lp-accentText)', deep: 'var(--lp-deep)' }), [t]);
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const openLightbox = (images: string[], index: number) => setLightbox({ images, index });
  const ctx = useMemo<SectionRenderCtx>(() => ({ theme: vt, checkout, products, comboPrice, openLightbox }), [vt, checkout, products, comboPrice]);
  const rules = useMemo(() => sectionDeviceRules(content, vt), [content, vt]);
  const faces = useMemo(() => sectionFontFaces(sectionUsedFonts(content)), [content]);
  const vars: Record<string, string> = { '--lp-bg': t.bg, '--lp-surface': t.surface, '--lp-text': t.text, '--lp-muted': t.muted, '--lp-accent': t.accent, '--lp-accentText': t.accentText, '--lp-deep': t.deep };
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-anim]'));
    if (typeof IntersectionObserver === 'undefined') { targets.forEach((el) => el.classList.add('lp2-in')); return; }
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('lp2-in'); io.unobserve(en.target); } }), { threshold: 0.12 });
    targets.forEach((el) => { if (!el.classList.contains('lp2-in')) io.observe(el); });
    return () => io.disconnect();
  }, [content]);
  const page = content.pageStyle ? sectionStyleCss(content.pageStyle, vt) : {};
  return (
    <div ref={rootRef} className="lp2-root" style={{ ...vars, background: t.bg, ...page, color: t.text, fontFamily: SECTION_FONT_STACKS[t.font], width: width || '100%', maxWidth: '100%' } as CSSProperties}>
      <style>{faces}{CSS}{rules}</style>
      {content.sections.map((s) => <SectionView key={s.id} s={s} ctx={ctx} />)}
      {lightbox && <Lightbox images={lightbox.images} index={lightbox.index} onClose={() => setLightbox(null)} />}
    </div>
  );
}
