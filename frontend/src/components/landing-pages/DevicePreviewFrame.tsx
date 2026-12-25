import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders its children inside a real <iframe> at a chosen pixel width, so the builder's device
 * toggle (mobile/desktop) actually works correctly: LandingPageRenderer's per-block desktop
 * override uses a real `@media(min-width:860px)` query (shared, unchanged, with the public /lp/:slug
 * page — this file must never touch that), and a media query is evaluated against the real
 * viewport, not a CSS-scaled/narrowed <div>. An iframe has its own viewport, so putting the
 * preview inside one is what makes "Mobile" vs "Desktop" actually look different while editing,
 * instead of always rendering whatever the admin's own browser window happens to be.
 *
 * The main document's stylesheets (Tailwind's compiled CSS) are cloned into the iframe's <head>
 * so the preview looks the same inside the frame as it does outside it.
 */
export function DevicePreviewFrame({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const setup = () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      // Copy every stylesheet link + inline <style> tag from the host document, so Tailwind's
      // utility classes and any other global CSS render identically inside the frame.
      doc.head.innerHTML = '';
      document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
        doc.head.appendChild(node.cloneNode(true));
      });
      doc.documentElement.style.overflow = 'hidden';
      doc.body.style.margin = '0';
      doc.body.style.background = '#fff';
      setMountNode(doc.body);
    };
    if (iframe.contentDocument?.readyState === 'complete') setup();
    iframe.addEventListener('load', setup);
    // Phase 6 (ধাপ ৬ — hosted Bangla fonts): the one-time clone above only captures whatever
    // stylesheets exist in the host document at iframe-load time. A hosted font <link> (see
    // lpFonts.ts) is injected reactively -- whenever a page/block first references a given font,
    // which can happen well after this iframe already loaded (e.g. the admin picks a new font
    // mid-edit, or loads a page that references a font no earlier page in this session needed).
    // Without this, that font would load in the host document (so it IS available) but never
    // reach the iframe's own <head>, so the preview would keep showing the system-font fallback
    // until a full page reload. This observer keeps every later host-head stylesheet addition
    // mirrored into the iframe for as long as it stays mounted.
    const headObserver = new MutationObserver((mutations) => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) return;
          const isStylesheetLink = node.tagName === 'LINK' && node.getAttribute('rel') === 'stylesheet';
          if ((isStylesheetLink || node.tagName === 'STYLE') && node.id && doc.getElementById(node.id)) return; // already mirrored
          if (isStylesheetLink || node.tagName === 'STYLE') doc.head.appendChild(node.cloneNode(true));
        });
      }
    });
    headObserver.observe(document.head, { childList: true });
    return () => { iframe.removeEventListener('load', setup); headObserver.disconnect(); };
  }, []);

  return (
    <div className="overflow-auto rounded-lg border bg-muted/40 p-3" style={{ maxHeight: height + 24 }}>
      <iframe
        ref={iframeRef}
        title="Landing page device preview"
        style={{ width, height, border: 0, display: 'block', margin: '0 auto', background: '#fff' }}
      />
      {mountNode && createPortal(children, mountNode)}
    </div>
  );
}
