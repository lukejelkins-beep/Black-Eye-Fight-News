/* Richer result rows (owner decision 2026-12-01, quick win 1): the hold or strike, the judges' scores, a title tag and a
   UFC bonus under each finished row, each only where the saved data holds it. Runs assets/ufc-bonus-lookup.js and
   assets/results.js in a sandbox on the real data/results.json and data/ufc-bonuses.json. */
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const results = JSON.parse(fs.readFileSync('data/results.json', 'utf8'));
const bonuses = JSON.parse(fs.readFileSync('data/ufc-bonuses.json', 'utf8'));
const Lookup = require('../assets/ufc-bonus-lookup.js');

// 1. The bonus lookup on its own.
const bout = (event, date, a, b) => ({ sport: 'MMA', event, date, fighters: [{ name: a }, { name: b }] });
const doc = { fighters: {
  'kayla-harrison': { bouts: [{ date: '2026-11-14', opponent: 'Amanda Nunes', opponentSlug: 'amanda-nunes', kinds: ['potn'], outcome: 'W' }] },
  'jiri-prochazka': { bouts: [{ date: '2026-03-01', opponent: 'Someone Else', kinds: ['fotn'], outcome: 'L' }] },
  'alpha-one': { bouts: [{ date: '2026-11-15', opponent: 'Beta Two', kinds: ['fotn', 'potn', 'unknown'], outcome: 'W' }] },
  'beta-two': { bouts: [{ date: '2026-11-15', opponent: 'Alpha One', kinds: ['fotn'], outcome: 'L' }] },
} };
assert.deepStrictEqual(Lookup.forBout(doc, bout('UFC 334: Gane vs Hokit', '2026-11-14', 'Amanda Nunes', 'Kayla Harrison')),
  [{ kind: 'potn', label: 'Performance of the Night', fighter: 'Kayla Harrison' }], 'a performance bonus names its winner');
assert.deepStrictEqual(Lookup.forBout(doc, bout('UFC Fight Night', '2026-11-14', 'Alpha One', 'Beta Two')).map(x => x.kind), ['fotn', 'potn'],
  'one day apart (UFCStats US dates) still matches; Fight of the Night once; unknown kinds dropped');
assert.deepStrictEqual(Lookup.forBout(doc, bout('UFC Fight Night', '2026-11-12', 'Alpha One', 'Beta Two')), [], 'three days apart is another fight');
assert.deepStrictEqual(Lookup.forBout(doc, bout('UFC 334', '2026-11-14', 'Kayla Harrison', 'Someone Else')), [], 'the opponent must match');
assert.deepStrictEqual(Lookup.forBout(doc, bout('PFL World Tournament', '2026-11-14', 'Kayla Harrison', 'Amanda Nunes')), [], 'UFC cards only');
assert.deepStrictEqual(Lookup.forBout(doc, bout('UFC Fight Night: Procházka vs Stirling', '2026-03-01', 'Jiří Procházka', 'Someone Else')).map(x => x.kind), ['fotn'],
  'accents fold to the profile slug');
assert.deepStrictEqual(Lookup.forBout(null, bout('UFC 334', '2026-11-14', 'Kayla Harrison', 'Amanda Nunes')), [], 'no file, no bonus');

// 2. The rows, rendered by assets/results.js on real data.
const ui = { view: 'results', promotion: 'all', query: '' };
const ctx = {
  console, URL, URLSearchParams, Date, JSON, Math, Promise, Set, Map, AbortSignal,
  setInterval: () => 0, requestAnimationFrame: () => 0,
  location: { href: 'https://example.test/#fights/results', hash: '#fights/results' },
  document: {
    hidden: false, addEventListener: () => {}, createElement: () => ({ set textContent(_) {} }),
    head: { appendChild: () => {} }, getElementById: () => null, querySelectorAll: () => [],
  },
  fetch: async url => {
    const body = /results\.json/.test(url) ? results : /ufc-bonuses\.json/.test(url) ? bonuses : { events: {} };
    return { ok: true, json: async () => JSON.parse(JSON.stringify(body)) };
  },
};
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
ctx.FightTime = { dayKey: () => '2026-12-01', venueDay: d => d, locale: 'en-GB' };
ctx.BEFNSport = { get: () => 'all' };
ctx.BEFNFightsUI = ui;
vm.runInContext(fs.readFileSync('assets/ufc-bonus-lookup.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('assets/results.js', 'utf8'), ctx);
const desk = ctx.ResultsDesk;
const R = desk.rows;

assert.strictEqual(R.finishDetail('Submission (rear-naked choke)'), 'Rear-naked choke');
assert.strictEqual(R.finishDetail('KO/TKO (punch to head at distance)'), 'Punch to head at distance');
assert.strictEqual(R.finishDetail('technical unanimous decision'), 'Technical decision');
assert.strictEqual(R.finishDetail('Unanimous decision'), '', 'a plain decision adds nothing to the DEC chip');
assert.strictEqual(R.finishDetail('TKO'), '');
assert.deepStrictEqual([...R.judgesScores({ method: 'unanimous decision', scores: '29-28, 29-28, 30-27' })], ['29–28', '29–28', '30–27']);
assert.deepStrictEqual([...R.judgesScores({ method: 'points', scores: '58-56' })], ['58–56'], 'a single official card (referee-scored bout)');
assert.deepStrictEqual([...R.judgesScores({ method: 'TKO', scores: '29-28, 29-28, 29-28' })], [], 'scores only on a decision or draw');
assert.deepStrictEqual([...R.judgesScores({ method: 'decision', scores: 'Unanimous' })], [], 'nothing that is not a score');
assert.deepStrictEqual([...R.judgesScores({ method: 'decision' })], []);
assert.strictEqual(R.titleTag({ division: 'Flyweight title' }), 'Title');
assert.strictEqual(R.titleTag({ division: 'Interim Strawweight Muay Thai World Championship' }), 'Interim title');
assert.strictEqual(R.titleTag({ division: 'Lightweight MMA world championship' }), 'Title');
assert.strictEqual(R.titleTag({ division: 'Featherweight' }), '');
assert.strictEqual(R.divisionWithoutTitle('Interim Strawweight Muay Thai World Championship'), 'Strawweight Muay Thai');
assert.strictEqual(R.divisionWithoutTitle('Flyweight title'), 'Flyweight');

(async () => {
  desk.render({ embedded: true });
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  const rowOf = (html, name) => { const row = html.split('<article').slice(1).map(x => x.split('</article>')[0]).find(x => /^[^>]*aria-label="[^"]*/.exec(x)[0].includes(name)); assert.ok(row, name + ' row rendered'); return row; };

  ui.query = 'UFC 334';
  let html = desk.render({ embedded: true });
  const harrison = rowOf(html, 'Kayla Harrison');
  assert.ok(/rr-how">Rear naked choke</.test(harrison), 'the submission hold');
  assert.ok(/rr-tag is-bonus">Performance of the Night</.test(harrison), 'the bonus from data/ufc-bonuses.json');
  assert.ok(/rr-tag is-bonus">Fight of the Night</.test(rowOf(html, 'Ciryl Gane')));
  assert.ok(!/rr-cards/.test(rowOf(html, 'Ciryl Gane')), 'no scores where results.json holds none');
  assert.ok(!/rr-tag/.test(rowOf(html, 'Caio Borralho')), 'no tag without data');
  assert.ok(!/missed weight/i.test(html), 'no missed-weight flag: results.json has no sourced field for it');

  ui.query = 'Cortes Acosta';
  html = desk.render({ embedded: true });
  assert.ok(/rr-cards"[^>]*>30–27 · 30–27 · 29–28</.test(rowOf(html, 'Tatiana Suarez')), 'the judges’ scores from the result source');
  assert.ok(/result-matchup-scores">30-27, 30-27, 29-28</.test(rowOf(html, 'Tatiana Suarez')), 'the snapshot still reads the raw scores');

  ui.query = 'RIZIN 55';
  html = desk.render({ embedded: true });
  const laramie = rowOf(html, 'Tony Laramie');
  assert.ok(/rr-tag is-title">Title</.test(laramie) && /rr-division" aria-hidden="true">Flyweight</.test(laramie), 'title tag and the short division');
  assert.ok(/result-bout-division rr-sr">Flyweight title</.test(laramie), 'the full division stays for the snapshot and screen readers');
  console.log('results rich rows: ok');
})().catch(e => { console.error(e); process.exit(1); });
