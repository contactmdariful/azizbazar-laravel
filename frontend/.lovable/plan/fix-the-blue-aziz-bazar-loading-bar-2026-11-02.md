# Fix the blue "Aziz Bazar" loading bar

## Why it appears
While the site's files download, the browser shows a placeholder: a plain blue bar with "Aziz Bazar" text and a thin moving line. It was added earlier so visitors don't see a fully white screen, but it looks like a broken page and doesn't match the real header.

## Fix
1. Replace the plain blue bar with a placeholder that looks like the real homepage: real logo image, a search box outline, then light gray boxes where the banner and product cards will appear. Visitors will see the page "taking shape" instead of something broken.
2. Remove the thin moving progress line.
3. Make the placeholder fit both mobile and desktop.
4. Keep the "Taking longer than usual — Reload" help that appears after 10 seconds.
5. Check the placeholder disappears the moment the real page is ready, with no jump or flash.

## Technical details
- Edit only the boot shell markup/inline CSS inside `#root` in `index.html`; use the existing logo URL and header height to avoid layout shift.
- Verify with Playwright on throttled network at desktop and mobile widths (screenshots of shell and final page).
