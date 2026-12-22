import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Block, BlockStyle } from './types';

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

function styleToCss(s: BlockStyle = {}): string {
  const out: string[] = [];
  if (s.color) out.push(`color:${s.color}`);
  if (s.background) out.push(`background:${s.background}`);
  if (s.fontSize) out.push(`font-size:clamp(${Math.max(12, s.fontSize - 6)}px,${(s.fontSize / 16).toFixed(2)}vw,${s.fontSize}px)`);
  if (s.fontWeight) out.push(`font-weight:${s.fontWeight}`);
  if (s.textAlign) out.push(`text-align:${s.textAlign}`);
  if (s.paddingY != null) out.push(`padding-top:${s.paddingY}px;padding-bottom:${s.paddingY}px`);
  if (s.paddingX != null) out.push(`padding-left:${s.paddingX}px;padding-right:${s.paddingX}px`);
  if (s.maxWidth) out.push(`max-width:${s.maxWidth}px;margin-left:auto;margin-right:auto`);
  if (s.borderRadius != null) out.push(`border-radius:${s.borderRadius}px`);
  return out.join(';');
}

/** One <style> block per landing-page block: mobile-first base, desktop override at >=860px — the
 *  breakpoint pattern established in the approved archetype mockups. */
function BlockStyleTag({ id, style }: { id: string; style: Block['style'] }) {
  const css = `#lpblk-${id}{${styleToCss(style.base)}} ${style.desktop ? `@media(min-width:860px){#lpblk-${id}{${styleToCss(style.desktop)}}}` : ''}`;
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
  return (
    <div className="mx-auto max-w-xl space-y-3 text-left">
      {items.map((it, i) => (
        <div key={i} className="rounded-lg border p-3">
          <p className="font-semibold">{it.q}</p>
          <p className="mt-1 text-sm text-muted-foreground">{it.a}</p>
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
      const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action: 'checkout', slug, customer_name: name, customer_phone: phone, customer_address: address, shipping_zone: zone } });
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

export function LandingPageRenderer({ tree, products, comboPrice, slug }: { tree: Block[]; products: LpProduct[]; comboPrice?: number | null; slug: string }) {
  const blocks = useMemo(() => tree || [], [tree]);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      {blocks.map((b) => (
        <div key={b.id} id={`lpblk-${b.id}`}>
          <BlockStyleTag id={b.id} style={b.style} />
          {b.type === 'hero' && <HeroBlock props={b.props} />}
          {b.type === 'text' && <TextBlock props={b.props} />}
          {b.type === 'image' && <ImageBlock props={b.props} />}
          {b.type === 'button' && <ButtonBlock props={b.props} />}
          {b.type === 'countdown' && <CountdownBlock props={b.props} />}
          {b.type === 'price' && <PriceBlock props={b.props} products={products} comboPrice={comboPrice} />}
          {b.type === 'testimonial' && <TestimonialBlock props={b.props} />}
          {b.type === 'faq' && <FaqBlock props={b.props} />}
          {b.type === 'trustbadges' && <TrustBadgesBlock props={b.props} />}
          {b.type === 'productcard' && <ProductCardBlock products={products} />}
          {b.type === 'orderform' && <OrderFormBlock slug={slug} products={products} comboPrice={comboPrice} />}
          {b.type === 'spacer' && <div style={{ height: Number(b.props.height) || 24 }} />}
        </div>
      ))}
    </div>
  );
}
