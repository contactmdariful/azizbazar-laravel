import { useEffect, useMemo, useState } from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import type { PageContent } from '@/lib/lp/model';
import { goOrder } from '@/lib/lp/goOrder';
import { bnTaka, enTaka } from '@/lib/lp/support';
import { pageComparePrice, pagePrice, toEngineProduct, type AzizLpProduct, type ShippingRates } from '@/lib/lp/azizProduct';
import Render from './Render';
import InlineOrder from './InlineOrder';
import CustomHtmlFrame from './CustomHtmlFrame';

interface Global {
  sticky_bar_enabled?: boolean; sticky_bar_text?: string; whatsapp_number?: string; whatsapp_message?: string; call_number?: string;
  show_contact_phone?: boolean; show_contact_desktop?: boolean; auto_pixel_events?: boolean; shipping_rates?: ShippingRates;
}

/**
 * The public page for a page made in the Zabely-style editor: the same Render as the editor canvas, the themed
 * order block, Zabely's phone sticky order bar (shown while the form is off screen) and the WhatsApp / call buttons.
 */
export default function PublicLandingPage({ content, products, comboPrice, slug, global, customCss, html }: {
  content: PageContent; products: AzizLpProduct[]; comboPrice: number | null; slug: string; global?: Global; customCss?: string | null;
  /** Set for a "paste your own HTML" page: the HTML runs in a safe frame with the order form under it. */
  html?: string | null;
}) {
  const product = useMemo(() => toEngineProduct(products, comboPrice), [products, comboPrice]);
  const theme = content.theme;
  const [barVisible, setBarVisible] = useState(false);
  useEffect(() => {
    const el = document.getElementById('order');
    if (!el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setBarVisible(!e.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, [content, products]);

  const order = (o?: any) => <InlineOrder products={products} comboPrice={comboPrice} slug={slug} rates={global?.shipping_rates} theme={theme} opts={o} autoPixelEvents={global?.auto_pixel_events !== false} />;
  const en = JSON.stringify(content).includes('"variant":"panel"') || JSON.stringify(content).includes('"en":true');
  const money = (n: number) => (en ? enTaka(n) : bnTaka(n));
  const price = products.length ? pagePrice(products, comboPrice) : null;
  const regular = pageComparePrice(products, comboPrice);
  const showBar = !!product && barVisible && global?.sticky_bar_enabled !== false;

  return (
    <div>
      {customCss && <style>{customCss}</style>}
      {html != null ? (
        <>
          <CustomHtmlFrame html={html} />
          <div style={{ background: theme.bg, padding: '40px 16px 90px' }}><div style={{ maxWidth: 680, margin: '0 auto' }}>{order()}</div></div>
        </>
      ) : (
        <Render content={content} product={product} checkout={(w) => order(w.props)} />
      )}
      {showBar && price != null && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 p-3 shadow-[0_-4px_20px_rgba(0,0,0,.12)] backdrop-blur md:hidden">
          <div className="mx-auto flex max-w-md items-center gap-3">
            <div className="min-w-0 leading-tight">
              {regular && <div className="text-xs text-gray-500">নিয়মিত <s className="decoration-red-400">{money(regular)}</s></div>}
              <div className="text-xl font-extrabold" style={{ color: theme.accent }}>{money(price)}</div>
            </div>
            <button type="button" onClick={goOrder} className="lp-cta ml-auto flex flex-1 items-center justify-center rounded-full px-5 py-3.5 text-base font-extrabold" style={{ background: theme.accent, color: theme.accentText }}>
              {global?.sticky_bar_text || 'অর্ডার করুন'}
            </button>
          </div>
        </div>
      )}
      <FloatingContact g={global} lift={showBar} />
    </div>
  );
}

const digits = (v: string) => v.replace(/[^\d+]/g, '');

/** WhatsApp and call buttons set once in Landing Pages -> Settings. On phones they sit above the sticky order bar. */
function FloatingContact({ g, lift }: { g?: Global; lift: boolean }) {
  if (!g || (!g.whatsapp_number && !g.call_number) || (!g.show_contact_phone && !g.show_contact_desktop)) return null;
  const vis = `${g.show_contact_phone ? '' : 'max-md:hidden '}${g.show_contact_desktop ? '' : 'md:hidden '}`;
  const wa = g.whatsapp_number ? `https://wa.me/${digits(g.whatsapp_number).replace(/^\+/, '')}${g.whatsapp_message ? `?text=${encodeURIComponent(g.whatsapp_message)}` : ''}` : '';
  return (
    <div className={`${vis}fixed right-3 z-30 flex flex-col gap-2 ${lift ? 'bottom-24 md:bottom-5' : 'bottom-5'}`}>
      {g.call_number && <a href={`tel:${digits(g.call_number)}`} aria-label="Call" className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg"><Phone className="h-5 w-5" /></a>}
      {wa && <a href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="flex h-12 w-12 items-center justify-center rounded-full bg-green-500 text-white shadow-lg"><MessageCircle className="h-5 w-5" /></a>}
    </div>
  );
}
