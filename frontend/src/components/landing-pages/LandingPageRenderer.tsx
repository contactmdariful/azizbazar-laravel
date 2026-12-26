import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type DragEvent as ReactDragEvent } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { trackMetaEvent } from '@/lib/metaPixel';
import type { Block, BlockStyle, LandingPageTheme } from './types';
import { flattenTree } from './blockTree';
import { ensureLpFontsLoaded } from './lpFonts';

// ---- Phase 3 (spec-driven completion, ধাপ ৩ — renderer): edit-mode hooks ------------------
//
// LandingPageRenderer is -- and has been since the builder's "Live preview" panel was added --
// the SAME component the public /lp/:slug page renders (see LandingPagePublic.tsx and
// LandingPageBuilder.tsx's DevicePreviewFrame usage). What was missing, per the spec, was this
// renderer itself exposing edit affordances (select / inline-edit-by-typing / duplicate-move-
// delete / drag-and-drop) so a host component can let the admin click and type directly on the
// rendered page instead of only on a separate side-panel form. `edit` is entirely optional and
// additive: every prop here is undefined on the public page and on any existing caller, so public
// rendering is byte-for-byte unchanged. Hooked up to LandingPageBuilder's admin canvas is Phase 5's
// job (deliberately NOT done in this pass -- see the Phase 3 report for why).
export interface LandingPageEditHooks {
  selectedId: string | null;
  /** Pass null to deselect (e.g. a click on empty canvas background). */
  onSelect: (id: string | null) => void;
  onAction: (id: string, action: 'duplicate' | 'delete' | 'moveUp' | 'moveDown') => void;
  /** Called on blur of an inline-editable text field -- `field` is the block's props key that was edited. */
  onTextChange: (id: string, field: string, value: string) => void;
  dragId: string | null;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  /** Phase 5: true while ANY drag is in progress, including a new block type dragged in from the
   *  Add-block palette (which has no block id yet, so isn't reflected by `dragId` alone) -- used
   *  only to decide whether to visually highlight drop targets like ContainerDropEnd below. */
  dragActive?: boolean;
  /** Drop the currently-dragged block so it lands immediately before `targetId`, at whatever
   *  container `targetId` itself lives in (top-level or nested) -- the host resolves this against
   *  its own tree, this renderer only reports the gesture. */
  onDropBefore: (targetId: string) => void;
  /** Phase 5: drop the currently-dragged block (or dragged-in new type) at the END of a specific
   *  column/tab's own block list -- needed because an empty column, or a drop past its last block,
   *  has no existing block id for onDropBefore to target. Optional/additive: columns and tabs
   *  render no end-of-list drop target at all when this is omitted, so any other host of this
   *  renderer (there is currently only the one) keeps working unchanged. */
  onDropAtEnd?: (containerId: string, key: 'columns' | 'tabs', index: number) => void;
}

/** Scroll-triggered entrance animation + prefers-reduced-motion, shared by every block. Fires once,
 *  the first time the block's wrapper scrolls into view, then disconnects its observer. When the
 *  visitor's OS/browser requests reduced motion, or no `anim` is set, the block is simply always
 *  "in view" (shown immediately, no animation) -- this hook never hides content from anyone. */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', onChange); else mq.addListener?.(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange); else mq.removeListener?.(onChange);
    };
  }, []);
  return reduced;
}

const ANIM_TRANSFORM: Record<NonNullable<BlockStyle['anim']>, string> = {
  fade: 'none', up: 'translateY(18px)', down: 'translateY(-18px)', left: 'translateX(18px)', right: 'translateX(-18px)', zoom: 'scale(.92)',
};

/** Wraps a block's rendered content with its entrance-animation inline styles. No-op (renders
 *  children untouched, no extra DOM wrapper needed beyond what the caller already provides via
 *  `style`/`onRef`) when `anim` is unset. */
function useEntranceAnim(anim: BlockStyle['anim'], dur = 500, delay = 0) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [inView, setInView] = useState(!anim || reduced);
  useEffect(() => {
    if (!anim || reduced) { setInView(true); return; }
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const obs = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) { setInView(true); obs.disconnect(); } }, { threshold: 0.15 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [anim, reduced]);
  const style: CSSProperties = anim && !reduced ? {
    opacity: inView ? 1 : 0,
    transform: inView ? 'none' : ANIM_TRANSFORM[anim],
    transition: `opacity ${dur}ms ease ${delay}ms, transform ${dur}ms ease ${delay}ms`,
  } : {};
  return { ref, style };
}

/** True once the returned ref's element has scrolled into view at least once (stays true
 *  afterwards). Used by the count-up widgets (Stats/StatGauge) so they animate on scroll like the
 *  spec's "counter" widget, instead of always counting up immediately on mount regardless of
 *  whether the visitor has scrolled anywhere near them yet. */
function useInViewOnce<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const obs = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) { setInView(true); obs.disconnect(); } }, { threshold: 0.3 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return { ref, inView };
}

/** A span/heading/paragraph that becomes directly click-and-type editable when `onChange` is given
 *  (editor mode) -- otherwise renders as plain, inert text (public mode). Commits on blur rather
 *  than per-keystroke, so a value update flowing back down from the host's own state never fights
 *  with an in-progress edit or moves the caret. */
// Bug fix (reported vs. Zabely: clicking a composite block's own inline text -- e.g. Hero banner's
// heading -- only placed the text cursor; it never opened the floating toolbar + Settings panel
// the way clicking the block's background/padding did, even though both are the same block).
// Root cause: EditableText's onClick called `e.stopPropagation()` only, so the click never reached
// BlockNode's wrapper onClick (which is what calls `edit.onSelect(b.id)`) -- stopping the bubble
// without taking over the job it was stopping. Zabely's own equivalent widget text element (its
// Heading widget, `Render.tsx`) calls `ctx.edit!.onSelect(w.id)` itself before stopPropagation, so
// clicking the text always selects the widget too. EditableText is shared by every composite block
// (Hero, Text, Button, Price's savings label, Testimonial, etc.), so rather than threading an
// `onSelect` prop through every one of those component signatures, BlockNode provides the current
// block's select callback via context and EditableText reads it here -- same effect as Zabely's
// per-widget onSelect call, without changing every block renderer's signature.
const BlockSelectContext = createContext<(() => void) | undefined>(undefined);

function EditableText({ value, onChange, as: Tag = 'span', className, placeholder }: { value: string; onChange?: (v: string) => void; as?: any; className?: string; placeholder?: string }) {
  const selectBlock = useContext(BlockSelectContext);
  if (!onChange) return <Tag className={className}>{value || placeholder}</Tag>;
  return (
    <Tag
      className={className}
      contentEditable
      suppressContentEditableWarning
      data-lp-editable="true"
      onClick={(e: any) => { selectBlock?.(); e.stopPropagation(); }}
      onBlur={(e: any) => onChange(e.currentTarget.textContent ?? '')}
    >{value || placeholder}</Tag>
  );
}

export interface LpProduct {
  id: string;
  name_en: string;
  slug: string;
  price: number;
  compare_price?: number | null;
  quantity: number;
  display_price?: number | null;
  effective_price?: number;
  image_url?: string | null;
}

// Resolves a colour field that may hold a literal value or a `token:<key>` theme reference (see
// the BlockStyle doc comment in types.ts). No theme, or an unset/blank token value, resolves to
// undefined (nothing is emitted) rather than crashing or printing the literal string "token:...".
function resolveColor(v: string | undefined, theme?: LandingPageTheme): string | undefined {
  if (!v) return undefined;
  if (v.startsWith('token:')) return theme?.[v.slice(6) as keyof LandingPageTheme] || undefined;
  return v;
}

export function styleToCss(s: BlockStyle = {}, theme?: LandingPageTheme): string {
  const out: string[] = [];
  const color = resolveColor(s.color, theme);
  const background = resolveColor(s.background, theme);
  const borderColor = resolveColor(s.borderColor, theme);
  if (color) out.push(`color:${color}`);
  if (s.backgroundImage) {
    out.push(`background-image:${s.backgroundOverlay ? `linear-gradient(${s.backgroundOverlay},${s.backgroundOverlay}),` : ''}url('${s.backgroundImage}')`);
    out.push('background-size:cover', 'background-position:center');
  } else if (background) out.push(`background:${background}`);
  if (s.fontSize) out.push(`font-size:clamp(${Math.max(12, s.fontSize - 6)}px,${(s.fontSize / 16).toFixed(2)}vw,${s.fontSize}px)`);
  if (s.fontWeight) out.push(`font-weight:${s.fontWeight}`);
  if (s.fontFamily) out.push(`font-family:${s.fontFamily}`);
  if (s.textAlign) out.push(`text-align:${s.textAlign}`);
  if (s.paddingY != null) out.push(`padding-top:${s.paddingY}px;padding-bottom:${s.paddingY}px`);
  if (s.paddingX != null) out.push(`padding-left:${s.paddingX}px;padding-right:${s.paddingX}px`);
  if (s.marginY != null) out.push(`margin-top:${s.marginY}px;margin-bottom:${s.marginY}px`);
  if (s.marginX != null) out.push(`margin-left:${s.marginX}px;margin-right:${s.marginX}px`);
  if (s.maxWidth) out.push(`max-width:${s.maxWidth}px`, s.marginX == null ? 'margin-left:auto;margin-right:auto' : '');
  if (s.borderRadius != null) out.push(`border-radius:${s.borderRadius}px`);
  if (s.borderWidth != null) out.push(`border-width:${s.borderWidth}px`, `border-style:solid`, `border-color:${borderColor || '#e5e7eb'}`);
  if (s.boxShadow && s.boxShadow !== 'none') {
    const shadows: Record<string, string> = {
      sm: '0 1px 2px rgba(0,0,0,.06)',
      md: '0 4px 10px rgba(0,0,0,.10)',
      lg: '0 12px 28px rgba(0,0,0,.16)',
    };
    out.push(`box-shadow:${shadows[s.boxShadow]}`);
  }
  if (s.opacity != null) out.push(`opacity:${Math.max(0, Math.min(100, s.opacity)) / 100}`);
  return out.join(';');
}

/** One <style> block per landing-page block: mobile-first base, an optional tablet-only override
 *  (640-859px), and desktop override at >=860px — the original two-level pattern (base/desktop)
 *  is unchanged so pages saved before "tablet" existed keep rendering identically; tablet is a
 *  purely additive third level. Also accepts extra raw CSS (base/desktop) for blocks that need
 *  something styleToCss doesn't cover, e.g. grid-template-columns. */
// Hover lift/scale/glow and background-parallax are both scoped to `(hover:hover) and
// (pointer:fine)` -- real mouse/trackpad devices only -- so neither ever produces a "stuck" hover
// state on a tap, and `background-attachment:fixed` (which touch browsers render unreliably) never
// reaches a phone. Read only from the base style (not per-breakpoint) -- these are enhancement-only
// fields, not something that needs a separate mobile/tablet/desktop value.
function extraRulesFor(id: string, base: BlockStyle = {}): string {
  const sel = `#lpblk-${id}`;
  const out: string[] = [];
  if (base.hoverEffect) {
    const effect: Record<NonNullable<BlockStyle['hoverEffect']>, string> = {
      lift: `${sel}:hover{transform:translateY(-4px);box-shadow:0 12px 24px rgba(0,0,0,.12)}`,
      scale: `${sel}:hover{transform:scale(1.03)}`,
      glow: `${sel}:hover{filter:drop-shadow(0 0 10px rgba(99,102,241,.55))}`,
    };
    out.push(`@media (hover:hover) and (pointer:fine){${sel}{transition:transform .25s ease,box-shadow .25s ease,filter .25s ease}${effect[base.hoverEffect]}}`);
  }
  if (base.parallax && base.backgroundImage) out.push(`@media (hover:hover) and (pointer:fine){${sel}{background-attachment:fixed}}`);
  return out.join(' ');
}

function BlockStyleTag({ id, style, theme, extraBase, extraDesktop }: { id: string; style: Block['style']; theme?: LandingPageTheme; extraBase?: string; extraDesktop?: string }) {
  const css = [
    `#lpblk-${id}{${styleToCss(style.base, theme)}${extraBase ? ';' + extraBase : ''}}`,
    style.tablet ? `@media(min-width:640px) and (max-width:859px){#lpblk-${id}{${styleToCss(style.tablet, theme)}}}` : '',
    (style.desktop || extraDesktop) ? `@media(min-width:860px){#lpblk-${id}{${styleToCss(style.desktop, theme)}${extraDesktop ? ';' + extraDesktop : ''}}}` : '',
    extraRulesFor(id, style.base),
  ].join(' ');
  return <style>{css}</style>;
}

// Exported so the Section-model renderer (components/lp/Render.tsx) can reuse the same formatting.
export function money(n: number) {
  return `৳${Math.round(n).toLocaleString()}`;
}

type OnEdit = (field: string, value: string) => void;

function HeroBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  return (
    <div className="flex flex-col items-center gap-3 py-2">
      {(props.eyebrow || onEdit) && <EditableText as="span" className="text-xs font-semibold uppercase tracking-wide text-primary" value={props.eyebrow} placeholder="Eyebrow" onChange={onEdit && ((v) => onEdit('eyebrow', v))} />}
      {props.imageUrl && <img src={props.imageUrl} alt="" className="max-h-72 w-auto rounded-lg object-contain" />}
      <EditableText as="h1" className="text-2xl font-bold leading-tight sm:text-3xl" value={props.heading} placeholder="Heading" onChange={onEdit && ((v) => onEdit('heading', v))} />
      {(props.subheading || onEdit) && <EditableText as="p" className="max-w-xl text-base text-muted-foreground" value={props.subheading} placeholder="Subheading" onChange={onEdit && ((v) => onEdit('subheading', v))} />}
      {(props.ctaText || onEdit) && <a href={props.ctaHref || '#order'} className="mt-2 inline-block rounded-md bg-primary px-6 py-3 font-semibold text-primary-foreground">
        <EditableText value={props.ctaText} placeholder="CTA text" onChange={onEdit && ((v) => onEdit('ctaText', v))} />
      </a>}
    </div>
  );
}

function TextBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  if (onEdit) return <EditableText as="div" className="whitespace-pre-wrap text-base leading-relaxed" value={props.text} placeholder="এখানে আপনার লেখা যোগ করুন।" onChange={(v) => onEdit('text', v)} />;
  return <div className="space-y-2 text-base leading-relaxed">{String(props.text || '').split('\n').filter(Boolean).map((line: string, i: number) => <p key={i}>{line}</p>)}</div>;
}

function ImageBlock({ props, onOpenLightbox }: { props: any; onOpenLightbox?: (images: string[], index: number) => void }) {
  if (!props.url) return null;
  return <img src={props.url} alt={props.alt || ''} loading="lazy" className={`mx-auto max-w-full rounded-lg ${onOpenLightbox ? 'cursor-zoom-in' : ''}`} onClick={onOpenLightbox ? (e) => { e.stopPropagation(); onOpenLightbox([props.url], 0); } : undefined} />;
}

function ButtonBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  return <a href={props.href || '#order'} className="inline-block rounded-md bg-primary px-6 py-3 font-semibold text-primary-foreground">
    <EditableText value={props.text} placeholder="Button text" onChange={onEdit && ((v) => onEdit('text', v))} />
  </a>;
}

/** Resolves the countdown's deadline. `mode: 'session'` (or no `mode` at all -- every countdown
 *  block saved before this change) keeps the original per-visitor "minutes from page load" timer
 *  unchanged, so an existing published page never visibly changes. New blocks default to `mode:
 *  'daily'` (same clock-time deadline for every visitor, resets every day) or can be set to `mode:
 *  'deadline'` (one fixed absolute date/time for everyone) -- neither is a fake per-visitor timer. */
function countdownSecondsLeft(props: any): number {
  const now = Date.now();
  if (props.mode === 'deadline' && props.deadlineAt) {
    const end = new Date(props.deadlineAt).getTime();
    return Number.isFinite(end) ? Math.max(0, Math.round((end - now) / 1000)) : 0;
  }
  if (props.mode === 'daily') {
    const d = new Date(now);
    d.setHours(Number(props.dailyEndHour ?? 23), Number(props.dailyEndMinute ?? 59), 59, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return Math.max(0, Math.round((d.getTime() - now) / 1000));
  }
  // mode: 'session' (or unset) -- legacy per-visitor behaviour, unchanged.
  return (Number(props.minutes) || 30) * 60;
}

function CountdownBlock({ props }: { props: any }) {
  const [left, setLeft] = useState(() => countdownSecondsLeft(props));
  useEffect(() => {
    const isWallClock = props.mode === 'daily' || props.mode === 'deadline';
    if (isWallClock) {
      // Re-derive from the real clock every tick rather than just decrementing a local counter, so
      // the same deadline is correct for every visitor regardless of when their tab happened to load.
      const t = setInterval(() => setLeft(countdownSecondsLeft(props)), 1000);
      return () => clearInterval(t);
    }
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.mode, props.deadlineAt, props.dailyEndHour, props.dailyEndMinute]);
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  const toBn = (n: number) => n.toString().padStart(2, '0').replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
  return (
    <div className="flex flex-col items-center gap-2">
      {props.label && <p className="text-sm font-medium">{props.label}</p>}
      <div className="flex gap-2 font-mono text-xl font-bold tabular-nums">
        <span className="rounded bg-foreground/10 px-3 py-1">{toBn(h)}</span>:<span className="rounded bg-foreground/10 px-3 py-1">{toBn(m)}</span>:<span className="rounded bg-foreground/10 px-3 py-1">{toBn(s)}</span>
      </div>
    </div>
  );
}

function PriceBlock({ props, products, comboPrice, onEdit }: { props: any; products: LpProduct[]; comboPrice?: number | null; onEdit?: OnEdit }) {
  const sum = products.reduce((a, p) => a + (p.effective_price ?? p.price) * p.quantity, 0);
  const sale = props.salePrice ?? comboPrice ?? sum;
  const original = props.originalPrice ?? (products.length ? products.reduce((a, p) => a + (p.compare_price || p.price) * p.quantity, 0) : null);
  const savings = original && original > sale ? original - sale : 0;
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex items-baseline gap-3">
        {original && original > sale && <span className="text-lg text-muted-foreground line-through">{money(original)}</span>}
        <span className="text-3xl font-extrabold text-primary">{money(sale)}</span>
      </div>
      {(savings > 0 || onEdit) && <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-700">
        <EditableText value={props.savingsLabel} placeholder="আপনি বাঁচাচ্ছেন" onChange={onEdit && ((v) => onEdit('savingsLabel', v))} /> {money(savings)}
      </span>}
    </div>
  );
}

function TestimonialBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  return (
    <div className="mx-auto max-w-sm rounded-lg border bg-card p-4 text-center shadow-sm">
      <div className="mb-1 text-amber-500">{'★'.repeat(Math.min(5, Number(props.rating) || 5))}</div>
      <p className="italic text-muted-foreground">"<EditableText value={props.quote} placeholder="Quote" onChange={onEdit && ((v) => onEdit('quote', v))} />"</p>
      <p className="mt-2 text-sm font-semibold">— <EditableText value={props.name} placeholder="Name" onChange={onEdit && ((v) => onEdit('name', v))} /></p>
    </div>
  );
}

function FaqBlock({ props }: { props: any }) {
  const items: Array<{ q: string; a: string }> = Array.isArray(props.items) ? props.items : [];
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="mx-auto max-w-xl space-y-3 text-left">
      {items.map((it, i) => (
        <div key={i} className="rounded-lg border p-3">
          <button type="button" className="flex w-full items-center justify-between gap-2 text-left font-semibold" onClick={() => setOpen(open === i ? null : i)}>
            <span>{it.q}</span><span className="shrink-0 text-muted-foreground">{open === i ? '−' : '+'}</span>
          </button>
          {open === i && <p className="mt-1 text-sm text-muted-foreground">{it.a}</p>}
        </div>
      ))}
    </div>
  );
}

function TrustBadgesBlock({ props }: { props: any }) {
  const items: string[] = Array.isArray(props.items) ? props.items : [];
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm font-medium text-muted-foreground">
      {items.map((t, i) => <span key={i} className="flex items-center gap-1">✓ {t}</span>)}
    </div>
  );
}

function ProductCardBlock({ products }: { products: LpProduct[] }) {
  if (!products.length) return null;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {products.map((p) => (
        <div key={p.id} className="flex items-center gap-3 rounded-lg border bg-card p-3">
          {p.image_url && <img src={p.image_url} alt={p.name_en} className="h-16 w-16 shrink-0 rounded object-cover" />}
          <div className="min-w-0 text-left">
            <p className="truncate font-semibold">{p.name_en}</p>
            <p className="text-sm text-muted-foreground">পরিমাণ: {p.quantity} × {money(p.effective_price ?? p.price)}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

const ZONES: Record<string, number> = { inside_dhaka: 60, outside_dhaka: 120 };

// Exported (Zabely parity, ধাপ ৩২+ custom-HTML mode): the public custom-HTML page renders this
// same, fully-functional order form below the admin's pasted HTML -- same checkout/pixel/pricing
// logic the normal block-tree 'orderform' block uses, never a second, divergent implementation.
export function OrderFormBlock({ slug, products, comboPrice, autoPixelEvents }: { slug: string; products: LpProduct[]; comboPrice?: number | null; autoPixelEvents?: boolean }) {
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [address, setAddress] = useState('');
  const [zone, setZone] = useState<'inside_dhaka' | 'outside_dhaka'>('inside_dhaka');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const checkoutFired = useRef(false);

  const sum = products.reduce((a, p) => a + (p.effective_price ?? p.price) * p.quantity, 0);
  const subtotal = comboPrice ?? sum;
  const shipping = ZONES[zone] ?? 60;
  const total = subtotal + shipping;

  // Phase 4: InitiateCheckout fires once, on the visitor's first interaction with any order-form
  // field -- matching the existing CheckoutModal/Checkout.tsx pattern (trackMetaEvent call + a
  // "fired" guard) used by the regular storefront checkout, not a new tracking path.
  const onFirstInteraction = () => {
    if (!autoPixelEvents || checkoutFired.current) return;
    checkoutFired.current = true;
    void trackMetaEvent('InitiateCheckout', {
      content_ids: products.map((p) => p.id),
      content_type: 'product',
      value: total,
      currency: 'BDT',
      num_items: products.reduce((a, p) => a + p.quantity, 0) || 1,
    });
  };

  const submit = async () => {
    setResult(null);
    if (!name.trim() || !address.trim()) { setResult({ ok: false, message: 'নাম এবং ঠিকানা দিন' }); return; }
    if (!/^01\d{9}$/.test(phone.replace(/\D/g, ''))) { setResult({ ok: false, message: 'সঠিক ১১ ডিজিটের ফোন নম্বর দিন' }); return; }
    setSubmitting(true);
    try {
      const ab = new URLSearchParams(window.location.search).get('ab') || undefined;
      const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action: 'checkout', slug, ab, customer_name: name, customer_phone: phone, customer_address: address, shipping_zone: zone } });
      if (error) throw error;
      if (data?.success === false || data?.error) { setResult({ ok: false, message: data.error || 'অর্ডার করা যায়নি' }); return; }
      setResult({ ok: true, message: `ধন্যবাদ! আপনার অর্ডার নম্বর ${data.order_number}` });
      setName(''); setPhone(''); setAddress('');
    } catch (e: any) {
      setResult({ ok: false, message: e?.message || 'অর্ডার করা যায়নি, আবার চেষ্টা করুন' });
    } finally { setSubmitting(false); }
  };

  return (
    <div id="order" className="mx-auto w-full max-w-md rounded-xl border bg-card p-4 text-left shadow-sm sm:p-5">
      <h3 className="mb-3 text-center text-lg font-bold">অর্ডার করুন</h3>
      <div className="mb-4 space-y-1.5 rounded-lg bg-muted/40 p-3 text-sm">
        {products.map((p) => (
          <div key={p.id} className="flex justify-between"><span className="truncate pr-2">{p.name_en} × {p.quantity}</span><span className="shrink-0">{money((p.effective_price ?? p.price) * p.quantity)}</span></div>
        ))}
        <div className="flex justify-between border-t pt-1.5"><span>সাবটোটাল</span><span>{money(subtotal)}</span></div>
        <div className="flex justify-between"><span>ডেলিভারি চার্জ</span><span>{money(shipping)}</span></div>
        <div className="flex justify-between border-t pt-1.5 text-base font-bold"><span>মোট</span><span>{money(total)}</span></div>
      </div>
      <div className="space-y-2.5">
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="আপনার নাম" value={name} onFocus={onFirstInteraction} onChange={(e) => setName(e.target.value)} />
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="ফোন নম্বর (01XXXXXXXXX)" value={phone} onFocus={onFirstInteraction} onChange={(e) => setPhone(e.target.value)} />
        <textarea className="w-full rounded-md border px-3 py-2 text-sm" placeholder="সম্পূর্ণ ঠিকানা" value={address} onFocus={onFirstInteraction} onChange={(e) => setAddress(e.target.value)} rows={2} />
        <div className="flex gap-2">
          <button type="button" onClick={() => setZone('inside_dhaka')} className={`flex-1 rounded-md border px-3 py-2 text-sm font-medium ${zone === 'inside_dhaka' ? 'border-primary bg-primary/10 text-primary' : ''}`}>ঢাকার ভিতরে (৳{ZONES.inside_dhaka})</button>
          <button type="button" onClick={() => setZone('outside_dhaka')} className={`flex-1 rounded-md border px-3 py-2 text-sm font-medium ${zone === 'outside_dhaka' ? 'border-primary bg-primary/10 text-primary' : ''}`}>ঢাকার বাইরে (৳{ZONES.outside_dhaka})</button>
        </div>
        <button type="button" disabled={submitting} onClick={submit} className="w-full rounded-md bg-primary py-3 font-bold text-primary-foreground disabled:opacity-60">{submitting ? '...' : 'অর্ডার কনফার্ম করুন'}</button>
        {result && <p className={`text-center text-sm font-medium ${result.ok ? 'text-emerald-600' : 'text-destructive'}`}>{result.message}</p>}
      </div>
    </div>
  );
}

// ---- Sub-phase 2 widgets --------------------------------------------------

function DividerBlock({ props }: { props: any }) {
  const widthPct = Number(props.widthPct) || 100;
  return <hr style={{ width: `${widthPct}%`, borderTopWidth: Number(props.thickness) || 1 }} className="mx-auto border-border" />;
}

function GalleryBlock({ props, onOpenLightbox }: { props: any; onOpenLightbox?: (images: string[], index: number) => void }) {
  const images: string[] = Array.isArray(props.images) ? props.images.filter(Boolean) : [];
  const [active, setActive] = useState(0);
  if (!images.length) return null;
  return (
    <div className="mx-auto w-full max-w-md">
      <img
        src={images[active]} alt="" loading="lazy"
        className={`aspect-square w-full rounded-lg object-cover ${onOpenLightbox ? 'cursor-zoom-in' : ''}`}
        onClick={onOpenLightbox ? (e) => { e.stopPropagation(); onOpenLightbox(images, active); } : undefined}
      />
      {images.length > 1 && (
        <div className="mt-2 flex justify-center gap-2">
          {images.map((img, i) => (
            <button key={i} type="button" onClick={(e) => { e.stopPropagation(); setActive(i); }} className={`h-14 w-14 shrink-0 overflow-hidden rounded border-2 ${active === i ? 'border-primary' : 'border-transparent'}`}>
              <img src={img} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function videoEmbedUrl(url: string): string | null {
  if (!url) return null;
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
  // youtube-nocookie.com -- the privacy-enhanced embed domain -- per the spec, so the embed itself
  // doesn't set a YouTube cookie until the visitor actually presses play inside the iframe.
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const fb = url.includes('facebook.com');
  if (fb) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=0`;
  return url; // direct mp4 or already-embeddable URL
}

function youtubeThumb(url: string): string | null {
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/);
  return yt ? `https://img.youtube.com/vi/${yt[1]}/hqdefault.jpg` : null;
}

/** Deferred video: shows a poster + play button (the spec's "vreviews" pattern, applied to every
 *  video embed rather than a separate widget type) and only mounts the real <video>/<iframe> -- the
 *  thing that actually costs bytes and a network round-trip -- after the visitor taps play. */
function VideoBlock({ props }: { props: any }) {
  const embed = videoEmbedUrl(props.url);
  const [playing, setPlaying] = useState(false);
  if (!embed) return null;
  const isDirect = /\.(mp4|webm|ogg)(\?.*)?$/i.test(props.url || '');
  const poster = youtubeThumb(props.url || '');
  return (
    <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-lg bg-black/5" style={{ aspectRatio: (props.ratio || '16:9').replace(':', '/') }}>
      {playing ? (
        isDirect
          ? <video src={embed} controls autoPlay preload="metadata" className="h-full w-full object-cover" />
          : <iframe src={`${embed}${embed.includes('?') ? '&' : '?'}autoplay=1`} className="h-full w-full" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen title="video" />
      ) : (
        <button type="button" onClick={(e) => { e.stopPropagation(); setPlaying(true); }} className="group absolute inset-0 flex items-center justify-center" aria-label="ভিডিও চালান">
          {poster && <img src={poster} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
          <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-2xl shadow-lg transition group-hover:scale-105">▶</span>
        </button>
      )}
    </div>
  );
}

function IconBoxBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <span className="text-3xl">{props.icon || '✓'}</span>
      <p className="font-bold"><EditableText value={props.heading} placeholder="Heading" onChange={onEdit && ((v) => onEdit('heading', v))} /></p>
      {(props.text || onEdit) && <p className="text-sm text-muted-foreground"><EditableText value={props.text} placeholder="Text" onChange={onEdit && ((v) => onEdit('text', v))} /></p>}
    </div>
  );
}

function StatsBlock({ props }: { props: any }) {
  const items: Array<{ label: string; value: number; suffix?: string }> = Array.isArray(props.items) ? props.items : [];
  const [shown, setShown] = useState(() => items.map(() => 0));
  const { ref, inView } = useInViewOnce<HTMLDivElement>();
  useEffect(() => {
    if (!inView) return;
    const targets = items.map((it) => Number(it.value) || 0);
    const steps = 30; let i = 0;
    const t = setInterval(() => {
      i += 1;
      setShown(targets.map((v) => Math.round((v * i) / steps)));
      if (i >= steps) clearInterval(t);
    }, 30);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, JSON.stringify(items)]);
  return (
    <div ref={ref} className="flex flex-wrap justify-center gap-6">
      {items.map((it, i) => (
        <div key={i} className="text-center">
          <p className="text-2xl font-extrabold text-primary tabular-nums">{(shown[i] ?? 0).toLocaleString()}{it.suffix || ''}</p>
          <p className="text-xs text-muted-foreground">{it.label}</p>
        </div>
      ))}
    </div>
  );
}

function TestimonialCarouselBlock({ props }: { props: any }) {
  const items: Array<{ name: string; quote: string; rating?: number }> = Array.isArray(props.items) ? props.items : [];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % items.length), 4500);
    return () => clearInterval(t);
  }, [items.length]);
  if (!items.length) return null;
  const cur = items[i % items.length];
  return (
    <div className="mx-auto max-w-sm text-center">
      <div className="rounded-lg border bg-card p-4 shadow-sm">
        <div className="mb-1 text-amber-500">{'★'.repeat(Math.min(5, Number(cur.rating) || 5))}</div>
        <p className="italic text-muted-foreground">"{cur.quote}"</p>
        <p className="mt-2 text-sm font-semibold">— {cur.name}</p>
      </div>
      {items.length > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {items.map((_, idx) => <span key={idx} className={`h-1.5 w-1.5 rounded-full ${idx === i ? 'bg-primary' : 'bg-foreground/20'}`} />)}
        </div>
      )}
    </div>
  );
}

function SocialProofBarBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  const items: string[] = Array.isArray(props.items) ? props.items : [];
  return (
    <div className="text-center">
      {(props.label || onEdit) && <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground"><EditableText value={props.label} placeholder="Label" onChange={onEdit && ((v) => onEdit('label', v))} /></p>}
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-semibold text-muted-foreground/80">
        {items.map((t, i) => <span key={i}>{t}</span>)}
      </div>
    </div>
  );
}

const SHARE_ICON: Record<string, string> = { facebook: '📘', whatsapp: '💬', messenger: '✈️' };
function ShareBarBlock({ props }: { props: any }) {
  const platforms: string[] = Array.isArray(props.platforms) ? props.platforms : [];
  return (
    <div className="flex flex-col items-center gap-2">
      {props.label && <p className="text-sm font-medium">{props.label}</p>}
      <div className="flex gap-3">
        {platforms.map((p, i) => <span key={i} className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground/10 text-lg">{SHARE_ICON[p] || '🔗'}</span>)}
      </div>
    </div>
  );
}

function PricingTableBlock({ props }: { props: any }) {
  const tiers: Array<{ name: string; price: number; features: string[]; highlighted?: boolean }> = Array.isArray(props.tiers) ? props.tiers : [];
  return (
    <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
      {tiers.map((t, i) => (
        <div key={i} className={`rounded-xl border p-4 text-center ${t.highlighted ? 'border-primary shadow-md ring-1 ring-primary' : ''}`}>
          {t.highlighted && <span className="mb-1 inline-block rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">জনপ্রিয়</span>}
          <p className="font-bold">{t.name}</p>
          <p className="my-1 text-2xl font-extrabold text-primary">{money(Number(t.price) || 0)}</p>
          <ul className="mt-2 space-y-1 text-left text-sm text-muted-foreground">
            {(t.features || []).map((f, j) => <li key={j}>✓ {f}</li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

function StickyCtaBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 p-3 shadow-[0_-2px_10px_rgba(0,0,0,0.08)] backdrop-blur sm:hidden">
      <a href={props.href || '#order'} className="block w-full rounded-md bg-primary py-3 text-center font-bold text-primary-foreground">
        <EditableText value={props.text} placeholder="এখনই অর্ডার করুন" onChange={onEdit && ((v) => onEdit('text', v))} />
      </a>
    </div>
  );
}

function BadgeBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">
      {props.icon && <span>{props.icon}</span>}
      <EditableText value={props.text} placeholder="ব্যাজ" onChange={onEdit && ((v) => onEdit('text', v))} />
    </span>
  );
}

function BeforeAfterBlock({ props }: { props: any }) {
  const [pos, setPos] = useState(50);
  if (!props.beforeUrl && !props.afterUrl) return null;
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="relative aspect-square select-none overflow-hidden rounded-xl border bg-muted">
        {props.beforeUrl && <img src={props.beforeUrl} alt={props.beforeLabel || 'আগে'} className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
        {props.afterUrl && (
          <div className="absolute inset-0 overflow-hidden" style={{ width: `${pos}%` }}>
            <img src={props.afterUrl} alt={props.afterLabel || 'পরে'} className="h-full object-cover" style={{ width: `${100 / (pos / 100 || 1)}%`, maxWidth: 'none' }} draggable={false} />
          </div>
        )}
        <div className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }}>
          <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-xs shadow">↔</div>
        </div>
        <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{props.beforeLabel || 'আগে'}</span>
        <span className="absolute bottom-2 right-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{props.afterLabel || 'পরে'}</span>
      </div>
      <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="mt-3 w-full" aria-label="before/after slider" />
    </div>
  );
}

function StatGaugeBlock({ props, onEdit }: { props: any; onEdit?: OnEdit }) {
  const target = Math.max(0, Math.min(100, Number(props.value) || 0));
  const [shown, setShown] = useState(0);
  const { ref, inView } = useInViewOnce<HTMLDivElement>();
  useEffect(() => {
    if (!inView) return;
    const steps = 30; let i = 0;
    const t = setInterval(() => { i += 1; setShown(Math.round((target * i) / steps)); if (i >= steps) clearInterval(t); }, 25);
    return () => clearInterval(t);
  }, [inView, target]);
  const deg = Math.round((shown / 100) * 360);
  return (
    <div ref={ref} className="flex flex-col items-center gap-2">
      <div className="relative flex h-32 w-32 items-center justify-center rounded-full" style={{ background: `conic-gradient(hsl(var(--primary)) ${deg}deg, hsl(var(--muted)) ${deg}deg)` }}>
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-background">
          <span className="text-2xl font-extrabold tabular-nums">{shown}{props.suffix ?? '%'}</span>
        </div>
      </div>
      <EditableText as="p" className="text-sm font-medium text-muted-foreground" value={props.label || ''} onChange={onEdit && ((v) => onEdit('label', v))} />
    </div>
  );
}

function PopupOfferBlock({ props }: { props: any }) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const trigger = props.trigger || 'delay';
  useEffect(() => {
    try {
      const key = 'lp_popup_seen';
      if (sessionStorage.getItem(key)) { setDismissed(true); return; }
    } catch { /* storage unavailable — fall back to showing once per mount */ }
    if (trigger === 'delay') {
      const t = setTimeout(() => setOpen(true), Math.max(1, Number(props.delaySec) || 8) * 1000);
      return () => clearTimeout(t);
    }
    if (trigger === 'scroll') {
      const pct = Math.max(1, Math.min(100, Number(props.scrollPct) || 60));
      const onScroll = () => {
        const h = document.documentElement;
        const scrolled = ((h.scrollTop || document.body.scrollTop) / ((h.scrollHeight || document.body.scrollHeight) - h.clientHeight || 1)) * 100;
        if (scrolled >= pct) { setOpen(true); window.removeEventListener('scroll', onScroll); }
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      return () => window.removeEventListener('scroll', onScroll);
    }
    if (trigger === 'exit') {
      const onLeave = (e: MouseEvent) => { if (e.clientY <= 0) { setOpen(true); document.removeEventListener('mouseleave', onLeave); } };
      document.addEventListener('mouseleave', onLeave);
      return () => document.removeEventListener('mouseleave', onLeave);
    }
  }, [trigger, props.delaySec, props.scrollPct]);
  const close = () => {
    setOpen(false);
    try { sessionStorage.setItem('lp_popup_seen', '1'); } catch { /* ignore */ }
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  if (dismissed || !open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={close} role="dialog" aria-modal="true">
      <div className="relative w-full max-w-sm rounded-xl bg-background p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={close} aria-label="Close" className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">✕</button>
        <h3 className="text-xl font-extrabold">{props.heading || 'বিশেষ অফার!'}</h3>
        {props.text && <p className="mt-2 text-sm text-muted-foreground">{props.text}</p>}
        <a href="#order" onClick={close} className="mt-4 inline-block w-full rounded-md bg-primary py-2.5 font-bold text-primary-foreground">{props.ctaText || 'অর্ডার করুন'}</a>
      </div>
    </div>
  );
}

function ProblemSolutionBlock({ props }: { props: any }) {
  return (
    <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-center">
        <span className="text-3xl">{props.problemIcon || '😩'}</span>
        <p className="mt-2 font-bold text-destructive">{props.problemHeading || 'সমস্যা'}</p>
        <p className="mt-1 text-sm text-muted-foreground">{props.problemText}</p>
      </div>
      <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-center">
        <span className="text-3xl">{props.solutionIcon || '✅'}</span>
        <p className="mt-2 font-bold text-primary">{props.solutionHeading || 'সমাধান'}</p>
        <p className="mt-1 text-sm text-muted-foreground">{props.solutionText}</p>
      </div>
    </div>
  );
}

function NumberedFeaturesBlock({ props }: { props: any }) {
  const items: Array<{ number: string; category?: string; heading: string; text?: string }> = Array.isArray(props.items) ? props.items : [];
  return (
    <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((it, i) => (
        <div key={i} className="rounded-lg border p-4">
          <p className="text-3xl font-extrabold text-primary/30">{it.number}</p>
          {it.category && <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{it.category}</p>}
          <p className="mt-1 font-bold">{it.heading}</p>
          {it.text && <p className="mt-1 text-sm text-muted-foreground">{it.text}</p>}
        </div>
      ))}
    </div>
  );
}

function ComparisonTableBlock({ props }: { props: any }) {
  const columns: string[] = Array.isArray(props.columns) ? props.columns : [];
  const rows: Array<{ label: string; values: boolean[] }> = Array.isArray(props.rows) ? props.rows : [];
  if (!columns.length || !rows.length) return null;
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[320px] text-sm">
        <thead>
          <tr className="border-b">
            <th className="p-2 text-left" />
            {columns.map((c, i) => <th key={i} className={`p-2 text-center font-bold ${i === 0 ? 'text-primary' : 'text-muted-foreground'}`}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              <td className="p-2 text-left font-medium">{r.label}</td>
              {(r.values || []).map((v, j) => (
                <td key={j} className="p-2 text-center">{v ? <span className="text-primary">✓</span> : <span className="text-muted-foreground/50">✕</span>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface LpGlobalSettings {
  sticky_bar_enabled: boolean; sticky_bar_text: string;
  whatsapp_number: string; whatsapp_message: string; call_number: string;
  show_contact_phone: boolean; show_contact_desktop: boolean;
  /** Phase 4: ViewContent (on load) / InitiateCheckout (on first order-form interaction), via the
   *  existing Meta Pixel/CAPI helper (lib/metaPixel.ts) -- never fired in editor mode (see `edit`
   *  below), since that would pollute real ad analytics with the admin's own edits. */
  auto_pixel_events?: boolean;
}

/** Site-wide sticky order bar (every page, phones only) — set once in Settings & AI rather than
 *  added block-by-block; the existing `stickycta` block type above stays available for anyone who
 *  wants a custom one on a specific page instead. */
export function GlobalStickyBar({ text, price }: { text: string; price: number | null }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t bg-background/95 p-3 shadow-[0_-2px_10px_rgba(0,0,0,0.08)] backdrop-blur sm:hidden">
      {price != null && <span className="shrink-0 text-lg font-extrabold text-primary">{money(price)}</span>}
      <a href="#order" className="flex-1 rounded-md bg-primary py-2.5 text-center font-bold text-primary-foreground">{text}</a>
    </div>
  );
}

/** Floating WhatsApp/Call buttons — site-wide, configured once in Settings & AI. */
export function FloatingContactButtons({ g }: { g: LpGlobalSettings }) {
  const wa = g.whatsapp_number ? `https://wa.me/${g.whatsapp_number}${g.whatsapp_message ? `?text=${encodeURIComponent(g.whatsapp_message)}` : ''}` : null;
  const call = g.call_number ? `tel:${g.call_number}` : null;
  if (!wa && !call) return null;
  const vis = `${g.show_contact_phone ? 'flex' : 'hidden'} ${g.show_contact_desktop ? 'sm:flex' : 'sm:hidden'}`;
  return (
    <div className={`fixed bottom-20 right-4 z-40 ${vis} flex-col gap-2 sm:bottom-6`}>
      {wa && (
        <a href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-xl text-white shadow-lg">💬</a>
      )}
      {call && (
        <a href={call} aria-label="Call" className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-xl text-primary-foreground shadow-lg">📞</a>
      )}
    </div>
  );
}

/** Full-screen image lightbox — arrows, swipe (via drag), Esc, "1/N" counter. Opened by any
 *  ImageBlock/GalleryBlock via ctx.onOpenLightbox; shared by both admin preview and public page.
 *  Exported so the Section-model renderer (components/lp/Render.tsx) can reuse it instead of
 *  duplicating it. */
export function Lightbox({ images, index, onClose }: { images: string[]; index: number; onClose: () => void }) {
  const [i, setI] = useState(index);
  const touchX = useRef<number | null>(null);
  useEffect(() => setI(index), [index]);
  const prev = () => setI((v) => (v - 1 + images.length) % images.length);
  const next = () => setI((v) => (v + 1) % images.length);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images.length]);
  if (!images.length) return null;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4"
      role="dialog" aria-modal="true" onClick={onClose}
      onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
        if (dx > 40) prev(); else if (dx < -40) next();
        touchX.current = null;
      }}
    >
      <button type="button" aria-label="Close" onClick={onClose} className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20">✕</button>
      {images.length > 1 && (
        <button type="button" aria-label="Previous" onClick={(e) => { e.stopPropagation(); prev(); }} className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20 sm:left-4">‹</button>
      )}
      <img src={images[i]} alt="" className="max-h-[85vh] max-w-full select-none rounded object-contain" onClick={(e) => e.stopPropagation()} draggable={false} />
      {images.length > 1 && (
        <button type="button" aria-label="Next" onClick={(e) => { e.stopPropagation(); next(); }} className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20 sm:right-4">›</button>
      )}
      {images.length > 1 && (
        <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-xs text-white">{i + 1}/{images.length}</span>
      )}
    </div>
  );
}

// ---- Tree rendering (recursive — columns/tabs nest child blocks) ---------

interface RenderCtx {
  products: LpProduct[]; comboPrice?: number | null; slug: string; theme?: LandingPageTheme;
  edit?: LandingPageEditHooks;
  onOpenLightbox?: (images: string[], index: number) => void;
  /** Phase 4: whether OrderFormBlock should fire InitiateCheckout on first interaction. */
  autoPixelEvents?: boolean;
}

/** Shown only in edit mode, at the end of a column's/tab's own block list (and as the sole drop
 *  target when that list is empty) -- lets the admin drag a new or existing block to the end of
 *  that specific container without needing an existing block there to drop "before". */
function ContainerDropEnd({ containerId, dropKey, index, edit }: { containerId: string; dropKey: 'columns' | 'tabs'; index: number; edit: LandingPageEditHooks }) {
  if (!edit.onDropAtEnd) return null;
  const active = !!edit.dragId || !!edit.dragActive;
  return (
    <div
      data-lp-drop-end="true"
      onDragOver={(e) => { if (active) e.preventDefault(); }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); edit.onDropAtEnd!(containerId, dropKey, index); }}
      className={`rounded border border-dashed px-2 py-1.5 text-center text-[11px] text-muted-foreground ${active ? 'border-primary bg-primary/5' : ''}`}
    >
      + এখানে টেনে আনুন
    </div>
  );
}

function ColumnsBlock({ id, props, ctx }: { id: string; props: any; ctx: RenderCtx }) {
  const cols: Array<{ blocks: Block[] }> = Array.isArray(props.columns) ? props.columns : [];
  const count = Number(props.count) || cols.length || 2;
  const gridId = `cols-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <div id={gridId} className="grid grid-cols-1 gap-4">
      <style>{`@media(min-width:860px){#${gridId}{grid-template-columns:repeat(${Math.min(4, Math.max(1, count))},1fr)}}`}</style>
      {cols.map((c, i) => (
        <div key={i} className="flex flex-col gap-3">
          {(c.blocks || []).map((b) => <BlockNode key={b.id} block={b} ctx={ctx} />)}
          {ctx.edit && <ContainerDropEnd containerId={id} dropKey="columns" index={i} edit={ctx.edit} />}
        </div>
      ))}
    </div>
  );
}

function TabsBlock({ id, props, ctx }: { id: string; props: any; ctx: RenderCtx }) {
  const tabs: Array<{ label: string; blocks: Block[] }> = Array.isArray(props.tabs) ? props.tabs : [];
  const [active, setActive] = useState(0);
  if (!tabs.length) return null;
  return (
    <div className="mx-auto w-full max-w-xl text-left">
      <div className="mb-3 flex justify-center gap-2 border-b">
        {tabs.map((t, i) => (
          <button key={i} type="button" onClick={() => setActive(i)} className={`px-3 py-2 text-sm font-semibold ${active === i ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`}>{t.label}</button>
        ))}
      </div>
      <div className="flex flex-col gap-3">
        {(tabs[active]?.blocks || []).map((b) => <BlockNode key={b.id} block={b} ctx={ctx} />)}
        {ctx.edit && <ContainerDropEnd containerId={id} dropKey="tabs" index={active} edit={ctx.edit} />}
      </div>
    </div>
  );
}

/** Floating action toolbar shown on the selected block when edit hooks are present (admin canvas only). */
function BlockToolbar({ id, edit }: { id: string; edit: LandingPageEditHooks }) {
  return (
    <div
      className="absolute -top-3 right-1 z-10 flex items-center gap-0.5 rounded-md border bg-background px-1 py-0.5 shadow-sm"
      onClick={(e) => e.stopPropagation()}
      contentEditable={false}
    >
      <button type="button" title="Move up" onClick={() => edit.onAction(id, 'moveUp')} className="flex h-6 w-6 items-center justify-center rounded text-xs hover:bg-muted">↑</button>
      <button type="button" title="Move down" onClick={() => edit.onAction(id, 'moveDown')} className="flex h-6 w-6 items-center justify-center rounded text-xs hover:bg-muted">↓</button>
      <button type="button" title="Duplicate" onClick={() => edit.onAction(id, 'duplicate')} className="flex h-6 w-6 items-center justify-center rounded text-xs hover:bg-muted">⧉</button>
      <button type="button" title="Delete" onClick={() => edit.onAction(id, 'delete')} className="flex h-6 w-6 items-center justify-center rounded text-xs text-destructive hover:bg-destructive/10">🗑</button>
    </div>
  );
}

function BlockNode({ block: b, ctx }: { block: Block; ctx: RenderCtx }) {
  const edit = ctx.edit;
  const selected = edit?.selectedId === b.id;
  const dragging = edit?.dragId === b.id;
  const onEdit: OnEdit | undefined = edit ? (field, value) => edit.onTextChange(b.id, field, value) : undefined;
  const onOpenLightbox = ctx.onOpenLightbox;
  const { ref: animRef, style: animStyle } = useEntranceAnim(b.style?.base?.anim, b.style?.base?.animDur, b.style?.base?.animDelay);

  const wrapperProps = edit
    ? {
        onClick: (e: ReactMouseEvent) => { e.stopPropagation(); edit.onSelect(b.id); },
        draggable: true,
        onDragStart: (e: ReactDragEvent) => { e.stopPropagation(); edit.onDragStart(b.id); },
        onDragEnd: (e: ReactDragEvent) => { e.stopPropagation(); edit.onDragEnd(); },
        onDragOver: (e: ReactDragEvent) => { if ((edit.dragId && edit.dragId !== b.id) || edit.dragActive) e.preventDefault(); },
        onDrop: (e: ReactDragEvent) => { e.preventDefault(); e.stopPropagation(); edit.onDropBefore(b.id); },
      }
    : {};

  return (
    <div
      id={`lpblk-${b.id}`}
      ref={animRef}
      style={animStyle}
      className={[
        'relative',
        edit ? 'cursor-pointer rounded-sm' : '',
        selected ? 'outline outline-2 outline-offset-2 outline-primary' : '',
        dragging ? 'opacity-40' : '',
      ].filter(Boolean).join(' ')}
      {...wrapperProps}
    >
      <BlockStyleTag id={b.id} style={b.style} theme={ctx.theme} />
      {selected && edit && <BlockToolbar id={b.id} edit={edit} />}
      <BlockSelectContext.Provider value={edit ? () => edit.onSelect(b.id) : undefined}>
      {b.type === 'hero' && <HeroBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'text' && <TextBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'image' && <ImageBlock props={b.props} onOpenLightbox={onOpenLightbox} />}
      {b.type === 'button' && <ButtonBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'countdown' && <CountdownBlock props={b.props} />}
      {b.type === 'price' && <PriceBlock props={b.props} products={ctx.products} comboPrice={ctx.comboPrice} onEdit={onEdit} />}
      {b.type === 'testimonial' && <TestimonialBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'faq' && <FaqBlock props={b.props} />}
      {b.type === 'trustbadges' && <TrustBadgesBlock props={b.props} />}
      {b.type === 'productcard' && <ProductCardBlock products={ctx.products} />}
      {b.type === 'orderform' && <OrderFormBlock slug={ctx.slug} products={ctx.products} comboPrice={ctx.comboPrice} autoPixelEvents={ctx.autoPixelEvents} />}
      {b.type === 'spacer' && <div style={{ height: Number(b.props.height) || 24 }} />}
      {b.type === 'divider' && <DividerBlock props={b.props} />}
      {b.type === 'gallery' && <GalleryBlock props={b.props} onOpenLightbox={onOpenLightbox} />}
      {b.type === 'video' && <VideoBlock props={b.props} />}
      {b.type === 'iconbox' && <IconBoxBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'stats' && <StatsBlock props={b.props} />}
      {b.type === 'testimonialcarousel' && <TestimonialCarouselBlock props={b.props} />}
      {b.type === 'socialproofbar' && <SocialProofBarBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'sharebar' && <ShareBarBlock props={b.props} />}
      {b.type === 'pricingtable' && <PricingTableBlock props={b.props} />}
      {b.type === 'stickycta' && <StickyCtaBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'columns' && <ColumnsBlock id={b.id} props={b.props} ctx={ctx} />}
      {b.type === 'tabs' && <TabsBlock id={b.id} props={b.props} ctx={ctx} />}
      {b.type === 'badge' && <BadgeBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'beforeafter' && <BeforeAfterBlock props={b.props} />}
      {b.type === 'statgauge' && <StatGaugeBlock props={b.props} onEdit={onEdit} />}
      {b.type === 'problemsolution' && <ProblemSolutionBlock props={b.props} />}
      {b.type === 'numberedfeatures' && <NumberedFeaturesBlock props={b.props} />}
      {b.type === 'comparisontable' && <ComparisonTableBlock props={b.props} />}
      {b.type === 'popupoffer' && !edit && <PopupOfferBlock props={b.props} />}
      {b.type === 'popupoffer' && edit && (
        <div className="rounded-md border border-dashed p-3 text-center text-xs text-muted-foreground">
          পপ-আপ অফার (এডিটরে দেখা যায় না — পাবলিক পেজে {props_trigger_label(b.props)} ট্রিগার হবে)
        </div>
      )}
      </BlockSelectContext.Provider>
    </div>
  );
}

function props_trigger_label(props: any): string {
  if (props.trigger === 'scroll') return `স্ক্রল ${props.scrollPct || 60}%`;
  if (props.trigger === 'exit') return 'এক্সিট-ইনটেন্ট';
  return `${props.delaySec || 8} সেকেন্ড পর`;
}

export function LandingPageRenderer({ tree, products, comboPrice, slug, global, theme, edit }: { tree: Block[]; products: LpProduct[]; comboPrice?: number | null; slug: string; global?: LpGlobalSettings; theme?: LandingPageTheme; edit?: LandingPageEditHooks }) {
  const blocks = useMemo(() => tree || [], [tree]);
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);
  const onOpenLightbox = (images: string[], index: number) => setLightbox({ images, index });
  // Phase 4: `edit` is only ever set by the admin builder (see Phase 3's edit-hooks design) -- so
  // gating on `!edit` here is what keeps the admin's own clicks while building/previewing a page
  // from ever being counted as a real visitor's ViewContent/InitiateCheckout.
  const autoPixelEvents = !edit && !!global?.auto_pixel_events;
  const ctx: RenderCtx = { products, comboPrice, slug, theme, edit, onOpenLightbox, autoPixelEvents };
  const sum = products.reduce((a, p) => a + (p.effective_price ?? p.price) * p.quantity, 0);
  const price = comboPrice ?? (products.length ? sum : null);
  // Phase 6 (ধাপ ৬ — hosted Bangla fonts): load whichever hosted fonts this page actually
  // references -- the page-wide theme default plus every block's own override, at every
  // breakpoint, wherever it lives (flattenTree covers nested columns/tabs too) -- so a visitor
  // (and the admin builder's preview) always gets the real font instead of a silent system fallback.
  // Runs on both the public page and the builder preview since this is the one shared renderer.
  useEffect(() => {
    const flat = flattenTree(blocks);
    const stacks = [theme?.font, ...flat.flatMap((b) => [b.style?.base?.fontFamily, b.style?.tablet?.fontFamily, b.style?.desktop?.fontFamily])];
    ensureLpFontsLoaded(stacks);
  }, [blocks, theme?.font]);
  useEffect(() => {
    if (!autoPixelEvents || !products.length) return;
    void trackMetaEvent('ViewContent', {
      content_ids: products.map((p) => p.id),
      content_type: 'product',
      value: price ?? undefined,
      currency: 'BDT',
    });
    // Deliberately NOT depending on `products`/`price`: fire once per (slug, product set) mount,
    // not on every render where they get new array/number identities.
  }, [autoPixelEvents, slug]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div
      className="lp-root mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8"
      style={theme?.font ? { fontFamily: theme.font } : undefined}
      onClick={edit ? () => edit.onSelect(null) : undefined}
    >
      {blocks.map((b) => <BlockNode key={b.id} block={b} ctx={ctx} />)}
      {global?.sticky_bar_enabled && <GlobalStickyBar text={global.sticky_bar_text} price={price} />}
      {global && <FloatingContactButtons g={global} />}
      {lightbox && <Lightbox images={lightbox.images} index={lightbox.index} onClose={() => setLightbox(null)} />}
    </div>
  );
}
