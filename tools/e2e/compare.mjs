// Compares the live site (Lovable/Supabase) with the new server for the same public pages.
// Screenshots stay on the runner (never uploaded); only numbers go into the report.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import fs from 'node:fs';

const NEW_IP = process.env.NEW_IP;
const HOST = 'azizbazar.com';
const BASE = `https://${HOST}`;
const out = [];
const log = (s) => { out.push(s); console.log(s); };

async function open(browser, mapped, viewport) {
  const ctx = await browser.newContext({ viewport, ignoreHTTPSErrors: true, reducedMotion: 'reduce', locale: 'en-US', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const bad = [], reqs = new Set(), errors = [], apis = [], supaUrls = [];
  page.on('requestfailed', (r) => bad.push(`${r.failure()?.errorText} ${r.url().slice(0, 120)}`));
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().slice(0, 120)}`); reqs.add(new URL(r.url()).host); if (/\/api\//.test(r.url()) && new URL(r.url()).host === HOST) apis.push(new URL(r.url()).pathname); if (r.url().includes('supabase.co')) supaUrls.push(r.url().replace(/^https:\/\/[^/]+/, '').slice(0, 110)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  return { ctx, page, bad, reqs, errors, apis, supaUrls };
}

const browserLive = await chromium.launch();
const browserNew = await chromium.launch({ args: [`--host-resolver-rules=MAP ${HOST} ${NEW_IP}`, '--ignore-certificate-errors'] });

const viewports = { desktop: { width: 1366, height: 900 }, mobile: { width: 390, height: 844 } };

{
  const t = await open(browserNew, true, viewports.desktop);
  const r = await t.page.goto(`${BASE}/api/health`, { timeout: 60000 }).catch((e) => ({ err: String(e) }));
  const addr = r.serverAddr ? await r.serverAddr() : null;
  log(`new-server health: status=${r.status ? r.status() : r.err} body=${r.text ? (await r.text()).slice(0, 80) : ''} server-addr-matches-new-ip=${addr ? addr.ipAddress === NEW_IP : 'n/a'}`);
  await t.ctx.close();
}
// discover real pages from the live home page
const probe = await open(browserLive, false, viewports.desktop);
await probe.page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
const links = await probe.page.$$eval('a[href^="/"]', (as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
await probe.ctx.close();
const product = links.find((l) => /^\/product\//.test(l));
const category = links.find((l) => /^\/(category|categories|shop)/.test(l));
const paths = ['/', category, product, '/cart', '/checkout', '/track-order', '/login', '/reseller', '/contact'].filter(Boolean);
log(`pages: ${paths.join(' ')}`);

let worst = 0, failures = 0;
for (const [vname, vp] of Object.entries(viewports)) {
  for (const p of paths) {
    const a = await open(browserLive, false, vp);
    const b = await open(browserNew, true, vp);
    const res = [];
    for (const x of [a, b]) {
      try { await x.page.goto(BASE + p, { waitUntil: 'networkidle', timeout: 60000 }); } catch (e) { x.errors.push('nav: ' + String(e).slice(0, 100)); }
      await x.page.waitForTimeout(1500);
      res.push(await x.page.screenshot({ fullPage: false }));
    }
    const ia = PNG.sync.read(res[0]), ib = PNG.sync.read(res[1]);
    const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height);
    const diff = new PNG({ width: w, height: h });
    const crop = (img) => { const o = new PNG({ width: w, height: h }); PNG.bitblt(img, o, 0, 0, w, h, 0, 0); return o.data; };
    const n = pixelmatch(crop(ia), crop(ib), diff.data, w, h, { threshold: 0.15 });
    const pct = (100 * n / (w * h)).toFixed(2);
    const supa = [...b.reqs].filter((h2) => h2.includes('supabase'));
    const newBad = b.bad.filter((x) => !/favicon/.test(x));
    const imgs = await b.page.$$eval('img', (i) => i.filter((x) => x.complete && x.naturalWidth > 0).length);
    const imgsLive = await a.page.$$eval('img', (i) => i.filter((x) => x.complete && x.naturalWidth > 0).length);
    log(`    hosts-new=${[...b.reqs].join(',')} api-calls-new=${b.apis.length} api-calls-live=${a.apis.length} images-new=${imgs} images-live=${imgsLive} text-len=${(await b.page.innerText('body')).length}/${(await a.page.innerText('body')).length}`);
    log(`${vname.padEnd(7)} ${p.padEnd(28)} pixel-diff=${pct}%  new-server-errors=${newBad.length} js-errors=${b.errors.length} supabase-hosts-called=${supa.length}`);
    b.supaUrls.slice(0, 3).forEach((x) => log(`    supabase-url ${x}`));
    newBad.slice(0, 4).forEach((x) => log(`    ! ${x}`));
    b.errors.slice(0, 3).forEach((x) => log(`    js ${x}`));
    worst = Math.max(worst, +pct);
    if (newBad.length || b.errors.length || supa.length) failures++;
    await a.ctx.close(); await b.ctx.close();
  }
}
log(`worst pixel diff ${worst}%  pages-with-problems=${failures}`);
log(failures === 0 && worst < 3 ? 'E2E_OK' : 'E2E_REVIEW');
fs.writeFileSync('e2e-report.txt', out.join('\n'));
await browserLive.close(); await browserNew.close();
