'use strict';
// Fights page polish (owner, 1 Dec 2026), in a real browser at 390 and 1280 px: UFC | Elsewhere switch (a saved "au"
// falls back to UFC), AUS / NZ markers, one card-section switch, one chevron, one fight-snapshot toggle, and a finished
// bout's snapshot that adds only what its row does not show. Serves this checkout at https://befn.test; other hosts are
// blocked, so no network is needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };

async function open(browser, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', timezoneId: 'Australia/Melbourne', locale: 'en-AU' });
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'befn.test') return r.abort();
    let p = decodeURIComponent(u.pathname); if (p === '/') p = '/index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const { ctx, page, errors } = await open(browser, width);
      await page.goto('https://befn.test/#fights');
      await page.evaluate(() => window.BEFNSport && window.BEFNSport.set && window.BEFNSport.set('mma'));
      await page.goto('https://befn.test/#fights');
      await page.waitForSelector('[data-upcoming-card]', { timeout: 20000 });

      // 1. Two options; an old "au" falls back to UFC when the switch is drawn.
      assert.deepEqual(await page.$$eval('.fights-promo-seg', b => b.map(x => x.textContent.trim())), ['UFC', 'Elsewhere']);
      await page.evaluate(() => { window.BEFNFightsUI.promotion = 'au'; });
      await page.click('[data-fights-view="upcoming"]');
      assert.equal(await page.evaluate(() => window.BEFNFightsUI.promotion), 'ufc');
      assert.deepEqual(await page.$$eval('.fights-promo-seg.is-active', b => b.map(x => x.textContent.trim())), ['UFC']);

      // Upcoming: open a UFC card with sections, then its first bout's snapshot.
      await page.waitForFunction(() => window.BEFNMMAFilter.isReady());
      const ok = await page.evaluate(() => {
        const d = [...document.querySelectorAll('details[data-upcoming-card]')].find(x => /^ufc-/.test(x.dataset.upcomingCard) && x.querySelector('.befn-seg'));
        if (!d) return false; d.open = true; d.scrollIntoView(); return true;
      });
      assert.ok(ok, 'a UFC card with Main card and Prelims');
      // 3. One card-section switch: same control, legible count, accent on the active one.
      const seg = await page.evaluate(() => {
        const b = document.querySelector('details[data-upcoming-card][open] .befn-seg > .befn-seg-btn.is-active'), n = b.querySelector('.befn-seg-n'), cs = getComputedStyle(b), ns = getComputedStyle(n);
        return { font: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight, tt: cs.textTransform, bg: cs.backgroundColor, nSize: ns.fontSize, nOpacity: ns.opacity, nColor: ns.color };
      });
      assert.match(seg.font, /Inter/); assert.equal(seg.size, '14px'); assert.equal(seg.tt, 'none');
      assert.equal(seg.bg, 'rgb(179, 0, 27)', 'blood red on the active section'); assert.equal(seg.nSize, '14px'); assert.equal(seg.nOpacity, '1');
      // 4. One chevron: the card's summary and the snapshot toggle use the shared SVG, turned when open.
      assert.ok(await page.$('details[data-upcoming-card][open] > summary .befn-chev'));
      assert.match(await page.$eval('details[data-upcoming-card][open] > summary .befn-chev', e => getComputedStyle(e).transform), /matrix\(-1, .*-1/);
      await page.evaluate(() => { const s = document.querySelector('details[data-upcoming-card][open] article.result-bout-compact > .befn-fight-snapshot'); s.open = true; });
      await page.waitForSelector('details[data-upcoming-card][open] .befn-fight-snapshot[open] .sb-rows', { timeout: 15000 });
      const upToggle = await page.$eval('details[data-upcoming-card][open] .befn-fight-snapshot[open] > summary', s => { const c = getComputedStyle(s); return [s.textContent.trim(), c.fontSize, c.fontWeight, c.color, c.textTransform, !!s.querySelector('svg.befn-chev')]; });
      // 5. The upcoming tape rows use the shared renderer.
      assert.ok(await page.$('details[data-upcoming-card][open] .befn-fight-snapshot[open] .sb-tape .sb-rows .sb-row'));
      assert.ok(await noSideScroll(page), 'no sideways scroll on Upcoming at ' + width);

      // Results: open the newest UFC card and its main event's snapshot.
      await page.click('[data-fights-view="results"]');
      await page.waitForSelector('details[data-result-event]', { timeout: 20000 });
      await page.evaluate(() => { const d = [...document.querySelectorAll('details[data-result-event]')].find(x => /^ufc-/.test(x.dataset.resultEvent)); d.open = true; d.scrollIntoView(); });
      await page.waitForSelector('details[data-result-event][open] article.result-bout-compact.is-completed > .befn-fight-snapshot');
      assert.ok(await page.$('details[data-result-event][open] > summary .rxp-open .befn-chev'), 'Card / Close use the chevron');
      assert.doesNotMatch(await page.$eval('details[data-result-event][open] > summary .rxp-open', e => e.textContent), /[⌄⌃]/);
      assert.ok(await page.$('details[data-result-event][open] .befn-seg > .befn-seg-btn > .befn-seg-n'), 'the same section switch on Results');
      const resSeg = await page.$eval('details[data-result-event][open] .befn-seg > .befn-seg-btn.is-active', b => { const c = getComputedStyle(b); return [c.fontSize, c.fontWeight, c.textTransform, c.backgroundColor]; });
      assert.deepEqual(resSeg, [seg.size, seg.weight, seg.tt, seg.bg], 'Results and Upcoming switches match');
      await page.evaluate(() => { const a = document.querySelector('details[data-result-event][open] article.result-bout-compact.is-completed'); a.querySelector(':scope > .befn-fight-snapshot').open = true; });
      await page.waitForSelector('details[data-result-event][open] .befn-fight-snapshot[open] .befn-snapshot-body', { timeout: 15000 });
      await page.waitForTimeout(300);
      const res = await page.evaluate(() => {
        const s = document.querySelector('details[data-result-event][open] .befn-fight-snapshot[open]'), body = s.querySelector('.befn-snapshot-body'), sum = s.querySelector(':scope > summary'), c = getComputedStyle(sum);
        return { hero: !!body.querySelector('.sr-hero,.sr-chipline,.sr-stage'), oldTape: !!body.querySelector('.sr-trow'), toggle: [sum.textContent.trim(), c.fontSize, c.fontWeight, c.color, c.textTransform, !!sum.querySelector('svg.befn-chev')], shared: !!body.querySelector('.sr-tape .sb-rows .sb-row') || !body.querySelector('.sr-tape') };
      });
      // 2. No repeated photos, names, records, result line or chips in the row's snapshot.
      assert.equal(res.hero, false, 'no poster hero inside a result row'); assert.equal(res.oldTape, false); assert.ok(res.shared, 'the shared tape rows');
      assert.deepEqual(res.toggle, upToggle, 'the same snapshot toggle on Results and Upcoming');
      assert.ok(await noSideScroll(page), 'no sideways scroll on Results at ' + width);

      // AUS / NZ marker: on the bout, beside the name, and the name still reads without it.
      const marked = await page.evaluate(() => [...document.querySelectorAll('.result-contender-info .befn-local')].map(x => x.textContent));
      assert.ok(marked.every(x => x === 'AUS' || x === 'NZ'));
      assert.deepEqual(errors, [], 'no page errors at ' + width);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log('Fights polish in the browser (390 and 1280 px): switch, markers, section switch, chevron, snapshot toggle, result snapshot passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
