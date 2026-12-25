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
 *
 * Bug fix (reported as "templates/builder preview look empty/cut off" vs. Zabely, where every
 * template's full content -- price, testimonials, FAQ, order form -- scrolls into view normally):
 * the iframe used to be given a FIXED height (the device preset's height) with
 * `overflow: hidden` set on its own document. A real landing page tree is almost always taller
 * than that fixed box, so every block past ~560-700px was silently clipped with no way to scroll
 * to it -- the outer wrapper's `overflow-auto` never kicked in either, because its `maxHeight` was
 * pinned to that same fixed box, which never grows with content. The content itself was never
 * missing (see the template-seeding migrations' `buildTree()` -- every non-blank template already
 * has a price block, testimonials, trust badges, FAQ and an order form); it was unreachable.
 * Zabely's own template-preview modal (`TemplatePreview.tsx`'s full view, used from
 * `LandingTemplates.tsx`) renders its page straight into a plain `overflow-y-auto` div with no
 * fixed-height/overflow-hidden iframe, so the whole page simply scrolls -- that is the behavior
 * this fix matches. The iframe is kept (still needed for the real `@media(min-width:860px)`
 * evaluation the device toggle depends on), but it is now resized to the CONTENT's real height via
 * a ResizeObserver on the iframe's own body, and the outer wrapper scrolls normally when that
 * exceeds the visible viewport -- so every block in a template or an edited page is always reachable
 * by scrolling, exactly like Zabely.
 */
export function DevicePreviewFrame({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);
  const [frameHeight, setFrameHeight] = useState(height);
  // Mirrors `height` into a ref so the ResizeObserver callback set up once below (deliberately
  // not re-run per device switch, which would reload the iframe) always clamps against the
  // CURRENT device preset's minimum, not whatever `height` was at mount time.
  const heightRef = useRef(height);
  heightRef.current = height;

  // Reset to the device preset's minimum height whenever the device (mobile/tablet/desktop) or its
  // preset height changes, so switching devices doesn't keep a stale, too-tall measurement around
  // before the observer below measures the new layout.
  useEffect(() => { setFrameHeight(height); }, [height, width]);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let resizeObserver: ResizeObserver | null = null;
    const setup = () => {
      const doc = iframe.contentDocument;
      if (!doc) return;
      // Copy every stylesheet link + inline <style> tag from the host document, so Tailwind's
      // utility classes and any other global CSS render identically inside the frame.
      doc.head.innerHTML = '';
      document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
        doc.head.appendChild(node.cloneNode(true));
      });
      doc.body.style.margin = '0';
      doc.body.style.background = '#fff';
      setMountNode(doc.body);
      // Grow the iframe to fit its real content (never shrink below the device preset's height),
      // so nothing below the fold is ever clipped -- re-measured on every content/image/font change.
      // Guarded: jsdom (unit tests) and very old browsers have no ResizeObserver -- the preview
      // still renders fully there, it just won't dynamically re-measure height.
      resizeObserver?.disconnect();
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
          const h = doc.body.scrollHeight;
          if (h) setFrameHeight(Math.max(heightRef.current, h));
        });
        resizeObserver.observe(doc.body);
      }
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
    return () => { iframe.removeEventListener('load', setup); headObserver.disconnect(); resizeObserver?.disconnect(); };
  }, []);

  return (
    // maxHeight is viewport-relative (not tied to the device preset's fixed height) so a page
    // taller than the preset -- i.e. almost every real page -- scrolls within the available
    // screen space instead of being clipped with no way to reach the rest, matching how Zabely's
    // own template-preview modal scrolls a plain `overflow-y-auto` container.
    <div className="overflow-auto rounded-lg border bg-muted/40 p-3" style={{ maxHeight: '80vh' }}>
      <iframe
        ref={iframeRef}
        title="Landing page device preview"
        style={{ width, height: frameHeight, border: 0, display: 'block', margin: '0 auto', background: '#fff' }}
      />
      {mountNode && createPortal(children, mountNode)}
    </div>
  );
}
