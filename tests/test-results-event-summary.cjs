/* Event results summary (owner decision 2026-12-01, quick win 4): worked out from BEFN's own results on a completed card.
   Runs assets/ufc-bonus-lookup.js and assets/results.js in a sandbox; checks the rules on small fixtures and the real
   UFC 334 card in data/results.json with data/ufc-bonuses.json. */
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const results = JSON.parse(fs.readFileSync('data/results.json', 'utf8'));
const bonuses = JSON.parse(fs.readFileSync('data/ufc-bonuses.json', 'utf8'));
const ctx = {
  console, URL, URLSearchParams, Date, JSON, Math, Promise, Set, Map, AbortSignal,
  setInterval: () => 0, requestAnimationFrame: () => 0,
  location: { href: 'https://example.test/#fights/results', hash: '#fights/results' },
  document: {
    hidden: false, addEventListener: () => {}, createElement: () => ({ set textContent(_) {} }),
    head: { appendChild: () => {} }, getElementById: () => null, querySelectorAll: () => [],
  },
  fetch: async () => ({ ok: false }),
};
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
ctx.FightTime = { dayKey: () => '2026-12-01', venueDay: d => d, locale: 'en-GB' };
vm.runInContext(fs.readFileSync('assets/ufc-bonus-lookup.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('assets/results.js', 'utf8'), ctx);
const S = ctx.ResultsDesk.summary;
const plain = x => JSON.parse(JSON.stringify(x));

const bout = (method, round, time, extra = {}) => ({ sport: 'MMA', event: 'UFC Test', status: 'completed', winner: 0, method, round, time,
  fighters: [{ name: 'A ' + method + round + time }, { name: 'B ' + method + round + time }], ...extra });
const done = { status: 'completed' };

// Method kinds.
assert.strictEqual(S.methodKind({ method: 'Submission (rear-naked choke)' }), 'sub');
assert.strictEqual(S.methodKind({ method: 'TKO (retirement after foul)' }), 'ko');
assert.strictEqual(S.methodKind({ method: 'No contest (accidental groin strike)' }), 'nc');
assert.strictEqual(S.methodKind({ method: 'majority draw' }), 'draw');
assert.strictEqual(S.methodKind({ method: 'points' }), 'dec');
assert.strictEqual(S.methodKind({ method: 'DQ' }), 'dq');
assert.strictEqual(S.methodKind({ method: 'Method not published by event source' }), '');

// A UFC card: split, finish rate, exact average time (five-minute rounds), fastest finish.
const ufc = [bout('KO/TKO (punch)', 1, '1:53'), bout('Submission (armbar)', 2, '0:30'), bout('unanimous decision', 3, '5:00'), bout('majority draw', 3, '5:00', { status: 'draw', winner: null })];
let x = S.eventSummary(ufc, done);
assert.deepStrictEqual(plain(x.split), { ko: 1, sub: 1, dec: 1, draw: 1, nc: 0, dq: 0 });
assert.strictEqual(x.finishRate, 50);
assert.strictEqual(x.averageSecs, (113 + 330 + 900 + 900) / 4);
assert.strictEqual(x.fastest.method, 'KO/TKO (punch)');

// Missing inputs leave their line out.
x = S.eventSummary([bout('KO', 1, '1:00'), bout('unanimous decision', 3, null)], done);
assert.strictEqual(x.averageSecs, null, 'no average without every fight time');
assert.ok(x.fastest, 'the fastest finish still holds');
x = S.eventSummary([bout('KO', 1, '1:00'), bout('Method not published by event source', 2, '1:00')], done);
assert.strictEqual(x.split, null, 'no split with an unknown method');
assert.strictEqual(x.finishRate, null);
assert.strictEqual(x.fastest, null, 'an unknown method could be a faster finish');
assert.strictEqual(S.eventSummary(ufc, { status: 'underway' }), null, 'completed cards only');
assert.strictEqual(S.eventSummary(ufc, { status: 'completed', partialCoverage: true }), null, 'not on a card BEFN holds only in part');
assert.strictEqual(S.eventSummary([ufc[0]], done), null, 'not for a single bout');

// Outside the UFC the round length is not in the data: a later-round finish can't be ranked against an earlier one
// unless every possible round length (2 to 5 minutes) agrees.
const other = r => ({ ...r, event: 'ONE Friday Fights', sport: 'MMA' });
x = S.eventSummary([other(bout('KO', 1, '2:50')), other(bout('KO', 2, '0:10')), other(bout('decision', 3, '3:00'))], done);
assert.strictEqual(x.averageSecs, null, 'no average time without a known round length');
assert.strictEqual(x.fastest, null, 'R1 2:50 v R2 0:10 depends on the round length');
x = S.eventSummary([other(bout('KO', 1, '1:50')), other(bout('KO', 2, '0:10'))], done);
assert.strictEqual(x.fastest.round, 1, 'R1 1:50 is faster than any R2 finish');

// The real UFC 334 card.
const e334 = results.events.find(e => /UFC 334/.test(e.name));
const all334 = results.results.filter(r => r.eventId === e334.id);
x = S.eventSummary(all334, e334, r => ctx.BEFNBonusLookup.forBout(bonuses, r));
assert.deepStrictEqual(plain(x.split), { ko: 3, sub: 2, dec: 7, draw: 1, nc: 0, dq: 0 });
assert.strictEqual(x.finishRate, 38);
assert.strictEqual(Math.round(x.averageSecs), 775, '12:55 from the saved rounds and times');
assert.strictEqual(x.fastest.fighters[x.fastest.winner].name, 'Terrance McKinney');
assert.deepStrictEqual(plain(x.bonuses.map(b => b.kind).sort()), ['fotn', 'potn', 'potn']);

// The HTML: big numbers, the bar's text alternative, and no line without data.
ctx.BEFNBonusLookup.get = r => ctx.BEFNBonusLookup.forBout(bonuses, r);
const html = S.summaryHTML(all334, e334, 'UFC 334');
assert.ok(html.includes('<b>38%</b><span>Finish rate</span>') && html.includes('<b>12:55</b>'));
assert.ok(html.includes('aria-label="How the fights ended: KO or TKO 3, submission 2, decision 7, draw 1"'));
assert.ok(/Performance of the Night<\/b> · <span class="befn-nm">(Kayla Harrison|Stephen Thompson)<\/span>, /.test(html), 'performance bonuses grouped');
assert.ok(!/weigh|missed|cancel/i.test(html), 'no weigh-in or cancelled line: not in the results data');
// Owner, 1 Dec 2026 ("Collapsible"): numbers and split in view; fastest finish and bonuses one tap away, closed.
assert.ok(/<details class="rx-sum-more"><summary>Fastest finish and bonuses<\/summary>/.test(html), 'fastest finish and bonuses sit in a closed details');
assert.ok(html.indexOf('rx-sum-split') < html.indexOf('rx-sum-more') && html.indexOf('Fastest finish') > html.indexOf('rx-sum-more'), 'split stays in view, facts inside the collapsible part');
const box = results.events.find(e => /Kabayel/.test(e.name));
const boxHTML = S.summaryHTML(results.results.filter(r => r.eventId === box.id), box, box.name);
assert.ok(!/Submission/.test(boxHTML), 'no submission count on a boxing card');
assert.ok(!/Average fight time|Fastest finish/.test(boxHTML), 'boxing round length and times are not in the data');
console.log('results event summary: ok');
