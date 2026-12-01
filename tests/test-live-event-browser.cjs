'use strict';
// Automated live view in a real browser at 390 and 1280 px (owner, 1 Dec 2026). Serves this checkout at
// https://befn.test with the live fixtures (tests/fixtures/live/) in place of the feeds, a mocked clock in the middle
// of the card, and every other host blocked. Checks the Overview entry, the live view, polling that starts and stops
// with the view, the fallback to Results after the window, and no animation. Screenshots go to LIVE_SHOTS if set.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const fx = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/live', f), 'utf8'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SHOTS = process.env.LIVE_SHOTS || '';
const card = fx('upcoming.json').events[0];
const realUp = JSON.parse(fs.readFileSync(path.join(root, 'data/upcoming-cards.json'), 'utf8'));
// The real upcoming file with the fixture card in place of any real card on the same night.
const upcoming = Object.assign({}, realUp, { events: realUp.events.filter(e => e.date !== card.date).concat([card]) });
const realResults = JSON.parse(fs.readFileSync(path.join(root, 'data/results.json'), 'utf8'));
const finished = fx('results-finished.json');
const resultsAfter = Object.assign({}, realResults, { events: realResults.events.concat(finished.events), results: realResults.results.concat(finished.results) });

async function open(browser, width, at, feeds) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', timezoneId: 'Australia/Sydney', locale: 'en-AU', reducedMotion: 'reduce' });
  const hits = { live: 0 };
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname !== 'befn.test') return r.abort();
    let p = decodeURIComponent(u.pathname); if (p === '/') p = '/index.html';
    const json = body => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (p === '/data/upcoming-cards.json') return json(upcoming);
    if (p === '/data/live-results.json') { hits.live++; return json(feeds.live); }
    if (p === '/data/results.json') return json(feeds.results || realResults);
    if (p === '/data/ufc-prediction-log.json') return json(fx('prediction-log.json'));
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.clock.install({ time: new Date(at) });
  return { ctx, page, errors, hits };
}
const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1280]) {
      const feeds = { live: fx('live-results.json') };
      const { ctx, page, errors, hits } = await open(browser, width, '2026-12-05T18:45:00Z', feeds);
      await page.goto('https://befn.test/#home');
      await page.evaluate(() => window.BEFNSport.set('mma'));
      await page.goto('https://befn.test/#home');

      // 1. MMA Overview: the static "Live now" entry, first, in the accent colour.
      await page.waitForSelector('.sov-mma .sov-live .lv-entry', { timeout: 20000 });
      const entry = await page.$eval('.lv-entry', a => ({ text: a.textContent, href: a.getAttribute('href'), k: getComputedStyle(a.querySelector('.lv-entry-k')).color, first: a.closest('.sov').firstElementChild.classList.contains('sov-live') }));
      assert.match(entry.text, /Live now/); assert.match(entry.text, /Main card · started 5:00\s?am AEDT/i);
      assert.equal(entry.href, '#fights/live/' + card.id); assert.equal(entry.k, 'rgb(179, 0, 27)'); assert.ok(entry.first);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'overview-' + width + '.png') });

      // 2. The live view.
      await page.click('.lv-entry');
      await page.waitForSelector('#lv-root .lv.is-live', { timeout: 20000 });
      await page.waitForFunction(() => document.querySelectorAll('#lv-root .fp-review').length >= 3, null, { timeout: 15000 });
      const v = await page.evaluate(() => ({
        hash: location.hash,
        tab: [...document.querySelectorAll('.fights-view-tab')].map(t => t.textContent.trim() + (t.classList.contains('is-active') ? '*' : '')),
        tabColor: getComputedStyle(document.querySelector('.fights-view-tab.lv-tab')).backgroundColor,
        head: document.querySelector('.lv-head').textContent,
        stamp: document.querySelector('.lv-stamp').textContent,
        segs: [...document.querySelectorAll('.lv-seg')].map(s => s.querySelector('.lv-seg-h').textContent),
        states: [...document.querySelectorAll('.lv-bout')].map(b => b.className.match(/is-(result|awaiting|upcoming)/)[1]),
        mainPick: document.querySelector('[data-lv-bout="m1"] .fp-review')?.textContent || '',
        p1: document.querySelector('[data-lv-bout="p1"]').textContent,
        anims: document.getAnimations().length
      }));
      assert.equal(v.hash, '#fights/live/' + card.id);
      assert.deepEqual(v.tab, ['Upcoming', 'Results', 'Live now*', 'Fight film']);
      assert.equal(v.tabColor, 'rgb(179, 0, 27)', 'blood red Live now tab');
      assert.match(v.head, /Live now/); assert.match(v.head, /Now: Main card/); assert.match(v.head, /5 of 7 results in/);
      assert.match(v.stamp, /^Updated 5:42\s?am AEDT · UFC\.com$/i);
      assert.match(v.segs[0], /Main card\s*5:00\s?am AEDT\s*On now/i); assert.match(v.segs[1], /Prelims\s*2:00\s?am AEDT/i); assert.match(v.segs[2], /Early prelims\s*1:00\s?am AEDT/i);
      assert.deepEqual(v.states, ['awaiting', 'awaiting', 'result', 'result', 'result', 'result', 'result']);
      assert.match(v.mainPick, /Magomedov 65%/); assert.doesNotMatch(v.mainPick, /Correct|Missed/);
      assert.match(v.p1, /KO\/TKO\s*R2 · 3:14/); assert.match(v.p1, /Correct/);
      assert.equal(v.anims, 0, 'no animation on the live view');
      assert.ok(await noSideScroll(page), 'no sideways scroll at ' + width);
      if (SHOTS) {
        await page.screenshot({ path: path.join(SHOTS, 'live-' + width + '.png') });
        await page.screenshot({ path: path.join(SHOTS, 'live-' + width + '-full.png'), fullPage: true });
      }

      // 3. Polling: the next minute brings the main event's result; the pick turns into a verdict.
      const before = hits.live;
      feeds.live = JSON.parse(JSON.stringify(feeds.live));
      feeds.live.updatedAt = feeds.live.events[0].checkedAt = '2026-12-05T18:46:00Z';
      feeds.live.events[0].results.push({ boutId: 'm1', fighters: ['Israel Adesanya', 'Shara Magomedov'], winner: 1, status: 'completed', method: 'KO/TKO (punches)', round: 2, time: '1:11', source: 'https://www.ufc.com/news/ufc-fight-night-adesanya-vs-magomedov-results' });
      await page.clock.fastForward(61000);
      await page.waitForFunction(() => /6 of 7 results in/.test(document.querySelector('.lv-head').textContent), null, { timeout: 15000 });
      assert.ok(hits.live > before, 'polled the live feed');
      const after = await page.evaluate(() => ({ m1: document.querySelector('[data-lv-bout="m1"]').textContent, stamp: document.querySelector('.lv-stamp').textContent }));
      assert.match(after.m1, /Magomedov\s*W/); assert.match(after.m1, /Correct/); assert.match(after.stamp, /5:46\s?am/i);
      // Leaving the view stops polling.
      await page.click('[data-fights-view="upcoming"]');
      const idle = hits.live;
      await page.clock.fastForward(5 * 60 * 1000);
      await page.waitForTimeout(300);
      assert.equal(hits.live, idle, 'no polling away from the live view');
      assert.deepEqual(errors, [], 'no page errors at ' + width);
      await ctx.close();
    }

    // 4. After the window: no entry and no "Live now". Until the finished card reaches Results the live link keeps the
    // feed's final snapshot, marked finished and no longer polled; once Results has the card it opens Results instead.
    for (const [at, results, why] of [['2026-12-06T01:00:00Z', realResults, 'window over'], ['2026-12-05T21:00:00Z', resultsAfter, 'finished card imported']]) {
      const feeds = { live: fx('live-results.json'), results };
      const { ctx, page, errors, hits } = await open(browser, 390, at, feeds);
      await page.goto('https://befn.test/#home');
      await page.evaluate(() => window.BEFNSport.set('mma'));
      await page.goto('https://befn.test/#home');
      await page.waitForSelector('.sov-mma', { timeout: 20000 });
      await page.waitForFunction(() => window.BEFNLiveEvent._st.upcoming, null, { timeout: 20000 });
      assert.equal(await page.$('.lv-entry'), null, 'no Live now entry: ' + why);
      await page.goto('https://befn.test/#fights/live/' + card.id);
      if (results === realResults) {
        await page.waitForSelector('#lv-root .lv', { timeout: 20000 });
        const t = await page.$eval('#lv-root', e => e.textContent);
        assert.match(t, /Event finished · full results card to follow/); assert.doesNotMatch(t, /Live now/);
        assert.equal(await page.$('.lv-tab'), null, 'no red Live now tab: ' + why);
        const n = hits.live; await page.clock.fastForward(3 * 60 * 1000); await page.waitForTimeout(300);
        assert.equal(hits.live, n, 'no polling after the window');
      } else {
        await page.waitForFunction(() => location.hash === '#fights/results', null, { timeout: 20000 });
        await page.waitForSelector('#results-content', { timeout: 20000 });
        assert.equal(await page.$('[data-fights-view="live"]'), null, 'no live tab: ' + why);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log('Live event view in the browser (390 and 1280 px): entry, live view, polling start and stop, fallback passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
