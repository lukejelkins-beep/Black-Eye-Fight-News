/* Fight predictions page and card reference (owner, 26 Nov 2026). */
const assert = require('assert');
const P = require('../assets/fight-predictions.js');
const now = Date.parse('2026-12-01T00:00:00Z');
const bout = (id, a, b, pool, win, fin, extra = {}) => ({ id, status: 'ok', pool, division: 'Middleweight', title: false,
  fighters: [{ name: a, slug: P.fold(a) }, { name: b, slug: P.fold(b) }], winProbability: [win, +(1 - win).toFixed(4)], finishProbability: fin,
  outcomes: { 'a-ko': win * fin * .7, 'a-sub': win * fin * .3, 'a-dec': win * (1 - fin), 'b-ko': (1 - win) * fin * .7, 'b-sub': (1 - win) * fin * .3, 'b-dec': (1 - win) * (1 - fin) },
  confidence: extra.low ? 'low' : 'normal', lowConfidenceFor: extra.low ? [b] : [],
  details: [{ rating: 53.01, rank: 233, rankOf: 592, age: 37.4, ufcFights: 19 }, { rating: 66.09, rank: 104, rankOf: 592, age: 32.6, ufcFights: 7 }] });
const data = { events: [
  { id: 'ev1', title: 'UFC Fight Night: A vs B', date: '2026-12-05', bouts: [bout('b1', 'Israel Adesanya', 'Shara Magomedov', 'men', .35, .42), bout('b2', 'Maycee Barber', 'Carli Judice', 'women', .51, .44, { low: true }),
    { id: 'b3', status: 'skipped', reason: 'x', fighters: [{ name: 'New One' }, { name: 'New Two' }] }] },
  { id: 'old', title: 'Past card', date: '2026-10-01', bouts: [bout('o1', 'Old A', 'Old B', 'men', .5, .5)] }] };

// Whole percentages always add up to 100.
for (const v of [[.333, .333, .334], [.125, .125, .25, .5], [.6046 * .35, .6046 * .65, .3954]]) assert.strictEqual(P.wholePercents(v).reduce((x, y) => x + y, 0), 100);

// Folding names matches the card snapshots (accents and punctuation dropped).
assert.strictEqual(P.fold('Ion Cuțelaba'), 'ioncutelaba'); assert.strictEqual(P.fold('JunYong Park'), 'junyongpark');

// A card bout finds its estimate by ids, or by names when another feed renamed the ids; skipped bouts never match.
assert(P.lookup(data, 'ev1', 'b1', ['Israel Adesanya', 'Shara Magomedov']));
assert(P.lookup(data, 'ev1', 'zz', ['Shara Magomedov', 'Israel Adesanya']), 'names match whatever the bout id');
assert.strictEqual(P.lookup(data, 'ev1', 'b1', ['Someone', 'Else']), null);
assert.strictEqual(P.lookup(data, 'ev1', 'b3', ['New One', 'New Two']), null);
assert.strictEqual(P.lookup(data, 'nope', 'b1', ['Israel Adesanya', 'Shara Magomedov']), null);

// Summary: the favourite is the one with the higher chance; the six outcomes add up to 100.
const s = P.summary(data.events[0].bouts[0]);
assert.deepStrictEqual(s.win, [35, 65]); assert.strictEqual(s.favName, 'Shara Magomedov'); assert.strictEqual(s.finish + s.distance, 100);
assert.strictEqual(Object.values(s.cells).reduce((x, y) => x + y, 0), 100);

// Card reference: favourite surname and chance, finish chance, link to the bout on the page, low confidence marked.
const ref = P.refHTML(P.lookup(data, 'ev1', 'b1', ['Israel Adesanya', 'Shara Magomedov']));
assert(/href="#predictions\/ev1--b1"/.test(ref)); assert(/Magomedov 65 percent/.test(ref)); assert(/>65%</.test(ref)); assert(/42% ends early/.test(ref)); assert(!/Low confidence|High confidence/.test(ref));
assert(/Low confidence/.test(P.refHTML(P.lookup(data, 'ev1', 'b2', ['Maycee Barber', 'Carli Judice']))));
// Confidence: high only at 70% or more with nobody flagged; a flagged fighter is low whatever the chance.
assert.strictEqual(P.tier({ confidence: 'normal', winProbability: [.3, .7] }), 'high'); assert.strictEqual(P.tier({ confidence: 'normal', winProbability: [.35, .65] }), 'normal');
assert.strictEqual(P.tier({ confidence: 'low', winProbability: [.1, .9] }), 'low');
assert(/fp-tier-high/.test(P.refHTML({ event: { id: 'e' }, bout: { ...data.events[0].bouts[0], winProbability: [.2, .8] } })));
// Photos: BEFN's own files by slug, initials underneath; drivers show only when both fighters have them.
const rowHtml = P.pageHTML(data, null, now);
assert(/assets\/img\/ufc\/israeladesanya-card\.webp/.test(rowHtml) && /class="fp-ini"[^>]*>IA</.test(rowHtml));
const withDrivers = JSON.parse(JSON.stringify(data.events[0].bouts[0])); withDrivers.details.forEach((d, i) => d.drivers = { diffPm: i ? 1.8 : .3, ctrlShare: .03 + i / 10, td15: 0, sub15: 0 });
assert(/What decides it/.test(P.driversHTML(withDrivers)) && /\+1\.8/.test(P.driversHTML(withDrivers))); assert.strictEqual(P.driversHTML(data.events[0].bouts[0]), '');

// Page: only cards from two days ago on, a women's bout says so, skipped bouts are named once, not predicted, the disclaimer is there.
const model = { testFrom: '2024-01-01', winner: {
  men: { bouts: 1039, accuracy: .6449, brier: .2242, reliability: [{ from: .5, to: .6, n: 463, predicted: .5456, actual: .5745 }] },
  women: { bouts: 145, accuracy: .6828, brier: .2087, reliability: [{ from: .5, to: .6, n: 60, predicted: .55, actual: .6 }] } },
  finish: { bouts: 1255, byPool: { men: { brierGain: .0037, gainInterval: [-.0015, .0089] }, women: { brierGain: .0144, gainInterval: [.0059, .0227] } } },
  method: { bouts: 1255, byPool: { men: { logLossGain: .0432, gainInterval: [.0231, .0639] }, women: { logLossGain: .0691, gainInterval: [.0259, .1147] } } } };
const page = P.pageHTML(data, model, now);
assert(/UFC Fight Night: A vs B/.test(page)); assert(!/Past card/.test(page));
assert(/Women’s rankings/.test(page) && /Men’s rankings/.test(page));
assert(/No estimate for New One vs New Two/.test(page));
assert(/not betting advice/i.test(page)); assert(/id="fp-ev1--b1"/.test(page));
assert(/Low confidence/.test(page));
// Track record: men and women separately; a finish estimate whose range includes zero is not called better.
assert(/Men’s winners/.test(page) && /Women’s winners/.test(page)); assert(/small sample/.test(page), 'the women’s record is flagged small');
assert(/Men:<\/b> \+0\.0037 Brier[^<]*not clearly better/.test(page)); assert(/Women:<\/b> \+0\.0144 Brier[^<]*, better than the division finish rate/.test(page));
// No card, no page content: nothing to estimate says so.
assert(/No announced UFC cards/.test(P.pageHTML({ events: [] }, null, now)));
// Live record: only scored fights with a winner count; a draw is not scored; small samples say so; pending ones are counted.
const ent = (key, pool, win, fin, result, date = '2026-12-05') => ({ key, pool, date, fighters: ['A ' + key, 'B ' + key], winProbability: win, finishProbability: fin, result });
const log = { since: '2026-11-26', entries: [
  ent('1', 'men', [.35, .65], .4, { winner: 1, method: 'dec', date: '2026-12-05' }), ent('2', 'men', [.7, .3], .6, { winner: 1, method: 'ko', date: '2026-12-05' }),
  ent('3', 'women', [.55, .45], .3, { winner: 0, method: 'sub', date: '2026-12-12' }), ent('4', 'men', [.5, .5], .5, { winner: null, method: 'other', date: '2026-12-12' }), ent('5', 'men', [.6, .4], .5, null)] };
const L = P.liveSummary(log);
assert.deepStrictEqual(L.pools.men, { fights: 2, right: 1, finishCalls: 2, finishRight: 2 }); assert.strictEqual(L.pools.women.right, 1);
assert.strictEqual(L.pending, 1); assert.strictEqual(L.scored.length, 3);
const live = P.liveHTML(log);
assert(/1 of 2<\/b> winners picked/.test(live) && /too few fights to judge yet/.test(live)); assert(/1 saved and waiting/.test(live));
assert(/Right/.test(live) && /Wrong/.test(live)); assert.strictEqual(P.liveHTML(null), '');
assert(/id="fp-live"/.test(P.pageHTML(data, model, now, log)) && !/id="fp-live"/.test(P.pageHTML(data, model, now, null)));

// Market odds (29 Nov 2026): each bout says what its estimate is based on; the market's own number is never shown.
const mb = { ...data.events[0].bouts[0], basis: 'market+rating', ratingWinProbability: [.41, .59] };
const rb = { ...data.events[0].bouts[0], basis: 'rating', ratingWinProbability: [.35, .65] };
assert.strictEqual(P.basisText(mb), 'Includes betting-market prices.');
assert(/rating only/.test(P.basisText(rb)) && /rating only/.test(P.basisText(data.events[0].bouts[0])), 'no basis means rating only');
const mh = P.boutHTML(data.events[0], mb, true);
assert(/Includes betting-market prices\./.test(mh) && !/41%/.test(mh), 'the rating-only number is not shown either');
assert(/rating only/.test(P.boutHTML(data.events[0], rb, true)));
// Owner, 1 Dec 2026: no explanatory lede under the page title; the key and "Not betting advice" stay.
assert(!/Model picks for every|Where a fight has a betting-market price/.test(P.pageHTML(data, model, now, log)) && /Not betting advice/.test(P.pageHTML(data, model, now, log)));
const withMarket = { ...model, market: { weights: { market: 1.04, rating: 0.26 }, walkForward: { all: { bouts: 1180,
  rating: { brier: .2126, accuracy: .67 }, blend: { brier: .1969, accuracy: .708, gain: .0157, interval: [.0075, .0236] } } } } };
const rec = P.recordHTML(withMarket);
assert(/With betting-market prices/.test(rec) && /1,180 fights/.test(rec) && /0\.1969 against 0\.2126/.test(rec) && /70\.8%/.test(rec));
assert(!/With betting-market prices/.test(P.recordHTML(model)), 'no card before the blend is fitted');

// Past picks (owner, 4 Dec 2026): from data/ufc-prediction-history.json where no logged pick exists; a logged pick wins.
const hist = { bouts: [
  { id: 'h1', date: '2026-11-21', event: 'UFC Fight Night: Prochazka vs Stirling', pool: 'men', basis: 'market+rating', winner: 0,
    fighters: [{ name: 'Jiří Procházka', slug: 'jiri-prochazka' }, { name: 'Navajo Stirling', slug: 'navajo-stirling' }], winProbability: [.62, .38] },
  { id: 'h2', date: '2026-11-21', event: 'UFC Fight Night: Prochazka vs Stirling', pool: 'men', basis: 'rating', winner: 0,
    fighters: [{ name: 'Old A', slug: 'old-a' }, { name: 'Old B', slug: 'old-b' }], winProbability: [.3, .7] },
  { id: 'h3', date: '2026-11-14', event: 'UFC 334: Gane vs Hokit', pool: 'men', basis: 'market+rating', winner: 1,
    fighters: [{ name: 'Ciryl Gane', slug: 'ciryl-gane' }, { name: 'Josh Hokit', slug: 'josh-hokit' }], winProbability: [.8, .2] }] };
const pr = P.pickReview({ entries: [] }, 'ufc-fight-night-2026-11-22', ['Navajo Stirling', 'Jiri Prochazka'], null, hist);
assert(pr && pr.past && pr.market && pr.correct === true && pr.name === 'Jiří Procházka' && pr.pct === 62, 'history pick found a day either side, names in any order');
assert.strictEqual(P.pickReview({ entries: [] }, 'ufc-x-2026-10-01', ['Navajo Stirling', 'Jiri Prochazka'], null, hist), null, 'wrong date: no pick');
const prh = P.reviewHTML(pr);
assert(/From what was known before the fight · includes betting prices/.test(prh) && /Correct/.test(prh) && /Procházka 62%/.test(prh));
assert.strictEqual(P.pickReview({ entries: [] }, 'ufc-x-2026-11-14', ['Ciryl Gane', 'Josh Hokit'], null, hist).correct, false);
const plog = { entries: [{ key: 'k', event: 'UFC 334: Gane vs Hokit', date: '2026-11-14', fighters: ['Ciryl Gane', 'Josh Hokit'], winProbability: [.45, .55],
  basis: 'rating', result: { date: '2026-11-14', winner: 1, method: 'dec' } }] };
const rows = P.pastRows(plog, hist);
assert.strictEqual(rows.length, 3, 'the logged Gane pick replaces the history one');
const gane = rows.find(r => r.names.includes('Ciryl Gane'));
assert(gane.logged && gane.right && gane.pct === 55);
assert.deepStrictEqual(P.pastCards(rows).map(c => c.rows.length), [2, 1], 'grouped by card, newest first');
const ph = P.pastHTML(plog, hist, 6);
assert(/Past predictions/.test(ph) && /BEFN picked 1 of 2/.test(ph) && />B 70%</.test(ph) && /with betting prices/.test(ph) && /saved before the fight/.test(ph));
assert(/67%<\/b><span>winners right, 3 fights since 2026/.test(ph), 'record over every past pick');
assert(!/Show older cards/.test(ph) && /Show older cards/.test(P.pastHTML(plog, hist, 1)));
assert.strictEqual(P.pastHTML(null, null), '', 'nothing to show without picks');
assert(/data-fp-past/.test(P.pageHTML(data, model, now, log, hist)));
console.log('fight predictions: ok');

/* A card that has a scored result in the log has been fought: it is no longer listed as an upcoming prediction (14 Dec 2026). */
{
  const ev = data.events[0];
  const foughtLog = { since: '2026-11-26', entries: [{ key: 'k', eventId: ev.id, date: ev.date, fighters: ['A', 'B'], winProbability: [0.5, 0.5], result: { winner: 0, method: 'ko' } }] };
  const html = P.pageHTML(data, model, now, foughtLog);
  assert(!html.includes('id="fp-ev-' + String(ev.id).replace(/[^a-zA-Z0-9_-]/g, '-') + '"'), 'fought card hidden');
  assert(P.pageHTML(data, model, now, null).includes('id="fp-ev-' + String(ev.id).replace(/[^a-zA-Z0-9_-]/g, '-') + '"'), 'card shown without a result');
  console.log('fought cards leave the upcoming list: ok');
}
