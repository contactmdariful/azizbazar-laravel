import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Clock, Plus, ShieldCheck, Tag } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useCart } from '@/contexts/CartContext';
import { getOptimizedImageUrl } from '@/lib/imageUtils';
import { normalizeTiers, unitPrice } from '@/lib/quantityTiers';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

/**
 * Product extras set in Admin → Products (Zabely parity): short description, key benefits, offer timer,
 * quantity offer, warranty, FAQ and "এর সাথে নিতে পারেন". Each part shows only when the admin filled it in.
 */
export interface ProductExtraFields {
  id: string;
  price: number;
  short_description?: string | null;
  highlights?: string[] | null;
  offer_ends_at?: string | null;
  warranty_text?: string | null;
  warranty_terms?: string | null;
  faqs?: { q: string; a: string }[] | null;
  quantity_tiers?: unknown;
  cross_sell_ids?: string[] | null;
}

const bnDigits = (v: string | number) => String(v).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
const taka = (n: number) => `৳${bnDigits(Math.round(n).toLocaleString('en-US'))}`;

/** True while a saved offer end time is still ahead. */
export const isOfferLive = (end: string | null | undefined, now = Date.now()) => !!end && Number.isFinite(Date.parse(end)) && Date.parse(end) > now;

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

/** Countdown to products.offer_ends_at; hidden when there is no end time or it has passed. */
export function OfferTimer({ endsAt }: { endsAt?: string | null }) {
  const live = isOfferLive(endsAt);
  const now = useNow(live);
  if (!live || !isOfferLive(endsAt, now)) return null;
  const left = Math.max(0, Math.floor((Date.parse(endsAt!) - now) / 1000));
  const parts = [[Math.floor(left / 86400), 'দিন'], [Math.floor((left % 86400) / 3600), 'ঘণ্টা'], [Math.floor((left % 3600) / 60), 'মিনিট'], [left % 60, 'সেকেন্ড']] as const;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 font-bangla text-red-700" role="timer" aria-live="off">
      <Clock className="h-4 w-4 shrink-0" aria-hidden />
      <span className="text-sm font-semibold">অফার শেষ হবে</span>
      <span className="flex gap-1.5">
        {parts.filter(([v], i) => i > 0 || v > 0).map(([v, l]) => (
          <span key={l} className="rounded-md bg-white px-1.5 py-0.5 text-sm font-bold tabular-nums shadow-sm">{bnDigits(String(v).padStart(2, '0'))} <span className="text-xs font-medium">{l}</span></span>
        ))}
      </span>
    </div>
  );
}

/** "বেশি নিলে কম দাম": the tiers, with the one that applies to the chosen quantity marked. */
export function QuantityOffer({ price, tiers, quantity, onPick }: { price: number; tiers: unknown; quantity: number; onPick?: (qty: number) => void }) {
  const list = normalizeTiers(tiers).filter((t) => t.price < price);
  if (!list.length) return null;
  const unit = unitPrice(price, list, quantity);
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 font-bangla">
      <p className="mb-2 flex items-center gap-1.5 text-sm font-bold"><Tag className="h-4 w-4 text-primary" aria-hidden />বেশি নিলে প্রতি পিস কম দাম</p>
      <div className="flex flex-wrap gap-2">
        {list.map((t) => {
          const on = unit === t.price && quantity >= t.qty;
          return (
            <button key={t.qty} type="button" onClick={() => onPick?.(t.qty)} aria-pressed={on}
              className={`rounded-lg border px-3 py-1.5 text-left text-sm transition-colors ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:border-primary'}`}>
              <span className="font-semibold">{bnDigits(t.qty)}+ পিস</span> · প্রতি পিস {taka(t.price)}
            </button>
          );
        })}
      </div>
      {unit < price && <p className="mt-2 text-sm font-semibold text-emerald-700">এই পরিমাণে প্রতি পিস {taka(unit)} — মোট {taka(unit * quantity)} ({taka((price - unit) * quantity)} সাশ্রয়)</p>}
    </div>
  );
}

/** Short description, key benefits and the warranty line, under the price. */
export function ProductHighlights({ product }: { product: ProductExtraFields }) {
  const highlights = (product.highlights || []).filter(Boolean);
  if (!product.short_description && !highlights.length && !product.warranty_text) return null;
  return (
    <div className="space-y-3 font-bangla">
      {product.short_description && <p className="text-[15px] leading-relaxed text-muted-foreground">{product.short_description}</p>}
      {highlights.length > 0 && (
        <ul className="grid gap-1.5">
          {highlights.map((h, i) => (
            <li key={i} className="flex items-start gap-2 text-[15px]"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />{h}</li>
          ))}
        </ul>
      )}
      {product.warranty_text && (
        <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />{product.warranty_text}</p>
      )}
    </div>
  );
}

/** FAQ and warranty terms, under the description. */
export function ProductFaq({ product }: { product: ProductExtraFields }) {
  const faqs = (product.faqs || []).filter((f) => f?.q && f?.a);
  if (!faqs.length && !product.warranty_terms) return null;
  return (
    <section className="font-bangla" aria-labelledby="product-faq-title">
      <h2 id="product-faq-title" className="mb-2 text-lg font-bold md:text-xl">সাধারণ প্রশ্ন</h2>
      <Accordion type="single" collapsible className="rounded-xl border border-border px-3">
        {faqs.map((f, i) => (
          <AccordionItem key={i} value={`faq-${i}`}>
            <AccordionTrigger className="text-left text-[15px]">{f.q}</AccordionTrigger>
            <AccordionContent className="whitespace-pre-line text-[15px] text-muted-foreground">{f.a}</AccordionContent>
          </AccordionItem>
        ))}
        {product.warranty_terms && (
          <AccordionItem value="warranty" className="border-b-0">
            <AccordionTrigger className="text-left text-[15px]">ওয়ারেন্টির শর্ত</AccordionTrigger>
            <AccordionContent className="whitespace-pre-line text-[15px] text-muted-foreground">{product.warranty_terms}</AccordionContent>
          </AccordionItem>
        )}
      </Accordion>
    </section>
  );
}

interface CrossSellProduct { id: string; name_en: string; slug: string; price: number; compare_price: number | null; quantity_tiers: unknown; image: string | null; needsChoice: boolean }

/** Products the admin suggested with this one, active ones only, in the admin's order. */
export function useCrossSellProducts(ids: string[] | null | undefined) {
  const key = (ids || []).slice(0, 6);
  return useQuery({
    queryKey: ['cross-sell', key.join(',')],
    enabled: key.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<CrossSellProduct[]> => {
      const { data, error } = await supabase.from('products')
        .select('id,name_en,slug,price,compare_price,quantity_tiers,product_images(image_url,sort_order),product_variants(color_id)')
        .in('id', key).eq('is_active', true);
      if (error) throw error;
      type Row = { id: string; name_en: string; slug: string; price: number; compare_price: number | null; quantity_tiers: unknown;
        product_images: { image_url: string; sort_order: number | null }[] | null; product_variants: { color_id: string | null }[] | null };
      const rows = (data || []) as unknown as Row[];
      return key.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => !!r).map((r) => ({
        id: r.id, name_en: r.name_en, slug: r.slug, price: Number(r.price), compare_price: r.compare_price === null ? null : Number(r.compare_price),
        quantity_tiers: r.quantity_tiers,
        image: [...(r.product_images || [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0]?.image_url ?? null,
        // A product with colours needs a colour picked on its own page.
        needsChoice: (r.product_variants || []).some((v) => !!v.color_id),
      }));
    },
  });
}

/** "এর সাথে নিতে পারেন": one tap adds the product to the same order. Hidden when nothing is suggested. */
export function CrossSellSection({ ids }: { ids?: string[] | null }) {
  const { data = [] } = useCrossSellProducts(ids);
  const { items, addItem } = useCart();
  if (!data.length) return null;
  return (
    <section className="font-bangla" aria-labelledby="cross-sell-title">
      <h2 id="cross-sell-title" className="mb-1 text-lg font-bold md:text-xl">এর সাথে নিতে পারেন</h2>
      <p className="mb-3 text-sm text-muted-foreground">একই ডেলিভারিতে আসবে।</p>
      <ul className="grid gap-2.5 sm:grid-cols-2">
        {data.map((p) => {
          const inCart = items.some((i) => i.productId === p.id);
          return (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border border-border p-2.5">
              <Link to={`/product/${p.slug}`} className="shrink-0">
                {p.image
                  ? <img src={getOptimizedImageUrl(p.image, 160)} alt={p.name_en} width={64} height={64} loading="lazy" decoding="async" className="h-16 w-16 rounded-md border object-cover" />
                  : <div className="h-16 w-16 rounded-md bg-muted" />}
              </Link>
              <div className="min-w-0 flex-1">
                <Link to={`/product/${p.slug}`} className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">{p.name_en}</Link>
                <p className="mt-0.5 text-sm">
                  <span className="font-bold text-primary">{taka(p.price)}</span>
                  {p.compare_price && p.compare_price > p.price && <span className="ml-1.5 text-xs text-muted-foreground line-through">{taka(p.compare_price)}</span>}
                </p>
              </div>
              {p.needsChoice ? (
                <Link to={`/product/${p.slug}`} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-primary px-3 text-sm font-semibold text-primary">
                  দেখুন<ChevronRight className="h-4 w-4" />
                </Link>
              ) : (
                <button type="button" disabled={inCart}
                  onClick={() => addItem({ productId: p.id, productName: p.name_en, price: p.price, basePrice: p.price, quantity: 1, imageUrl: p.image ?? undefined, tiers: normalizeTiers(p.quantity_tiers) })}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-primary px-3 text-sm font-semibold text-primary disabled:border-emerald-600 disabled:text-emerald-700 touch-manipulation">
                  {inCart ? <><Check className="h-4 w-4" />যোগ হয়েছে</> : <><Plus className="h-4 w-4" />যোগ করুন</>}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
