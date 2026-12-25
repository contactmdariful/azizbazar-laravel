// Public renderer for the Section/Column(12-grid)/Widget model (sectionModel.ts, sectionOps.ts),
// ported from Zabely's `frontend/src/components/landing/v2/Render.tsx` (read-only reference repo).
//
// SCOPE OF THIS SLICE: structural rendering (section -> 12-col grid of columns -> widgets),
// per-device (desktop/tablet/mobile) style overrides via @container queries, entrance animations
// and hover/loop effects, and the widget types simple enough to need no further product/content
// wiring: heading, text, image, button, spacer, divider, plus a `checkout` render-prop slot (same
// pattern Zabely uses: the host page supplies its own real order-form component). Every other
// WidgetType (price, countdown, faq, gallery, reviews, tabs, popup, matrix, cards, ...) renders as
// a small labelled placeholder for now -- Zabely's own renderer for the full set is ~1300 lines of
// bespoke, richly-styled components per type (frontend/src/components/landing/v2/Render.tsx in the
// reference repo), and porting all of them with real fidelity is its own multi-slice effort, not
// something to rush through in one pass. This file, like sectionModel.ts/sectionOps.ts before it,
// is NOT wired into the live public page or the admin builder yet.
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Section, SectionColumn, SectionWidget, SectionTheme, SectionStyle, SectionPageContent } from './sectionModel';
import { SECTION_FONT_STACKS, sectionFontFaces, sectionUsedFonts } from './sectionFonts';

export interface SectionRenderCtx { theme: SectionTheme; checkout?: (w: SectionWidget) => ReactNode }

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
`;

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
      return src
        ? <img src={src} alt={p.alt || ''} loading={p.eager ? 'eager' : 'lazy'} style={{ width: '100%', height: 'auto', aspectRatio: `var(--ratio, ${p.ratio || 'auto'})`, objectFit: p.fit || 'cover', borderRadius: 'inherit' }} />
        : <div style={{ aspectRatio: `var(--ratio, ${p.ratio || '4/3'})`, background: '#0001', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0007', fontSize: 14, borderRadius: 12 }}>Choose an image</div>;
    }
    case 'button': return <Btn w={w} ctx={ctx} />;
    case 'spacer': return <div style={{ height: p.h ?? 32 }} aria-hidden />;
    case 'divider':
      return <hr style={{ border: 0, borderTop: `${p.thickness || 2}px ${p.line || 'solid'} ${tokenColor(p.color || 'muted', t)}`, opacity: p.color ? 1 : .4, margin: 0 }} />;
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
  width?: number;
}

/** Draws a v2 (section-model) page. Public-page rendering only -- no edit hooks (selection,
 *  drag/drop, inline-editable text) yet; that's the editor-canvas slice, built on top of this. */
export default function SectionPageRenderer({ content, checkout, width }: SectionPageRendererProps) {
  const t = content.theme;
  const vt = useMemo<SectionTheme>(() => ({ ...t, bg: 'var(--lp-bg)', surface: 'var(--lp-surface)', text: 'var(--lp-text)', muted: 'var(--lp-muted)', accent: 'var(--lp-accent)', accentText: 'var(--lp-accentText)', deep: 'var(--lp-deep)' }), [t]);
  const ctx = useMemo<SectionRenderCtx>(() => ({ theme: vt, checkout }), [vt, checkout]);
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
    </div>
  );
}
