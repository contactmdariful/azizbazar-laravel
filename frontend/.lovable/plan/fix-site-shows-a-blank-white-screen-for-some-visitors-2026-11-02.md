# Fix: site shows a blank white screen for some visitors

## What I found
- In a fresh browser, both the preview and live azizbazar.com open fine: homepage, shop and product pages all load, with no errors.
- So the blank screen most likely happens only in browsers that visited before (like yours). The most likely cause is the new "remember shop data in the browser" feature: data saved by an older version, or a nearly full browser storage, can stop the page from starting. **This is not confirmed yet.** Step 1 checks it.

## Plan
1. **Reproduce it:** fill a test browser with old saved data and full storage, then open the site to confirm what causes the blank page.
2. **Safe startup:** if the saved shop data is broken, too old or unreadable, throw it away without a sound and load fresh data. The page never stops because of it.
3. **Automatic recovery:** if the page crashes while starting, clear the saved shop data once and reload automatically. If it still fails, show a short "Reload" message instead of a white screen.
4. **Smaller saved data:** keep only the product list, categories, banners and site info, and cap the size, so the browser's storage never fills up.
5. **Version reset:** each time you publish, saved data from older versions is thrown away automatically.
6. **Check:** test a fresh visit, a returning visit, broken saved data and full storage on mobile and desktop, then check live after you publish.

## Technical details
- Wrap the persister storage in a try/catch adapter (getItem/setItem/removeItem); validate the restored JSON and call removeItem when it's invalid.
- Set `buster` to the build id (from `import.meta.env` or a define in vite config) so each deploy invalidates the cache.
- Add a top-level error boundary plus `window.onerror`: on the first crash, clear `aziz_shop_cache_v1` and set a sessionStorage flag, then reload. On a second crash, show a fallback message.
- Add an inline script in index.html: if the app hasn't mounted after about 10s, show a Reload button inside the instant header shell.
- Drop the per-product `product` queries from the persisted list, and skip persisting when the data is over about 1.5 MB.
