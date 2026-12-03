/* "Also soon" (owner, 2 Dec 2026): one line on each sport's Overview naming a major event in another sport in the
   next 10 days, chosen by the retired front page's hero rule; nothing when there is none. */
const assert = require('assert');
const fs = require('fs'), path = require('path');
const O = require('../assets/sport-overview.js');
const A = require('../assets/also-soon.js');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = { esc };
const now = Date.parse('2026-12-02T03:00:00Z');
const ev = (id, sport, date, fighters, note, extra) => Object.assign({ id, sport, date, title: fighters.join(' vs '), promotion: sport === 'mma' ? 'UFC' : 'Matchroom', location: 'Somewhere',
  bouts: [{ section: 'main', fighters, division: 'Heavyweight', note }] }, extra || {});
const fury = ev('fury-joshua-2026-12-11', 'boxing', '2026-12-11', ['Tyson Fury', 'Anthony Joshua'], 'Main event');
const ufc = ev('ufc-335-2026-12-12', 'mma', '2026-12-12', ['Charles Oliveira', 'Diego Lopes'], 'BMF title');
const fightNight = ev('ufc-fn-2026-12-05', 'mma', '2026-12-05', ['Israel Adesanya', 'Shara Magomedov'], 'Main event');
const featured = { boxing: ['fury-joshua-2026-12-11'], mma: [] };

// Sumo calendar, moved from the retired front page: the second Sunday, and the latest finished basho with the next one.
assert.strictEqual(A.bashoStart('202701'), '2027-01-10'); assert.strictEqual(A.bashoStart('202611'), '2026-11-08');
const index = { basho: [
  { bashoId: '202609', endDate: '2026-09-27T00:00:00Z', makuuchiChampion: 'Onosato', makuuchiChampionRecord: { wins: 12, losses: 3 } },
  { bashoId: '202611', endDate: '2026-11-22T00:00:00Z', makuuchiChampion: 'Onosato', makuuchiChampionRecord: { wins: 13, losses: 2 } },
  { bashoId: '202701', endDate: '2027-01-24T00:00:00Z', makuuchiChampion: null }] };
const releases = { releases: { '202701': { date: '2026-12-21' } } };
const sm = A.sumoSummary(index, releases, now);
assert.strictEqual(sm.last.id, '202611'); assert.strictEqual(sm.last.record, '13–2');
assert.strictEqual(sm.next.id, '202701'); assert.strictEqual(sm.next.start, '2027-01-10'); assert.strictEqual(sm.next.banzuke, '2026-12-21');
assert.strictEqual(A.sumoSummary({ basho: [] }, releases, now), null);

// Shown: the owner's featured boxing fight, 9 days away, on the MMA Overview; it links to Boxing's Fights page.
const ctx = { now, events: [fury, ufc, fightNight], featured, sumoIndex: index, sumoReleases: releases };
let x = A.pick(ctx, 'mma', O);
assert.strictEqual(x.sport, 'boxing'); assert.strictEqual(x.title, 'Fury vs Joshua');
const line = A.html(x, h);
// No poster held: the plain line, no image and no placeholder.
assert.strictEqual(line, '<a class="sov-next sov-also sov-also-boxing" href="index.html?sport=boxing#fights" data-area="boxing" data-area-hash="#fights"><span class="sov-also-copy"><span class="sov-k">Also soon</span><b>Fury vs Joshua</b><span class="sov-next-when">Boxing · Fri 11 Dec</span></span></a>');
// The official poster BEFN holds (assets/local-posters.js, as the Overview heroes use), flush on the left, portrait first,
// with the alt the Coming up cards use and the poster's recorded credit as its title (owner, 2 Dec 2026).
const posters = require('vm').runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'assets/local-posters.js'), 'utf8') + ';window.BEFNLocalPosters', { window: {} });
const withPoster = { esc, poster: id => posters[id] || null };
const fj = posters['fury-joshua-2026-12-11'].portrait;
assert.strictEqual(A.html(x, withPoster), '<a class="sov-next sov-also sov-also-boxing has-art" href="index.html?sport=boxing#fights" data-area="boxing" data-area-hash="#fights">' +
  '<span class="sov-also-art"><img src="' + fj.url + '" alt="Fury vs Joshua official event poster" title="' + esc(fj.credit) + '"></span>' +
  '<span class="sov-also-copy"><span class="sov-k">Also soon</span><b>Fury vs Joshua</b><span class="sov-next-when">Boxing · Fri 11 Dec</span></span></a>');
assert.strictEqual(A.posterOf({ id: 'x' }, { poster: () => ({ portrait: { url: 'https://evil.example/p.webp' } }) }), null, 'BEFN poster files only');
assert.strictEqual(A.posterOf({ id: 'x' }, { poster: () => ({ landscape: { url: 'assets/img/posters/x-landscape.webp', credit: 'C' } }) }).src, 'assets/img/posters/x-landscape.webp');
assert.ok(A.html(A.pick(ctx, 'boxing', O), withPoster).includes('assets/img/posters/ufc-335-2026-12-12-portrait.webp'), 'UFC 335 has its poster');
// On the Boxing Overview: the MMA title fight (UFC 335, 10 days away), never a boxing fight.
x = A.pick(ctx, 'boxing', O);
assert.strictEqual(x.sport, 'mma'); assert.strictEqual(x.title, 'Oliveira vs Lopes'); assert.match(A.html(x, h), /MMA · Sat 12 Dec/);
// On the Sumo Overview: boxing or MMA, the soonest first.
assert.strictEqual(A.pick(ctx, 'sumo', O).sport, 'boxing');

// Hidden: further than 10 days, or not major (a non-title card is the old hero's "soonest card" fallback, not a headliner).
assert.strictEqual(A.pick({ now, events: [ev('far', 'boxing', '2026-12-13', ['A B', 'C D'], 'WBC world title')], featured: {} }, 'mma', O), null, '11 days away');
assert.strictEqual(A.pick({ now, events: [fightNight], featured: {} }, 'boxing', O), null, 'a UFC Fight Night without a title is not major');
assert.strictEqual(A.pick({ now, events: [ev('elim', 'boxing', '2026-12-04', ['A B', 'C D'], 'IBF world title eliminator')], featured: {} }, 'mma', O), null, 'an eliminator is not a title fight');
assert.strictEqual(A.pick({ now, events: [fury], featured: {} }, 'mma', O), null, 'Fury vs Joshua is major only through the owner\'s list');
assert.strictEqual(A.pick({ now, events: [], featured, sumoIndex: index, sumoReleases: releases }, 'mma', O), null, 'no data: no line');
assert.strictEqual(A.html(null, h), '', 'nothing drawn');
assert.strictEqual(A.pick({ now, events: [ev('past', 'boxing', '2026-12-01', ['A B', 'C D'], 'WBC world title')], featured: {} }, 'mma', O), null, 'a fight that has happened');
// The window uses the same rule as the hero: the strongest title fight in the window, then the soonest.
x = A.pick({ now, events: [ev('t1', 'boxing', '2026-12-05', ['A One', 'B Two'], 'WBA world title'), ev('t2', 'boxing', '2026-12-08', ['C Three', 'D Four'], 'WBA/WBC/WBO world title unification')], featured: {} }, 'mma', O);
assert.strictEqual(x.title, 'Three vs Four');

// Sumo is a source on the Boxing and MMA Overviews, from day 1 (when within 10 days) to day 15.
const jan = Date.parse('2027-01-03T03:00:00Z');
x = A.pick({ now: jan, events: [], featured: {}, sumoIndex: index, sumoReleases: releases }, 'boxing', O);
assert.strictEqual(x.sport, 'sumo'); assert.strictEqual(A.html(x, withPoster), '<a class="sov-next sov-also sov-also-sumo" href="sumo.html#home"><span class="sov-also-copy"><span class="sov-k">Also soon</span><b>January basho, Tokyo</b><span class="sov-next-when">Sumo · Sun 10 Jan</span></span></a>', 'a basho has no poster: no image');
assert.match(A.html(A.pick({ now: Date.parse('2027-01-14T03:00:00Z'), events: [], featured: {}, sumoIndex: index, sumoReleases: releases }, 'mma', O), h), /Sumo · on now, day 5/);
assert.strictEqual(A.pick({ now: Date.parse('2026-12-20T03:00:00Z'), events: [], featured: {}, sumoIndex: index, sumoReleases: releases }, 'mma', O), null, 'a basho 21 days away');
assert.strictEqual(A.pick({ now: jan, events: [], featured: {}, sumoIndex: index, sumoReleases: releases }, 'sumo', O), null, 'never sumo on the Sumo Overview');
// At most one: a fight sooner than the basho wins.
x = A.pick({ now: jan, events: [ev('ja', 'mma', '2027-01-05', ['A One', 'B Two'], 'UFC lightweight title')], featured: {}, sumoIndex: index, sumoReleases: releases }, 'boxing', O);
assert.strictEqual(x.sport, 'mma');

// Names are escaped.
assert.match(A.html({ sport: 'boxing', title: '<b>x</b>', date: '2026-12-11', href: 'index.html?sport=boxing#fights' }, h), /&lt;b&gt;x&lt;\/b&gt;/);

// The pages: the Overview draws the line from the data it already has; the Sumo Overview leaves a slot for it.
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'assets/app-inline-2.js'), 'utf8');
assert.match(app, /window\.BEFNAlsoSoon\.pick\(\{now,events:landing\.events,featured:landing\.featured,sumoIndex:landing\.sumoIndex,sumoReleases:landing\.sumoReleases\},activeSport\(\)\)/);
const index_ = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.ok(index_.indexOf('assets/also-soon.js?v=') > index_.indexOf('assets/sport-overview.js?v=') && index_.indexOf('assets/also-soon.js?v=') < index_.indexOf('assets/app-inline-2.js?v='));
const sumoJs = fs.readFileSync(path.join(root, 'assets/sumo.js'), 'utf8');
assert.match(sumoJs, /afterHero:nextBanzukeCard\(home\.headline\.next\)\+alsoSoon\(\)/);
const sumoHtml = fs.readFileSync(path.join(root, 'sumo.html'), 'utf8');
assert.ok(sumoHtml.includes('assets/sport-overview.js?v=') && sumoHtml.includes('assets/also-soon.js?v=') && sumoHtml.includes('assets/also-soon.css?v='));
// Styles use the DIRECTION.md tokens only.
const css = fs.readFileSync(path.join(root, 'assets/also-soon.css'), 'utf8');
for (const hex of css.match(/#[0-9a-f]{3,6}\b/gi) || []) assert.ok(['#b3001b', '#e0a400', '#2a4a8f', '#d8dee5', '#14181c', '#5b565d', '#fff'].includes(hex.toLowerCase()), hex);
console.log('also soon: ok');
