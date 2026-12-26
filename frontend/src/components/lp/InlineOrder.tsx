import { useEffect, useMemo, useRef, useState } from 'react';
import { orderSourceColumns } from '@/lib/orderSource';
import { Banknote, Check, CheckCircle2, Minus, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { trackMetaEvent } from '@/lib/metaPixel';
import { functionError } from '@/lib/functionError';
import type { LandingTheme } from '@/lib/lp/model';
import { bnTaka } from '@/lib/lp/support';
import { DEFAULT_RATES, pageComparePrice, pagePrice, type AzizLpProduct, type ShippingRates } from '@/lib/lp/azizProduct';

/**
 * The order block inside a landing page, laid out like Zabely's: product line, quantity, colour/size, name and
 * mobile, address, delivery area, price summary, cash on delivery and one confirm button showing the total.
 * Orders go through Aziz Bazar's own landing checkout (LandingPages::checkout -> ManageResellers::placeOrder),
 * so reseller profit, stock and courier rules stay in one place. Colours follow the page theme (--lp-* vars).
 */
export interface OrderOpts { submitLabel?: string; showProduct?: boolean; showColors?: boolean; showQty?: boolean; fieldBg?: string; fieldBorder?: string; fieldRadius?: number; title?: string }

const MAX_QTY = 10;
const MUTED = (pct: number) => `color-mix(in srgb, var(--lp-muted) ${pct}%, transparent)`;
const ACCENT = (pct: number) => `color-mix(in srgb, var(--lp-accent) ${pct}%, transparent)`;

interface Props {
  products: AzizLpProduct[]; comboPrice?: number | null; slug: string; rates?: ShippingRates | null;
  theme?: LandingTheme; opts?: OrderOpts; autoPixelEvents?: boolean;
  /** In the editor: looks the same but never sends an order. */
  preview?: boolean;
}

const variantLabel = (v: { color: string | null; size: string | null }) => [v.color, v.size].filter(Boolean).join(' / ');

export default function InlineOrder({ products, comboPrice, slug, rates, theme, opts = {}, autoPixelEvents = true, preview }: Props) {
  const radius = theme?.radius ?? 14;
  const r = { ...DEFAULT_RATES, ...(rates || {}) };
  const [qty, setQty] = useState(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [zone, setZone] = useState<'inside_dhaka' | 'outside_dhaka'>('inside_dhaka');
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<string | null>(null);

  // Only variants with a colour or size name are a real choice; a product whose variants carry no name orders as before.
  const withVariants = useMemo(() => products
    .map((p) => ({ ...p, variants: (p.variants || []).filter((v) => v.color || v.size) }))
    .filter((p) => p.variants.length > 0), [products]);
  // Pre-select the first variant in stock, so the form is never blocked on a choice.
  useEffect(() => {
    setPicked((cur) => {
      const next = { ...cur };
      for (const p of withVariants) if (!next[p.id]) next[p.id] = (p.variants!.find((v) => v.stock > 0) || p.variants![0]).id;
      return next;
    });
  }, [withVariants]);

  const each = pagePrice(products, comboPrice);
  const regularEach = pageComparePrice(products, comboPrice);
  const subtotal = each * qty;
  const shipping = r[zone];
  const total = subtotal + shipping;
  const soldOut = withVariants.length > 0 && withVariants.every((p) => p.variants!.every((v) => v.stock <= 0));

  // AddToCart, then InitiateCheckout: once per visit, when an order button is pressed or the form is first touched.
  const started = useRef(false);
  const start = () => {
    if (preview || !autoPixelEvents || started.current || !products.length) return;
    started.current = true;
    const ids = products.map((p) => p.id);
    void trackMetaEvent('AddToCart', { content_ids: ids, content_type: 'product', value: subtotal, currency: 'BDT', num_items: qty });
    void trackMetaEvent('InitiateCheckout', { content_ids: ids, content_type: 'product', value: subtotal, currency: 'BDT', num_items: qty });
  };
  const startRef = useRef(start); startRef.current = start;
  useEffect(() => {
    const on = () => startRef.current();
    window.addEventListener('zb:lp-order', on);
    return () => window.removeEventListener('zb:lp-order', on);
  }, []);

  if (!products.length) return <p style={{ textAlign: 'center', opacity: .7 }}>Attach a product to this page to show the order form.</p>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview) return;
    setError('');
    if (!name.trim()) { setError('আপনার নাম লিখুন'); return; }
    const digits = phone.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '');
    if (!/^01\d{9}$/.test(digits)) { setError('সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন'); return; }
    if (!address.trim()) { setError('সম্পূর্ণ ঠিকানা লিখুন'); return; }
    setBusy(true);
    try {
      const ab = new URLSearchParams(window.location.search).get('ab') || undefined;
      const { data, error: err } = await (supabase as any).functions.invoke('landing-pages', {
        body: { action: 'checkout', slug, ab, source: orderSourceColumns(), customer_name: name.trim(), customer_phone: digits, customer_address: address.trim(), shipping_zone: zone, qty, variants: picked },
      });
      if (err) throw await functionError(err);
      if (data?.success === false || data?.error) throw new Error(data.error || 'অর্ডার করা যায়নি');
      setDone(String(data.order_number || ''));
    } catch (x: any) {
      setError(x?.message || 'অর্ডার করা যায়নি, আবার চেষ্টা করুন');
    } finally { setBusy(false); }
  };

  const line = { border: `1px solid ${MUTED(27)}` };
  const field: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', padding: '11px 14px', fontSize: 15, color: 'var(--lp-text)',
    background: opts.fieldBg || MUTED(8), border: `1px solid ${opts.fieldBorder || MUTED(25)}`,
    borderRadius: opts.fieldRadius ?? Math.min(radius, 12), outline: 'none', fontFamily: 'inherit',
  };
  const label: React.CSSProperties = { display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 };
  const req = <span style={{ color: '#e11d48' }}>*</span>;
  const head = products[0];
  const photo = head.images?.[0] || head.image_url;
  const productName = products.length === 1 ? head.name_en : products.map((p) => p.name_en).join(' + ');

  const box: React.CSSProperties = {
    background: 'var(--lp-surface)', color: 'var(--lp-text)', borderRadius: Math.min(radius + 4, 26), padding: 'clamp(16px,4cqw,28px)',
    boxShadow: '0 12px 40px rgba(0,0,0,.14)', scrollMarginTop: 16, ...line,
  };

  if (done !== null) {
    return (
      <div id="order" style={{ ...box, textAlign: 'center' }}>
        <CheckCircle2 style={{ width: 56, height: 56, color: 'var(--lp-accent)', margin: '0 auto 10px' }} />
        <div style={{ fontWeight: 800, fontSize: 22, marginBottom: 6 }}>ধন্যবাদ! অর্ডার হয়েছে</div>
        {done && <div style={{ fontSize: 15 }}>অর্ডার নম্বর: <b>{done}</b></div>}
        <div style={{ fontSize: 14, color: 'var(--lp-muted)', marginTop: 8 }}>আমাদের প্রতিনিধি শিগগির কল করে অর্ডার কনফার্ম করবেন।</div>
      </div>
    );
  }

  return (
    <form id="order" data-inline-checkout onSubmit={submit} onFocusCapture={start} onPointerDownCapture={start} style={box} noValidate>
      {opts.title && <div style={{ fontWeight: 800, fontSize: 20, marginBottom: 12 }}>{opts.title}</div>}
      {opts.showProduct !== false && (
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14 }}>
          {photo && <img src={photo} alt="" width={72} height={72} style={{ width: 72, height: 72, borderRadius: 12, objectFit: 'cover', flex: 'none' }} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, lineHeight: 1.3 }}>{productName}</div>
            <div style={{ fontWeight: 800, color: 'var(--lp-accent)', fontSize: 20 }}>
              {bnTaka(each)}{regularEach && <s style={{ fontSize: 14, marginLeft: 8, opacity: .55, color: 'var(--lp-text)' }}>{bnTaka(regularEach)}</s>}
            </div>
          </div>
        </div>
      )}

      {opts.showColors !== false && withVariants.map((p) => (
        <div key={p.id} style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{withVariants.length > 1 ? `${p.name_en} — ` : ''}{p.variants!.some((v) => v.color) ? 'রঙ' : 'সাইজ'}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {p.variants!.map((v) => {
              const out = v.stock <= 0, on = picked[p.id] === v.id;
              return (
                <button key={v.id} type="button" disabled={out} aria-pressed={on} onClick={() => setPicked((c) => ({ ...c, [p.id]: v.id }))}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, borderRadius: 99, padding: '6px 12px', fontSize: 14, border: `2px solid ${on ? 'var(--lp-accent)' : MUTED(33)}`, background: 'transparent', color: 'var(--lp-text)', opacity: out ? .4 : 1, cursor: out ? 'not-allowed' : 'pointer' }}>
                  {v.color_hex && <span style={{ width: 16, height: 16, borderRadius: 99, background: v.color_hex, border: '1px solid #0003' }} />}
                  {variantLabel(v)}{out && ' (শেষ)'}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {opts.showQty !== false && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>পরিমাণ</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" aria-label="কমান" onClick={() => setQty((q) => Math.max(1, q - 1))} style={{ width: 40, height: 40, borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center', ...line, background: 'transparent', color: 'var(--lp-text)' }}><Minus width={16} height={16} /></button>
            <b style={{ width: 24, textAlign: 'center', fontSize: 18 }}>{qty}</b>
            <button type="button" aria-label="বাড়ান" onClick={() => setQty((q) => Math.min(MAX_QTY, q + 1))} style={{ width: 40, height: 40, borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center', ...line, background: 'transparent', color: 'var(--lp-text)' }}><Plus width={16} height={16} /></button>
          </span>
        </div>
      )}

      {soldOut ? <p style={{ textAlign: 'center', fontWeight: 700, padding: 16 }}>স্টক শেষ</p> : (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))' }}>
            <div><label style={label} htmlFor="lp-name">আপনার নাম {req}</label><input id="lp-name" style={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="আপনার নাম লিখুন" autoComplete="name" /></div>
            <div><label style={label} htmlFor="lp-phone">মোবাইল নম্বর {req}</label><input id="lp-phone" style={field} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" inputMode="tel" autoComplete="tel" /></div>
          </div>
          <div><label style={label} htmlFor="lp-address">সম্পূর্ণ ঠিকানা {req}</label><input id="lp-address" style={field} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="বাসা, রোড, এলাকা, জেলা" autoComplete="street-address" /></div>
          <div>
            <span style={label}>ডেলিভারি এলাকা {req}</span>
            <div style={{ display: 'grid', gap: 10, gridTemplateColumns: '1fr 1fr' }}>
              {(['inside_dhaka', 'outside_dhaka'] as const).map((z) => {
                const on = zone === z;
                return (
                  <button key={z} type="button" aria-pressed={on} onClick={() => setZone(z)}
                    style={{ ...field, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, cursor: 'pointer', fontWeight: 600, textAlign: 'left',
                      border: `${on ? 2 : 1}px solid ${on ? 'var(--lp-accent)' : opts.fieldBorder || MUTED(25)}`, background: on ? ACCENT(10) : field.background, color: on ? 'var(--lp-accent)' : 'var(--lp-text)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{on && <Check width={15} height={15} />}{z === 'inside_dhaka' ? 'ঢাকার ভিতরে' : 'ঢাকার বাইরে'}</span>
                    <span>{r[z] > 0 ? bnTaka(r[z]) : 'ফ্রি'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ background: MUTED(7), border: `1px solid ${MUTED(18)}`, borderRadius: Math.min(radius, 12), padding: '12px 14px', fontSize: 14, display: 'grid', gap: 4 }}>
            {regularEach && <>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--lp-muted)' }}><span>রেগুলার মূল্য</span><s>{bnTaka(regularEach * qty)}</s></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--lp-muted)' }}><span>অফার ডিসকাউন্ট</span><b style={{ color: '#059669' }}>-{bnTaka((regularEach - each) * qty)}</b></div>
            </>}
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--lp-muted)' }}><span>{regularEach ? 'অফার মূল্য' : 'পণ্যের মূল্য'}{qty > 1 ? ` (${qty}টি)` : ''}</span><b style={{ color: 'var(--lp-text)' }}>{bnTaka(subtotal)}</b></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--lp-muted)' }}><span>ডেলিভারি চার্জ</span><b style={{ color: shipping > 0 ? 'var(--lp-text)' : 'var(--lp-accent)' }}>{shipping > 0 ? bnTaka(shipping) : 'ফ্রি'}</b></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${MUTED(25)}`, paddingTop: 8, marginTop: 4 }}><b style={{ fontSize: 17 }}>মোট</b><b style={{ fontSize: 18, color: 'var(--lp-accent)' }}>{bnTaka(total)}</b></div>
          </div>

          <div>
            <span style={label}>পেমেন্ট পদ্ধতি {req}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderRadius: Math.min(radius, 12), border: '2px solid #10b981', background: 'color-mix(in srgb,#10b981 8%,transparent)', fontWeight: 700 }}>
              <span style={{ width: 16, height: 16, borderRadius: 99, border: '2px solid #10b981', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ width: 8, height: 8, borderRadius: 99, background: '#10b981' }} /></span>
              <Banknote width={18} height={18} style={{ color: '#10b981' }} />ক্যাশ অন ডেলিভারি
            </div>
          </div>

          {error && <p role="alert" style={{ color: '#e11d48', fontSize: 14, fontWeight: 600, textAlign: 'center', margin: 0 }}>{error}</p>}
          <button type="submit" disabled={busy || preview}
            style={{ width: '100%', padding: '14px 16px', fontSize: 17, fontWeight: 800, border: 0, cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit',
              background: 'var(--lp-accent)', color: 'var(--lp-accentText)', borderRadius: opts.fieldRadius ?? Math.min(radius, 12), boxShadow: `0 8px 20px ${ACCENT(35)}`, opacity: busy ? .7 : 1 }}>
            {busy ? 'অর্ডার পাঠানো হচ্ছে…' : `${opts.submitLabel || 'অর্ডার কনফার্ম করুন'} — ${bnTaka(total)}`}
          </button>
        </div>
      )}
    </form>
  );
}
