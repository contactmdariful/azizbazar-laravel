import { useEffect } from 'react';

/**
 * Works around a long-standing Radix UI bug: when dialogs, alert-dialogs, and selects are
 * nested inside one another (e.g. the Orders page's order-detail Dialog, which itself
 * contains a courier <Select>, a "remove item" AlertDialog, and a nested print Dialog),
 * closing them out of order can leave `document.body.style.pointer-events = "none"` set
 * permanently. Radix sets that style while any overlay is open and clears it when the
 * overlay closes — but with nested/overlapping overlays, one overlay's cleanup can race
 * another's, and the style never gets cleared. The whole page (including the sidebar
 * hamburger button on mobile, and the desktop sidebar) then silently stops responding to
 * clicks until a full reload.
 *
 * This watches `document.body`'s style attribute and, whenever it finds `pointer-events:
 * none` set with no Radix overlay actually open anymore, clears it. Mount this once near
 * the root of the admin layout — it's a no-op whenever things are working normally.
 */
export function useRadixBodyPointerEventsFix() {
  useEffect(() => {
    const hasOpenOverlay = () =>
      !!document.querySelector(
        '[data-state="open"][role="dialog"], [data-state="open"][role="alertdialog"], [data-state="open"][role="listbox"], [data-radix-popper-content-wrapper]'
      );

    const clearIfStuck = () => {
      if (document.body.style.pointerEvents === 'none' && !hasOpenOverlay()) {
        document.body.style.pointerEvents = '';
      }
    };

    const observer = new MutationObserver(clearIfStuck);
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] });

    // Mutations can fire before the closing overlay has fully unmounted, so also sweep
    // periodically as a safety net.
    const interval = window.setInterval(clearIfStuck, 400);

    return () => {
      observer.disconnect();
      window.clearInterval(interval);
    };
  }, []);
}
