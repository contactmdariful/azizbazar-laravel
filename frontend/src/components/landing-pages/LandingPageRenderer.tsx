import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Block, BlockStyle, LandingPageTheme } from './types';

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
function BlockStyleTag({ id, style, theme, extraBase, extraDesktop }: { id: string; style: Block['style']; theme?: LandingPageTheme; extraBase?: string; extraDesktop?: string }) {
  const css = [
    `#lpblk-${id}{${styleToCss(style.base, theme)}${extraBase ? ';' + extraBase : ''}}`,
    style.tablet ? `@media(min-width:640px) and (max-width:859px){#lpblk-${id}{${styleToCss(style.tablet, theme)}}}` : '',
    (style.desktop || extraDesktop) ? `@media(min-width:860px){#lpblk-${id}{${styleToCss(style.desktop, theme)}${extraDesktop ? ';' + extraDesktop : ''}}}` : '',
  ].join(' ');
  return <style>{css}</style>;
}

function money(n: number) {
  return `৳${Math.round(n).toLocaleString()}`;
}

function HeroBlock({ props }: { props: any }) {
  return (
    <div className="flex flex-col items-center gap-3 py-2">
      {props.eyebrow && <span className="text-xs font-semibold uppercase tracking-wide text-primary">{props.eyebrow}</span>}
      {props.imageUrl && <img src={props.imageUrl} alt="" className="max-h-72 w-auto rounded-lg object-contain" />}
      <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{props.heading}</h1>
      {props.subheading && <p className="max-w-xl text-base text-muted-foreground">{props.subheading}</p>}
      {props.ctaText && <a href={props.ctaHref || '#order'} className="mt-2 inline-block rounded-md bg-primary px-6 py-3 font-semibold text-primary-foreground">{props.ctaText}</a>}
    </div>
  );
}

function TextBlock({ props }: { props: any }) {
  return <div className="space-y-2 text-base leading-relaxed">{String(props.text || '').split('\n').filter(Boolean).map((line: string, i: number) => <p key={i}>{line}</p>)}</div>;
}

function ImageBlock({ props }: { props: any }) {
  if (!props.url) return null;
  return <img src={props.url} alt={props.alt || ''} className="mx-auto max-w-full rounded-lg" />;
}

function ButtonBlock({ props }: { props: any }) {
  return <a href={props.href || '#order'} className="inline-block rounded-md bg-primary px-6 py-3 font-semibold text-primary-foreground">{props.text}</a>;
}

function CountdownBlock({ props }: { props: any }) {
  const [left, setLeft] = useState(() => (Number(props.minutes) || 30) * 60);
  useEffect(() => { const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000); return () => clearInterval(t); }, []);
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

function PriceBlock({ props, products, comboPrice }: { props: any; products: LpProduct[]; comboPrice?: number | null }) {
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
      {savings > 0 && <span className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-700">{props.savingsLabel || 'আপনি বাঁচাচ্ছেন'} {money(savings)}</span>}
    </div>
  );
}

function TestimonialBlock({ props }: { props: any }) {
  return (
    <div className="mx-auto max-w-sm rounded-lg border bg-card p-4 text-center shadow-sm">
      <div className="mb-1 text-amber-500">{'★'.repeat(Math.min(5, Number(props.rating) || 5))}</div>
      <p className="italic text-muted-foreground">"{props.quote}"</p>
      <p className="mt-2 text-sm font-semibold">— {props.name}</p>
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

function OrderFormBlock({ slug, products, comboPrice }: { slug: string; products: LpProduct[]; comboPrice?: number | null }) {
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [address, setAddress] = useState('');
  const [zone, setZone] = useState<'inside_dhaka' | 'outside_dhaka'>('inside_dhaka');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const sum = products.reduce((a, p) => a + (p.effective_price ?? p.price) * p.quantity, 0);
  const subtotal = comboPrice ?? sum;
  const shipping = ZONES[zone] ?? 60;
  const total = subtotal + shipping;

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
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="আপনার নাম" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="ফোন নম্বর (01XXXXXXXXX)" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <textarea className="w-full rounded-md border px-3 py-2 text-sm" placeholder="সম্পূর্ণ ঠিকানা" value={address} onChange={(e) => setAddress(e.target.value)} rows={2} />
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

function GalleryBlock({ props }: { props: any }) {
  const images: string[] = Array.isArray(props.images) ? props.images.filter(Boolean) : [];
  const [active, setActive] = useState(0);
  if (!images.length) return null;
  return (
    <div className="mx-auto w-full max-w-md">
      <img src={images[active]} alt="" className="aspect-square w-full rounded-lg object-cover" />
      {images.length > 1 && (
        <div className="mt-2 flex justify-center gap-2">
          {images.map((img, i) => (
            <button key={i} type="button" onClick={() => setActive(i)} className={`h-14 w-14 shrink-0 overflow-hidden rounded border-2 ${active === i ? 'border-primary' : 'border-transparent'}`}>
              <img src={img} alt="" className="h-full w-full object-cover" />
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
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const fb = url.includes('facebook.com');
  if (fb) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=0`;
  return url; // direct mp4 or already-embeddable URL
}

function VideoBlock({ props }: { props: any }) {
  const embed = videoEmbedUrl(props.url);
  if (!embed) return null;
  const isDirect = /\.(mp4|webm|ogg)(\?.*)?$/i.test(props.url || '');
  return (
    <div className="mx-auto w-full max-w-xl overflow-hidden rounded-lg" style={{ aspectRatio: (props.ratio || '16:9').replace(':', '/') }}>
      {isDirect
        ? <video src={embed} controls className="h-full w-full object-cover" />
        : <iframe src={embed} className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen title="video" />}
    </div>
  );
}

function IconBoxBlock({ props }: { props: any }) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <span className="text-3xl">{props.icon || '✓'}</span>
      <p className="font-bold">{props.heading}</p>
      {props.text && <p className="text-sm text-muted-foreground">{props.text}</p>}
    </div>
  );
}

function StatsBlock({ props }: { props: any }) {
  const items: Array<{ label: string; value: number; suffix?: string }> = Array.isArray(props.items) ? props.items : [];
  const [shown, setShown] = useState(() => items.map(() => 0));
  useEffect(() => {
    const targets = items.map((it) => Number(it.value) || 0);
    const steps = 30; let i = 0;
    const t = setInterval(() => {
      i += 1;
      setShown(targets.map((v) => Math.round((v * i) / steps)));
      if (i >= steps) clearInterval(t);
    }, 30);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);
  return (
    <div className="flex flex-wrap justify-center gap-6">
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

function SocialProofBarBlock({ props }: { props: any }) {
  const items: string[] = Array.isArray(props.items) ? props.items : [];
  return (
    <div className="text-center">
      {props.label && <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{props.label}</p>}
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

function StickyCtaBlock({ props }: { props: any }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 p-3 shadow-[0_-2px_10px_rgba(0,0,0,0.08)] backdrop-blur sm:hidden">
      <a href={props.href || '#order'} className="block w-full rounded-md bg-primary py-3 text-center font-bold text-primary-foreground">{props.text || 'এখনই অর্ডার করুন'}</a>
    </div>
  );
}

function BadgeBlock({ props }: { props: any }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">
      {props.icon && <span>{props.icon}</span>}
      {props.text || 'ব্যাজ'}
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

function StatGaugeBlock({ props }: { props: any }) {
  const target = Math.max(0, Math.min(100, Number(props.value) || 0));
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const steps = 30; let i = 0;
    const t = setInterval(() => { i += 1; setShown(Math.round((target * i) / steps)); if (i >= steps) clearInterval(t); }, 25);
    return () => clearInterval(t);
  }, [target]);
  const deg = Math.round((shown / 100) * 360);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative flex h-32 w-32 items-center justify-center rounded-full" style={{ background: `conic-gradient(hsl(var(--primary)) ${deg}deg, hsl(var(--muted)) ${deg}deg)` }}>
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-background">
          <span className="text-2xl font-extrabold tabular-nums">{shown}{props.suffix ?? '%'}</span>
        </div>
      </div>
      {props.label && <p className="text-sm font-medium text-muted-foreground">{props.label}</p>}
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
}

/** Site-wide sticky order bar (every page, phones only) — set once in Settings & AI rather than
 *  added block-by-block; the existing `stickycta` block type above stays available for anyone who
 *  wants a custom one on a specific page instead. */
function GlobalStickyBar({ text, price }: { text: string; price: number | null }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t bg-background/95 p-3 shadow-[0_-2px_10px_rgba(0,0,0,0.08)] backdrop-blur sm:hidden">
      {price != null && <span className="shrink-0 text-lg font-extrabold text-primary">{money(price)}</span>}
      <a href="#order" className="flex-1 rounded-md bg-primary py-2.5 text-center font-bold text-primary-foreground">{text}</a>
    </div>
  );
}

/** Floating WhatsApp/Call buttons — site-wide, configured once in Settings & AI. */
function FloatingContactButtons({ g }: { g: LpGlobalSettings }) {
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

// ---- Tree rendering (recursive — columns/tabs nest child blocks) ---------

interface RenderCtx { products: LpProduct[]; comboPrice?: number | null; slug: string; theme?: LandingPageTheme }

function ColumnsBlock({ props, ctx }: { props: any; ctx: RenderCtx }) {
  const cols: Array<{ blocks: Block[] }> = Array.isArray(props.columns) ? props.columns : [];
  const count = Number(props.count) || cols.length || 2;
  const gridId = `cols-${Math.random().toString(36).slice(2, 8)}`;
  return (
    <div id={gridId} className="grid grid-cols-1 gap-4">
      <style>{`@media(min-width:860px){#${gridId}{grid-template-columns:repeat(${Math.min(4, Math.max(1, count))},1fr)}}`}</style>
      {cols.map((c, i) => (
        <div key={i} className="flex flex-col gap-3">
          {(c.blocks || []).map((b) => <BlockNode key={b.id} block={b} ctx={ctx} />)}
        </div>
      ))}
    </div>
  );
}

function TabsBlock({ props, ctx }: { props: any; ctx: RenderCtx }) {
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
      </div>
    </div>
  );
}

function BlockNode({ block: b, ctx }: { block: Block; ctx: RenderCtx }) {
  return (
    <div id={`lpblk-${b.id}`}>
      <BlockStyleTag id={b.id} style={b.style} theme={ctx.theme} />
      {b.type === 'hero' && <HeroBlock props={b.props} />}
      {b.type === 'text' && <TextBlock props={b.props} />}
      {b.type === 'image' && <ImageBlock props={b.props} />}
      {b.type === 'button' && <ButtonBlock props={b.props} />}
      {b.type === 'countdown' && <CountdownBlock props={b.props} />}
      {b.type === 'price' && <PriceBlock props={b.props} products={ctx.products} comboPrice={ctx.comboPrice} />}
      {b.type === 'testimonial' && <TestimonialBlock props={b.props} />}
      {b.type === 'faq' && <FaqBlock props={b.props} />}
      {b.type === 'trustbadges' && <TrustBadgesBlock props={b.props} />}
      {b.type === 'productcard' && <ProductCardBlock products={ctx.products} />}
      {b.type === 'orderform' && <OrderFormBlock slug={ctx.slug} products={ctx.products} comboPrice={ctx.comboPrice} />}
      {b.type === 'spacer' && <div style={{ height: Number(b.props.height) || 24 }} />}
      {b.type === 'divider' && <DividerBlock props={b.props} />}
      {b.type === 'gallery' && <GalleryBlock props={b.props} />}
      {b.type === 'video' && <VideoBlock props={b.props} />}
      {b.type === 'iconbox' && <IconBoxBlock props={b.props} />}
      {b.type === 'stats' && <StatsBlock props={b.props} />}
      {b.type === 'testimonialcarousel' && <TestimonialCarouselBlock props={b.props} />}
      {b.type === 'socialproofbar' && <SocialProofBarBlock props={b.props} />}
      {b.type === 'sharebar' && <ShareBarBlock props={b.props} />}
      {b.type === 'pricingtable' && <PricingTableBlock props={b.props} />}
      {b.type === 'stickycta' && <StickyCtaBlock props={b.props} />}
      {b.type === 'columns' && <ColumnsBlock props={b.props} ctx={ctx} />}
      {b.type === 'tabs' && <TabsBlock props={b.props} ctx={ctx} />}
      {b.type === 'badge' && <BadgeBlock props={b.props} />}
      {b.type === 'beforeafter' && <BeforeAfterBlock props={b.props} />}
      {b.type === 'statgauge' && <StatGaugeBlock props={b.props} />}
      {b.type === 'problemsolution' && <ProblemSolutionBlock props={b.props} />}
      {b.type === 'numberedfeatures' && <NumberedFeaturesBlock props={b.props} />}
      {b.type === 'comparisontable' && <ComparisonTableBlock props={b.props} />}
    </div>
  );
}

export function LandingPageRenderer({ tree, products, comboPrice, slug, global, theme }: { tree: Block[]; products: LpProduct[]; comboPrice?: number | null; slug: string; global?: LpGlobalSettings; theme?: LandingPageTheme }) {
  const blocks = useMemo(() => tree || [], [tree]);
  const ctx: RenderCtx = { products, comboPrice, slug, theme };
  const sum = products.reduce((a, p) => a + (p.effective_price ?? p.price) * p.quantity, 0);
  const price = comboPrice ?? (products.length ? sum : null);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      {blocks.map((b) => <BlockNode key={b.id} block={b} ctx={ctx} />)}
      {global?.sticky_bar_enabled && <GlobalStickyBar text={global.sticky_bar_text} price={price} />}
      {global && <FloatingContactButtons g={global} />}
    </div>
  );
}
