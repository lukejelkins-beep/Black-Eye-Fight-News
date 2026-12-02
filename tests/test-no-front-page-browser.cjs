'use strict';
// The all-sports front page is retired (owner, 2 Dec 2026). In a real browser at 390 and 1280 px, with this checkout served at
// https://befn.test and every other host blocked, on 2 Dec 2026: a first visit, "/", "#home" and the installed app's start address
// open the last sport's Overview (MMA first) with no sign of the old front page at any moment; a Sumo reader lands on Sumo's
// Overview; the logo opens the current sport's Overview; each Overview shows the "Also soon" line; no front-page-only data
// is requested; no page errors and no sideways scroll. Screenshots go to NOFRONT_SHOTS if set.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.webmanifest': 'application/manifest+json' };
const SHOTS = process.env.NOFRONT_SHOTS || '';
const NOW = '2026-12-02T03:00:00Z';
// Data only the retired front page loaded.
const FRONT_ONLY = ['/data/fight-film.json', '/data/sumo/cutouts.json', '/data/sumo/approved-photos.json', '/assets/landing-page.css'];

/* Records, from the first byte, anything that only the old front page drew. */
function watchForFrontPage() {
  window.__front = [];
  const look = () => {
    const name = document.querySelector('[data-area-name]');
    if (document.querySelector('#main .fp, #main .fp-hero, #main .fp-scs, #main .lp')) window.__front.push('front page markup');
    if (name && /All sports/.test(name.textContent)) window.__front.push('All sports label');
    if (document.querySelector('#main') && /Pick a sport/.test(document.querySelector('#main').textContent)) window.__front.push('Pick a sport');
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
}

async function open(browser, width, storage) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', timezoneId: 'Australia/Melbourne', locale: 'en-AU', reducedMotion: 'reduce' });
  const requests = [];
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'befn.test') return r.abort();
    let p = decodeURIComponent(u.pathname); if (p === '/') p = '/index.html';
    requests.push(p);
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  if (storage) await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); for (const k of Object.keys(s)) localStorage.setItem(k, s[k]); } }, storage);
  await ctx.addInitScript(watchForFrontPage);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.clock.install({ time: new Date(NOW) });
  return { ctx, page, errors, requests };
}
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const overview = (page, sport) => page.waitForSelector('#main .sov-' + sport + ' .sov-hero', { timeout: 20000 });
async function settle(page, label, errors, requests) {
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(() => window.__front), [], label + ': no flash of the old front page');
  assert.ok(await noSideScroll(page), label + ': no sideways scroll');
  assert.deepEqual(errors, [], label + ': no page errors');
  assert.deepEqual(requests.filter(p => FRONT_ONLY.includes(p)), [], label + ': no front-page-only data');
}
/* The poster is loaded and flush with the card's left, top and bottom edges (owner, 2 Dec 2026: seamless, no frame). */
async function flushPoster(page, sel, label) {
  await page.waitForFunction(s => { const i = document.querySelector(s + ' .sov-also-art img'); return i && i.complete && i.naturalWidth > 0; }, sel, { timeout: 20000 });
  const g = await page.evaluate(s => { const a = document.querySelector(s), r = a.getBoundingClientRect(), i = a.querySelector('.sov-also-art img').getBoundingClientRect(), cs = getComputedStyle(a);
    return { dl: i.left - r.left, dt: i.top - r.top, db: r.bottom - i.bottom, w: i.width, h: r.height, border: cs.borderLeftWidth, fit: getComputedStyle(a.querySelector('img')).objectFit }; }, sel);
  assert.deepEqual([g.dl, g.dt, g.db, g.border, g.fit], [0, 0, 0, '0px', 'cover'], label + ': poster flush ' + JSON.stringify(g));
  assert.ok(g.w >= 72 && g.w <= 136 && g.h <= 96, label + ': compact ' + JSON.stringify(g));
}
const shot = (page, name) => SHOTS ? page.screenshot({ path: path.join(SHOTS, name), fullPage: false }) : null;

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const phone = width < 760;
      // A first visit, from the site itself, an old "#home" link, and the installed app's start address (manifest start_url).
      const start = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8')).start_url;
      for (const url of ['/', '/#home', start]) {
        const { ctx, page, errors, requests } = await open(browser, width, null);
        await page.goto('https://befn.test' + url);
        await overview(page, 'mma');
        assert.match(page.url(), /\?sport=mma/, url + ': the address names the sport');
        assert.equal(await page.textContent('[data-area-name]'), 'MMA');
        await settle(page, width + ' first visit ' + url, errors, requests);
        await ctx.close();
      }
      // A returning boxing reader, from "/" and "#home": Boxing's Overview.
      for (const url of ['/', '/#home']) {
        const { ctx, page, errors, requests } = await open(browser, width, { 'befn-last-sport-v1': 'boxing', 'befn-selected-sport-v1.0.3': 'all' });
        await page.goto('https://befn.test' + url);
        await overview(page, 'boxing');
        await settle(page, width + ' boxing reader ' + url, errors, requests);
        await ctx.close();
      }
      // Each Overview with its "Also soon" line; the logo from Fights; the line opens the other sport.
      {
        const { ctx, page, errors, requests } = await open(browser, width, null);
        await page.goto('https://befn.test/?sport=mma#home');
        await overview(page, 'mma');
        const also = await page.waitForSelector('#main .sov-also', { timeout: 20000 });
        assert.equal(await also.textContent(), 'Also soonFury vs JoshuaBoxing · Fri 11 Dec');
        await also.scrollIntoViewIfNeeded(); await flushPoster(page, '#main .sov-also', width + ' mma'); await shot(page, 'mma-overview-also-' + width + '.png');
        await page.goto('https://befn.test/?sport=boxing#home');
        await overview(page, 'boxing');
        const box = await page.waitForSelector('#main .sov-also', { timeout: 20000 });
        assert.equal(await box.textContent(), 'Also soonOliveira vs LopesMMA · Sat 12 Dec');
        await box.scrollIntoViewIfNeeded(); await flushPoster(page, '#main .sov-also', width + ' boxing'); await shot(page, 'boxing-overview-also-' + width + '.png');
        // Logo from Fights: back to Boxing's Overview, not an all-sports page.
        await page.goto('https://befn.test/?sport=boxing#fights');
        await page.waitForSelector('#main .fights-unified, #main [data-fights-view]', { timeout: 20000 });
        await page.click(phone ? '.befn-phonebar-brand' : '.sh .sh-brand');
        await overview(page, 'boxing');
        assert.match(page.url(), /\?sport=boxing#home$/);
        // The line opens the other sport's Fights page in place.
        await page.click('#main .sov-also');
        await page.waitForFunction(() => location.hash === '#fights' && /sport=mma/.test(location.search));
        assert.equal(await page.evaluate(() => window.BEFNSport.get()), 'mma');
        await settle(page, width + ' overviews', errors, requests);
        await ctx.close();
      }
      // A Sumo reader opens the site: Sumo's Overview, with the line; its logo stays on Sumo.
      {
        const { ctx, page, errors, requests } = await open(browser, width, { 'befn-last-sport-v1': 'sumo' });
        await page.goto('https://befn.test/');
        await page.waitForURL(/sumo\.html#home$/, { timeout: 20000 });
        const also = await page.waitForSelector('#sumo-main [data-also-soon] .sov-also', { timeout: 30000 });
        assert.equal(await also.textContent(), 'Also soonFury vs JoshuaBoxing · Fri 11 Dec');
        assert.equal(await page.getAttribute('.sh .sh-brand', 'href'), 'sumo.html#home');
        await also.scrollIntoViewIfNeeded(); await flushPoster(page, '#sumo-main .sov-also', width + ' sumo');
        await shot(page, 'sumo-overview-also-' + width + '.png');
        assert.ok(await noSideScroll(page), width + ' sumo: no sideways scroll');
        assert.deepEqual(errors, [], width + ' sumo: no page errors');
        // Sumo stays the last sport, so the site opens on Sumo again.
        assert.equal(await page.evaluate(() => localStorage.getItem('befn-last-sport-v1')), 'sumo');
        await ctx.close();
      }
    }
    console.log('no front page (browser): ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
