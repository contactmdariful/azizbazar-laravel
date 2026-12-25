import { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import { OrderFormBlock, type LpProduct } from './LandingPageRenderer';

// Zabely parity (ধাপ ৩২+): "Paste your own HTML instead" full custom-HTML mode's PUBLIC render.
// Mirrors Zabely's own documented behaviour exactly: the admin's pasted HTML runs in a safe
// (sanitized) render, the existing order form is auto-injected below it, and any button/link with
// `data-order` or pointing at `#order` scrolls down to that order form instead of doing nothing
// (or, worse, trying to navigate to a literal "#order" section that was never in the pasted page).
//
// Unlike a real `<iframe>`, this renders the sanitized markup directly into the host document (via
// DOMPurify + dangerouslySetInnerHTML, the same pattern this codebase already uses for admin-authored
// HTML elsewhere -- see Page.tsx/PrivacyPolicy.tsx/ShippingPolicy.tsx). The backend already strips
// <script> tags and @import rules on save (LandingPages::sanitizeCustomCode); DOMPurify sanitizes
// again here as defense in depth and additionally strips inline event handlers (onclick, etc.) and
// javascript: URLs, which a raw iframe srcDoc would not protect against either. Rendering in the
// host document (rather than an iframe) is what makes the data-order/#order click-to-scroll work at
// all -- an iframe's content has no script running inside it (none is ever allowed), so it could
// never dispatch a scroll in the parent document.
export function CustomHtmlPage({
  html, css, slug, products, comboPrice, autoPixelEvents,
}: {
  html: string; css?: string | null; slug: string; products: LpProduct[]; comboPrice?: number | null; autoPixelEvents?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const clean = DOMPurify.sanitize(html || '', { ADD_ATTR: ['data-order', 'target'] });

  useEffect(() => {
    const root = wrapRef.current;
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement)?.closest('[data-order], a[href="#order"], a[href$="#order"]');
      if (!target) return;
      e.preventDefault();
      document.getElementById('order')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [clean]);

  return (
    <div className="lp-custom-html">
      {/* A React-rendered <style> tag is cleaned up automatically on unmount (SPA navigation away
          from this page) -- unlike appendChild(style) into document.head, which would otherwise
          leak this page's CSS onto whatever the visitor navigates to next without a full reload. */}
      {css ? <style>{css}</style> : null}
      <div ref={wrapRef} dangerouslySetInnerHTML={{ __html: clean }} />
      <div className="px-4 py-8">
        <OrderFormBlock slug={slug} products={products} comboPrice={comboPrice} autoPixelEvents={autoPixelEvents} />
      </div>
    </div>
  );
}
