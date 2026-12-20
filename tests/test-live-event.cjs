'use strict';
// Automated live view (owner, 1 Dec 2026; assets/live-event.js): window, partial results, segment switching, the
// pre-fight pick before and Correct / Missed after, never an invented result, the fallback to Results, the route, and a
// service worker that never answers for the live feed. Fixtures: tests/fixtures/live/.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const L = require('../assets/live-event.js');
const P = require('../assets/fight-predictions.js');
const R = require('../assets/fights-route.js');
const fx = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/live', f), 'utf8'));
const up = fx('upcoming.json'), live = fx('live-results.json'), none = fx('results-empty.json'), fin = fx('results-finished.json'), log = fx('prediction-log.json');
const card = up.events[0], T = s => Date.parse(s);
const h = { clock: iso => new Date(iso).toISOString().slice(11, 16) + 'Z', pic: () => '', pick: (id, names, result) => P.reviewHTML(P.pickReview(log, id, names, result)) };

// 1. Window: first segment start to main card start + 6 h; UFC only; official times needed.
assert.deepEqual(L.windowOf(card), { start: T('2026-12-05T14:00:00Z'), mainStart: T('2026-12-05T18:00:00Z'), end: T('2026-12-06T00:00:00Z') });
assert.equal(L.windowOf(up.events[1]), null, 'boxing is out of scope');
assert.equal(L.windowOf(up.events[2]), null, 'no official times, no live view');
assert.equal(L.stateOf(card, T('2026-12-05T13:59:59Z'), none), 'before');
assert.equal(L.stateOf(card, T('2026-12-05T14:00:00Z'), none), 'live');
assert.equal(L.stateOf(card, T('2026-12-05T23:59:59Z'), none), 'live');
assert.equal(L.stateOf(card, T('2026-12-06T00:00:00Z'), none), 'after');
assert.equal(L.stateOf(card, T('2026-12-05T20:00:00Z'), fin), 'after', 'a finished card in Results ends the live view early');
assert.deepEqual(L.liveCards(up, T('2026-12-05T18:30:00Z'), none).map(c => c.id), ['ufc-livetest-2026-12-05']);
assert.deepEqual(L.liveCards(up, T('2026-12-05T12:00:00Z'), none), []);
assert.deepEqual(L.liveCards(up, T('2026-12-06T01:00:00Z'), none), []);
assert.equal(L.nextBoundary(up, T('2026-12-05T12:00:00Z')), T('2026-12-05T14:00:00Z'));
assert.equal(L.nextBoundary(up, T('2026-12-05T18:30:00Z')), T('2026-12-06T00:00:00Z'));

// 2. Segment switching by the clock.
const seg = iso => (L.currentSegment(card, T(iso)) || {}).section || null;
assert.equal(seg('2026-12-05T13:00:00Z'), null);
assert.equal(seg('2026-12-05T14:10:00Z'), 'early');
assert.equal(seg('2026-12-05T15:00:00Z'), 'prelims');
assert.equal(seg('2026-12-05T19:00:00Z'), 'main');
const m1 = L.model(card, T('2026-12-05T15:30:00Z'), { schema: 1, events: [] }, none);
assert.deepEqual(m1.groups.map(g => [g.section, g.current]), [['main', false], ['prelims', true], ['early', false]]);
assert.deepEqual(m1.groups.map(g => g.bouts.map(b => b.state)), [['upcoming', 'upcoming', 'upcoming'], ['awaiting', 'awaiting'], ['awaiting', 'awaiting']]);
assert.equal(m1.checkedAt, null);
assert.match(L.viewHTML(m1, h), /Waiting for the first results from UFC\.com/);

// 3. Partial results mid-event: five of seven in, two main-card bouts still without a result; nothing invented.
const now = T('2026-12-05T18:45:00Z');
const m = L.model(card, now, live, none);
assert.equal(m.state, 'live');
assert.equal(m.current.section, 'main');
assert.equal(m.done, 5); assert.equal(m.total, 7);
const bout = id => m.groups.flatMap(g => g.bouts).find(b => b.id === id);
assert.equal(bout('m1').state, 'awaiting'); assert.equal(bout('m1').result, null);
assert.equal(bout('m2').state, 'awaiting');
assert.deepEqual([bout('m3').state, bout('m3').result.winner, bout('m3').result.round, bout('m3').result.time], ['result', 1, 1, '0:48']);
assert.equal(bout('e2').result.winner, 0, 'accented names still match');
assert.deepEqual(bout('m1').position, 'Main event'); assert.deepEqual(bout('m2').position, 'Co-main event');
const html = L.viewHTML(m, h);
assert.match(html, /Live now/);
assert.match(html, /Now: Main card/);
assert.match(html, /Updated 18:42Z · UFC\.com/);
assert.match(html, /5 of 7 results in/);
assert.match(html, /<span class="lv-chip is-ko">KO\/TKO<\/span><span class="lv-when">R1 · 0:48<\/span>/);
assert.match(html, /is-sub">SUB/); assert.match(html, /is-dec">Split dec/);
assert.equal((html.match(/No result yet/g) || []).length, 2);
assert.doesNotMatch(html, /round[- ]by[- ]round score|10-9|scorecard/i, 'no BEFN round scoring');
assert.doesNotMatch(html, /animation|lv-pulse|blink/i);

// A feed row whose pair does not match the bout, or with no winner, is not shown as a result.
const odd = { schema: 1, events: [{ id: card.id, checkedAt: '2026-12-05T18:42:00Z', results: [
  { boutId: 'm1', fighters: ['Israel Adesanya', 'Someone Else'], winner: 0, status: 'completed', method: 'KO' },
  { boutId: 'm2', fighters: ['Ian Machado Garry', 'Yaroslav Amosov'], winner: null, status: 'completed', method: 'Draw' }] }] };
const mo = L.model(card, now, odd, none);
assert.equal(mo.groups[0].bouts[0].result, null); assert.equal(mo.groups[0].bouts[1].result, null);
// A delayed source keeps the last results and says so.
const delayed = JSON.parse(JSON.stringify(live)); delayed.events[0].feedDelayed = true;
assert.match(L.viewHTML(L.model(card, now, delayed, none), h), /source not answering, last results kept/);

// 4. Pick line: the logged pick with no verdict before the result, Correct / Missed after.
const li = id => { const at = html.indexOf('data-lv-bout="' + id + '"'); return html.slice(at, html.indexOf('</li>', at)); };
assert.match(li('m1'), /BEFN pick.*Magomedov 65%/s, 'pre-fight pick shown');
assert.doesNotMatch(li('m1'), /Correct|Missed/, 'no verdict before the result');
assert.match(li('p1'), /Riley 62%.*Correct/s, 'favourite won');
assert.match(li('p1'), /55% ends early · it ended early<\/span><em class="fp-verdict is-right">Correct/);
assert.match(li('p2'), /Filho 58%.*Missed/s, 'favourite lost');
assert.doesNotMatch(li('m2'), /BEFN pick/, 'no logged pick, no line');

// 5. Results from data/results.json count too (a card the existing pipeline holds), and the finished card ends the view.
assert.equal(L.model(card, now, { schema: 1, events: [] }, fin).state, 'after');
const mf = L.model(card, now, { schema: 1, events: [] }, fin);
assert.equal(mf.groups[0].bouts[0].result.winner, 1);
assert.match(L.viewHTML(mf, h), /Event finished · full results card to follow/);
assert.doesNotMatch(L.viewHTML(mf, h), /Live now/);

// 6. The Overview / Fights entry.
const entry = L.entryHTML(card, now, h);
assert.match(entry, /href="#fights\/live\/ufc-livetest-2026-12-05"/);
assert.match(entry, /Live now.*Main card · started 18:00Z.*Follow live/s);

// 7. Route.
assert.deepEqual(R.parse('#fights/live/ufc-livetest-2026-12-05'), { view: 'live', canonical: '#fights/live/ufc-livetest-2026-12-05', id: 'ufc-livetest-2026-12-05' });
assert.deepEqual(R.parse('#fights/live'), { view: 'live', canonical: '#fights/live', id: '' });
assert.equal(R.hashFor('live'), '#fights/live');
assert.equal(R.parse('#fights/live/%E0%A4%A').view, 'live', 'a malformed id does not throw');

// 8. The service worker never answers for the live feed (same-origin /data/ or the GitHub raw copy), so a cached copy
// can never stand in for a fresh one. The release cache name carries -live1 and the new files are in the shell.
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
// The live tag must stay in the cache name; later changes append their own tags after it.
assert.match(sw, /const CACHE_NAME = '[^']*-live1(-[a-z0-9]+)*';/);
assert.ok(sw.includes("'/assets/live-event.js'") && sw.includes("'/assets/live-event.css'"));
const listeners = {};
vm.runInNewContext(sw, { self: { addEventListener: (t, f) => { listeners[t] = f; }, location: { origin: 'https://befn.test' } }, URL, caches: {}, fetch: () => { throw Error('fetch'); }, Promise, console });
for (const url of ['https://befn.test/data/live-results.json?t=123', 'https://raw.githubusercontent.com/x/y/main/data/live-results.json?t=1', 'https://befn.test/data/results.json?t=9']) {
  let answered = false;
  listeners.fetch({ request: { method: 'GET', url, mode: 'cors' }, respondWith: () => { answered = true; } });
  assert.equal(answered, false, 'service worker leaves ' + url + ' to the network');
}
// Live results keep both copies fresh every minute: a one-minute bucket and fresh (no-store with ?t=), while other
// feeds revalidate (assets/feed-cache.js, 20 Dec 2026).
const src = fs.readFileSync(path.join(__dirname, '..', 'assets/live-event.js'), 'utf8');
assert.match(src, /newest\('data\/live-results\.json', validLive, \{ bucketMs: POLL_MS, timeoutMs: 12000, fresh: true/);
assert.equal(L.POLL_MS, 60000);
assert.match(fs.readFileSync(path.join(__dirname, '..', 'assets/feed-cache.js'), 'utf8'), /cache: fresh \? 'no-store' : 'no-cache'/);
// Same window on both sides.
assert.match(fs.readFileSync(path.join(__dirname, '..', 'scripts/refresh-live-results.py'), 'utf8'), /LIVE_AFTER_MAIN = dt\.timedelta\(hours=6\)/);
assert.equal(L.AFTER_MAIN_MS, 6 * 3600 * 1000);
// index.html loads it.
const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
assert.match(index, /assets\/live-event\.js\?v=/); assert.match(index, /assets\/live-event\.css\?v=/);
console.log('live event: ok');
