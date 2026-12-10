/* "Who wins?" fight-night card (assets/who-wins.js; owner, 8 Dec 2026): the call, the weight edge, past fighters and
 * search, checked on the saved data files. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ctx = { window: {}, console };
vm.runInNewContext(fs.readFileSync('assets/who-wins.js', 'utf8'), ctx);
const M = ctx.window.BEFNWhoWins._model;
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const weights = read('data/ufc-who-wins-weights.json');
const data = {
  alltime: read('data/ufc-stats/alltime.json'), former: read('data/ufc-stats/former-search.json'),
  board: read('data/ufc-stats/leaderboards.json'), weights
};
const pool = M.buildPool(data);

test('the weight edge is fitted from the saved UFC bouts and the file is current', () => {
  assert.ok(weights.edgePerDivision > 0 && weights.edgePerDivision < 0.5, 'a modest edge per division');
  assert.ok(weights.fitBouts > 1000, 'fitted on more than a thousand bouts');
  assert.ok(weights.evidence.men['1'][1] > 1000);
  assert.equal(execFileSync('python3', ['scripts/build-ufc-who-wins-weights.py', '--check']).toString().trim(), 'ok');
});

test('edge labels, never a percentage', () => {
  assert.equal(M.edgeLabel(0.1), 'Too close to call');
  assert.equal(M.edgeLabel(0.4), 'Slight edge');
  assert.equal(M.edgeLabel(1.0), 'Clear edge');
  assert.equal(M.edgeLabel(2), 'Big favourite');
});

test('the way a fighter most often wins, ties going knockout, submission, decision', () => {
  assert.equal(M.methodOf({ wins: 18, ko: 3, sub: 8 }), 'sub');
  assert.equal(M.methodOf({ wins: 9, ko: 6, sub: 1 }), 'ko');
  assert.equal(M.methodOf({ wins: 13, ko: 2, sub: 5 }), 'dec');
  assert.equal(M.methodOf({ wins: 6, ko: 2, sub: 2 }), 'ko');
  assert.equal(M.methodOf({ wins: 0, ko: 0, sub: 0 }), 'dec');
});

test('past fighters at their best, active fighters now', () => {
  const khabib = pool.get('khabib-nurmagomedov'), gsp = pool.get('georges-st-pierre'), islam = pool.get('islam-makhachev');
  assert.equal(khabib.era, 'peak');
  assert.equal(khabib.ovr, data.former.fighters['khabib-nurmagomedov'][0]);
  assert.equal(gsp.div, 'welterweight', 'a past fighter is placed in the division of most of their UFC fights');
  assert.equal(islam.era, 'now');
  const now = M.asMode(islam, 'now').attrs, peak = M.asMode(islam, 'peak').attrs;
  assert.deepEqual(Array.from(now, x => x[0]), ['Striking', 'Grappling', 'Wrestling', 'Results'], 'BEFN skill ratings, not home-made attributes');
  assert.ok([...now, ...peak].every(([, v]) => v == null || (v >= 1 && v <= 99.9)));
  peak.forEach(([, v], i) => assert.ok(v >= now[i][1], 'a peak skill is never below the rating now'));
  assert.deepEqual(Array.from(M.asMode(khabib, 'now').attrs, x => x[1]), data.weights.peakSkills['khabib-nurmagomedov'], 'retired: peak skills');
  assert.ok(pool.size > 1500, 'active and past fighters are both pickable');
});

test('search finds fighters by any part of the name, best rated first', () => {
  assert.equal(M.search(pool, 'khabib')[0].slug, 'khabib-nurmagomedov');
  assert.equal(M.search(pool, 'st-pierre')[0].slug, 'georges-st-pierre');
  assert.equal(M.search(pool, '').length, 0);
  assert.ok(M.search(pool, 'silva').length <= 8);
});

test('the heavier fighter gets the fitted edge per division, two apart flagged, three apart no call', () => {
  const f = (slug, div, ovr, pool_ = 'men') => ({ slug, name: slug, div, ovr, pool: pool_, totals: { wins: 1, ko: 1, sub: 0 } });
  const same = M.call(f('a', 'lightweight', 80), f('b', 'lightweight', 80), weights);
  assert.equal(same.steps, 0);
  assert.equal(same.label, 'Too close to call');
  const one = M.call(f('a', 'lightweight', 80), f('b', 'welterweight', 80), weights);
  assert.equal(one.steps, 1);
  assert.equal(one.fav.slug, 'b');
  assert.ok(Math.abs(M.lo(one.ovrB) - M.lo(80) - weights.edgePerDivision) < 1e-9);
  const two = M.call(f('a', 'middleweight', 80), f('b', 'heavyweight', 80), weights);
  assert.equal(two.steps, 2);
  assert.ok(two.ovrB > one.ovrB);
  assert.match(M.call(f('a', 'flyweight', 80), f('b', 'welterweight', 80), weights).none, /4 divisions apart.*no call/);
  assert.match(M.call(f('a', 'flyweight', 80), f('b', 'womens-flyweight', 80, 'women'), weights).none, /separate pools/);
  assert.match(M.call(f('a', 'flyweight', 80), f('a', 'flyweight', 80), weights).none, /two different/);
});

test('Makhachev against Topuria: a clear edge by submission, reasons from their UFC numbers', () => {
  const c = M.call(M.asMode(pool.get('ilia-topuria'), 'now'), M.asMode(pool.get('islam-makhachev'), 'now'), weights);
  assert.equal(c.fav.slug, 'islam-makhachev');
  assert.equal(c.method, 'sub');
  assert.equal(c.steps, 1, 'lightweight against welterweight');
  const r = M.reasons(c);
  assert.equal(r.length, 4);
  assert.equal(r[0][0], 'Striking: Topuria');
  assert.equal(r[1][0], 'Wrestling: Makhachev');
  assert.match(r[3][1], /of Makhachev’s 18 UFC wins are submissions/);
});

test('short names keep particles', () => {
  assert.equal(M.shortName('Junior dos Santos'), 'dos Santos');
  assert.equal(M.shortName('Ilia Topuria'), 'Topuria');
  assert.equal(M.shortName('Georges St-Pierre'), 'St-Pierre');
});

test('Now or Peak: active fighters switch, retired fighters stay at their best', () => {
  const topuria = pool.get('ilia-topuria'), khabib = pool.get('khabib-nurmagomedov');
  assert.equal(M.asMode(topuria, 'now').ovr, topuria.nowOvr);
  assert.equal(M.asMode(topuria, 'now').shown, 'now');
  const peak = M.asMode(topuria, 'peak');
  assert.equal(peak.shown, 'peak');
  assert.ok(peak.ovr >= topuria.nowOvr, 'a peak is never below the rating now');
  assert.ok(peak.shownYear >= 2020);
  assert.equal(M.asMode(khabib, 'now').shown, 'peak', 'retired fighters have no Now');
  assert.equal(M.asMode(khabib, 'now').ovr, M.asMode(khabib, 'peak').ovr);
});

test('clips only show the two fighters picked (owner: "When penn is selected i get vids of other people")', () => {
  const clips = read('data/ufc-ko-clips.json').clips;
  const isSub = c => c.finish === 'sub';
  ctx.window.BEFNKoClips = { isSub, all: () => clips,
    forFighter: s => clips.filter(c => c.winnerSlug === s), knockouts: () => clips.filter(c => !isSub(c)),
    submissions: () => clips.filter(isSub) };
  const penn = { slug: 'bj-penn', name: 'BJ Penn' }, brady = { slug: 'sean-brady', name: 'Sean Brady' };
  const ko = M.clipFor(penn, brady, 'ko');
  assert.equal(ko.own, false, 'Penn has no knockout clip of his own');
  assert.equal(ko.clip.loserSlug, 'sean-brady', 'so it shows Brady being stopped');
  assert.equal(M.clipFor(brady, penn, 'sub').clip.winnerSlug, 'sean-brady', "Brady's own submission");
  assert.equal(M.clipFor(penn, { slug: 'nobody-x', name: 'X' }, 'ko'), null, 'no clip rather than someone else\'s');
  assert.equal(M.clipFor(brady, penn, 'dec'), null);
  delete ctx.window.BEFNKoClips;
});
