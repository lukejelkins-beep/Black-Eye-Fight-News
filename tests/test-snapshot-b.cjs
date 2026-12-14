const assert = require('assert');
const B = require('../assets/snapshot-b.js');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = new Date(Date.UTC(2026, 10, 21));
const tiles = o => ({ slpm: 4, strAcc: .5, sapm: 3, strDef: .55, kd15: .3, td15: .5, tdDef: .7, ctrlShare: .1, sub15: 0, finishShareOfWins: .5, ...o });
const fighter = (o = {}, tape = {}, extra = {}) => ({ coverage: 'full', fights: 5, statFights: 5, record: { W: 3, L: 2, D: 0, NC: 0 }, tiles: tiles(o), tape, ...extra });
const names = ['Jiri Prochazka', 'Navajo Stirling'];

// age: birthday not yet reached this year, missing and implausible dates
assert.strictEqual(B.ageOn('1992-10-14', today), 34);
assert.strictEqual(B.ageOn('1992-11-22', today), 33, 'birthday tomorrow');
assert.strictEqual(B.ageOn('1992-11-21', today), 34, 'birthday today');
assert.strictEqual(B.ageOn(null, today), null);
assert.strictEqual(B.ageOn('2020-01-01', today), null, 'too young is not shown');
assert.strictEqual(B.ageOn('Oct 14, 1992', today), null, 'only ISO dates');

// height text
assert.strictEqual(B.inchesText(75), '6′3″');
assert.strictEqual(B.inchesText(72), '6′0″');
assert.strictEqual(B.inchesText(null), '—');

// short names: last word, suffix dropped, full names when surnames match
assert.deepStrictEqual(B.shortNames(names), ['Prochazka', 'Stirling']);
assert.deepStrictEqual(B.shortNames(['Mike Davis Jr.', 'Ann Lee']), ['Davis', 'Lee']);
assert.deepStrictEqual(B.shortNames(['Ann Lee', 'Bo Lee']), ['Ann Lee', 'Bo Lee']);

// tape rows: rows with no data on either side are hidden; the longer reach leads; a missing side is a dash, never zero
let rows = B.tapeRows(fighter({}, { heightIn: 75, reachIn: 80, weightLb: 205, born: '1992-10-14', stance: 'Orthodox' }),
  fighter({}, { heightIn: 76, reachIn: 79, weightLb: 205, born: '1997-11-07', stance: 'Orthodox' }), today);
assert.deepStrictEqual(rows.map(r => r.key), ['age', 'height', 'reach', 'weight', 'stance']);
assert.deepStrictEqual(rows.find(r => r.key === 'age').v, ['34', '29']);
assert.strictEqual(rows.find(r => r.key === 'reach').lead, 0);
assert.strictEqual(rows.find(r => r.key === 'height').lead, 1);
assert.strictEqual(rows.find(r => r.key === 'weight').lead, null, 'equal or unsortable values lead nowhere');
rows = B.tapeRows(fighter({}, { heightIn: 75 }), fighter({}, {}), today);
assert.deepStrictEqual(rows.map(r => r.key), ['height']);
assert.deepStrictEqual(rows[0].v, ['6′3″', '—']);
assert.strictEqual(rows[0].lead, null, 'no lead when one side is missing');
assert.deepStrictEqual(B.tapeRows(null, null, today), []);

// analysis: gaps over the threshold are said, gaps under it are not
let lines = B.analysisLines(fighter({ slpm: 5, sapm: 4.9 }), fighter({ slpm: 3.6, sapm: 3.1 }), names, today);
assert.deepStrictEqual(lines.map(l => l.text), [
  'Prochazka lands more: 5.0 to 3.6 significant strikes a minute.',
  'Stirling takes less: absorbs 3.1 to 4.9 strikes a minute.']);
assert.deepStrictEqual(lines.map(l => l.side), [0, 1]);
lines = B.analysisLines(fighter({ slpm: 4.9 }), fighter({ slpm: 4.0 }), names, today);
assert.deepStrictEqual(lines, [], 'a 0.9 gap is under the 1.0 threshold');

// wrestling, power, finishing and control
lines = B.analysisLines(fighter({ td15: 0, kd15: 1.1, finishShareOfWins: 1, ctrlShare: 0 }), fighter({ td15: 2.1, kd15: .2, finishShareOfWins: .5, ctrlShare: .4 }), names, today);
assert.deepStrictEqual(lines.map(l => l.text), [
  'Stirling shoots more: 2.1 to 0.0 takedowns per 15 minutes.',
  'Prochazka has the knockdown edge: 1.1 to 0.2 per 15 minutes.',
  'Prochazka finishes more: 100% of recent wins, against 50%.']);
const few = fighter({ finishShareOfWins: 1 }, {}, { record: { W: 1, L: 0, D: 0, NC: 0 } });
assert.ok(!B.analysisLines(few, fighter({ finishShareOfWins: 0 }), names, today).some(l => /finishes/.test(l.text)), 'finish share needs 2+ wins each');

// stats lines are capped at 3 and tape lines at 2
lines = B.analysisLines(fighter({ slpm: 6, sapm: 5, td15: 3, kd15: 1, ctrlShare: .5 }, { reachIn: 80, heightIn: 76, born: '1990-01-01', stance: 'Orthodox' }),
  fighter({ slpm: 3, sapm: 3, td15: 0, kd15: 0, ctrlShare: 0 }, { reachIn: 74, heightIn: 70, born: '1999-01-01', stance: 'Southpaw' }), names, today);
assert.strictEqual(lines.length, 5);
assert.strictEqual(lines.filter(l => /strikes a minute|takedowns|knockdown/.test(l.text)).length, 3);
assert.ok(lines[3].text.startsWith('Prochazka has the reach: 80″ to 74″'));
assert.strictEqual(lines[4].text, 'Prochazka is orthodox and Stirling is southpaw.');
assert.strictEqual(lines[4].side, null);

// limited or missing data says so, and shows no stat comparison, but tape lines still work
const limited = { coverage: 'limited', fights: 1, statFights: 1, record: { W: 1, L: 0, D: 0, NC: 0 }, tiles: tiles({ slpm: 9 }), tape: { reachIn: 80 } };
lines = B.analysisLines(limited, fighter({ slpm: 1 }, { reachIn: 70 }), names, today);
assert.deepStrictEqual(lines.map(l => l.text), [
  'Prochazka has limited fight data (1 fight), so strike and grappling comparisons are not shown.',
  'Prochazka has the reach: 80″ to 70″.']);
lines = B.analysisLines(null, null, names, today);
assert.strictEqual(lines.length, 2);
assert.ok(/no measured fight data/.test(lines[0].text));

// html: escapes names, the standard cut-out or an empty space (owner decision 7, 1 Dec 2026), tape rows, hidden when empty
const sides = [{ name: 'A <b>', record: '11-5', form: ['W', 'L', 'W'], fig: { cutout: 'assets/img/cutouts-std/ufc/a.webp' } },
  { name: 'Bo Lee', record: '5-0', form: [], fig: { photo: 'assets/img/ufc/bo-lee-thumb.webp' } }];
const out = B.tapeHTML(sides, fighter({}, { heightIn: 75 }), fighter({}, { heightIn: 72 }), { esc, today, division: 'Light Heavyweight' });
assert.ok(out.includes('A &lt;b&gt;') && !out.includes('A <b>'));
assert.ok(out.includes('class="befn-std sb-cut" src="assets/img/cutouts-std/ufc/a.webp"'));
assert.ok(!out.includes('bo-lee-thumb.webp') && !out.includes('sb-disc'), 'no photo in a disc');
assert.ok(out.includes('Light\u00a0Heavyweight') && out.includes('6′3″') && out.includes('is-lead'));
assert.ok(!out.includes('Listed weight is as shown'), 'weight note only when a weight row exists');
assert.ok(B.tapeHTML(sides, fighter({}, { weightLb: 205 }), fighter({}), { esc, today }).includes('Listed weight is as shown'));
assert.strictEqual(B.figureHTML(null, 'Jo Smith', esc), '<span class="sb-fig befn-std-face" aria-hidden="true"></span>', 'no cut-out: an empty space, no initials');
assert.ok(!B.figureHTML({ cutout: 'assets/img/cutouts-std/ufc/c.webp', flag: 'assets/img/flags/au.svg' }, 'A B', esc).includes('sb-flag'), 'no flag disc');
assert.ok(!B.figureHTML({ cutout: 'assets/img/ufc-cutouts/c.webp' }, 'A B', esc).includes('<img'), 'only standard files');
const noRows = B.tapeHTML(sides, fighter(), fighter(), { esc, today });
assert.ok(!noRows.includes('sb-rows'), 'no empty table');
assert.ok(B.analysisHTML([], { esc }).includes('No large gaps'));
assert.ok(B.analysisHTML([{ text: 'x <y>' }], { esc }).includes('x &lt;y&gt;'));
assert.ok(B.tabsHTML([['stats', 'Stats'], ['fights', 'Fights']], 'fights', { esc }).includes('aria-selected="true" class="is-active">Fights'));
console.log('snapshot-b: ok');

// Face-off layout (owner chose option B, 24 Nov 2026)
{
  const r = B.tapeRows(fighter({}, { heightIn: 65, reachIn: 65 }), fighter({}, { heightIn: 65, reachIn: 68 }), today);
  const reach = r.find(x => x.key === 'reach');
  assert.deepStrictEqual(B.barWidths(reach), [96, 100], 'bars start at zero: no exaggerated gap');
  assert.strictEqual(B.barWidths(r.find(x => x.key === 'age')), null, 'no bars for age');
  assert.strictEqual(B.barWidths({ n: [70, null] }), null, 'no bars when a side is missing');
  const html = B.tapeHTML([{ name: 'A One', record: '7-0', tags: ['#3'], fig: null }, { name: 'B Two', record: '9-1', fig: { cutout: 'c.webp' } }],
    fighter({}, { reachIn: 65 }), fighter({}, { reachIn: 68 }), { esc, today, billing: 'Main event', division: 'Flyweight', rounds: '5 rounds', status: 'Reported' });
  assert.ok(html.includes('<p class="sb-chip">Main event · Flyweight · 5 rounds · Reported</p>'), 'billing said once, each part kept whole');
  assert.ok(html.includes('class="sb-vs"') && html.includes('<em>#3</em>'));
  assert.ok(html.includes('sb-row has-bars') && html.includes('style="width:100%"'));
  assert.ok(!B.figureHTML({ photo: 'x.webp' }, 'Mairon Santos', esc).includes('<img'), 'a photo is not shown in a disc');
}
console.log('snapshot-b face-off: ok');

// History edges under Age and Reach (owner, 14 Dec 2026)
{
  const edges = { schema: 1, from: '1993-11-12',
    age: [{ min: 0, max: 2, won: 480, bouts: 1000 }, { min: 2, max: 8, won: 50, bouts: 99 }, { min: 8, max: 10, won: 216, bouts: 627 }, { min: 10, max: null, won: 157, bouts: 514 }],
    reach: [{ min: 1, max: 3, won: 500, bouts: 1000 }, { min: 5, max: 7, won: 490, bouts: 903 }, { min: 7, max: null, won: 221, bouts: 372 }] };
  const a = fighter({}, { born: '1989-01-01', reachIn: 80 }), b = fighter({}, { born: '1997-06-01', reachIn: 75 });
  const e = B.tapeEdges(a, b, edges);
  assert.deepStrictEqual([e.age.side, e.age.pct, e.age.share, e.age.bouts], [1, 66, [34, 66], 627], 'younger is side 1, 8.4 years: the 8-9 bucket, told as the younger win %');
  assert.strictEqual(e.age.caption, 'Fighters with this specific age gap: the younger won 66% of 627 UFC fights');
  assert.deepStrictEqual([e.reach.side, e.reach.share], [0, [54, 46]]);
  assert.strictEqual(e.reach.caption, 'In 903 UFC fights with a reach gap of 5–6″, the longer reach won 54%');
  const flip = B.tapeEdges(b, a, edges);
  assert.deepStrictEqual([flip.age.side, flip.age.share, flip.reach.share], [0, [66, 34], [46, 54]], 'the shares follow the sides');
  assert.strictEqual(B.tapeEdges(fighter({}, { born: '1990-01-01', reachIn: 70 }), fighter({}, { born: '1990-06-01', reachIn: 70 }), edges).age.caption,
    'Fighters with this specific age gap: the younger won 52% of 1,000 UFC fights');
  const none = B.tapeEdges(fighter({}, { born: '1990-01-01', reachIn: 70 }), fighter({}, { born: '1994-01-01', reachIn: 70 }), edges);
  assert.deepStrictEqual(none, { age: null, reach: null }, 'level reach and a bucket under 100 bouts say nothing');
  assert.strictEqual(B.tapeEdges(fighter({}, { born: '1980-01-01', reachIn: 84 }), fighter({}, { born: '1995-01-01', reachIn: 70 }), edges).age.caption, 'Fighters with this specific age gap: the younger won 69% of 514 UFC fights');
  assert.deepStrictEqual(B.tapeEdges(a, fighter({}, {}), edges), { age: null, reach: null }, 'a missing value says nothing');
  assert.deepStrictEqual(B.tapeEdges(a, b, null), { age: null, reach: null });
  // Similar matchups by both ages (owner, 14 Dec 2026): a 37 v 29 bout here (today = 21 Nov 2026) reads cells 36-38 v 28-30.
  {
    const withPairs = { ...edges, agePairs: [[37, 29, 30, 90], [36, 30, 10, 20], [39, 29, 99, 99], [37, 27, 50, 50]] };
    const p = B.tapeEdges(fighter({}, { born: '1989-06-01' }), fighter({}, { born: '1997-06-01' }), withPairs, today).age;
    assert.deepStrictEqual([p.pct, p.bouts, p.ages], [64, 110, [29, 37]], 'only cells within a year of both ages count');
    assert.strictEqual(p.caption, 'Fighters with this specific age gap: the younger won 64% of 110 UFC fights');
    const few = B.tapeEdges(fighter({}, { born: '1989-06-01' }), fighter({}, { born: '1997-06-01' }), { ...edges, agePairs: [[37, 29, 30, 90]] }, today).age;
    assert.strictEqual(few.caption, 'Fighters with this specific age gap: the younger won 66% of 627 UFC fights', 'under 100 similar bouts: the gap alone');
    assert.ok(B.historyHTML({ age: p, reach: null }, ['A One', 'B Two'], esc).includes('<b>Two</b> is 8 years younger (29 v 37).'));
  }
  const sides = [{ name: 'A One', record: '7-0' }, { name: 'B Two', record: '9-1' }];
  const html = B.tapeHTML(sides, a, b, { esc, today, edges });
  assert.strictEqual((html.match(/class="sb-hist-tile"/g) || []).length, 1, 'the Age gap tile only: reach is too weak to show (owner, 14 Dec 2026)');
  assert.ok(html.indexOf('sb-hist') > html.indexOf('aria-label="Stance"') || html.indexOf('sb-hist') > html.indexOf('aria-label="Reach"'), 'the panel sits under the tape rows');
  assert.ok(html.includes('<strong class="sb-hist-big">66%</strong>') && html.includes('<b>Two</b> is 8 years younger.') && !html.includes('more reach'));
  assert.ok(html.includes('since 1993') && html.includes('Not a prediction'));
  assert.strictEqual((html.match(/sb-hist-col is-on/g) || []).length, 1, "this fight's bucket marked once");
  assert.strictEqual((B.historyHTML(e, ['A One', 'B Two'], esc).match(/class="sb-hist-tile"/g) || []).length, 2, 'historyHTML still draws reach when given it');
  assert.deepStrictEqual(e.age.chart.map(c => c.label), ['0', '8', '10+'], 'buckets under 100 bouts are left off the chart');
  assert.ok(!B.tapeHTML(sides, a, b, { esc, today }).includes('sb-hist'), 'no panel without the table (finished bouts, boxing)');
}
console.log('snapshot-b edges: ok');

// Result face-off (finished bouts on Results, owner 24 Nov 2026)
{
  const html = B.tapeHTML([{ name: 'Jiri Prochazka', record: '32-7-1', note: 'after the fight', tags: [], fig: { cutout: 'a.webp' } },
    { name: 'Navajo Stirling', record: '12-0-0', note: 'after the fight', tags: ['Won'], fig: { cutout: 'b.webp' } }],
    fighter({}, { reachIn: 80 }), fighter({}, { reachIn: 79 }), { esc, today, winner: 1, result: 'KO/TKO · R2 · 4:58', billing: 'Main event' });
  assert.ok(html.includes('<p class="sb-result"><b>Final</b> KO/TKO · R2 · 4:58</p>'));
  assert.ok(html.includes('sb-stage sb-won-b'), 'stage knows the winner');
  assert.ok(html.includes('sb-fighter sb-a is-loser') && html.includes('sb-fighter sb-b is-winner'));
  assert.ok(html.includes('12-0-0 <small>after the fight</small>'));
  assert.strictEqual((html.match(/class="sb-tags"/g) || []).length, 2, 'both sides get the tag line so records stay level');
  const upcoming = B.tapeHTML([{ name: 'A', record: '1-0', fig: null }, { name: 'B', record: '2-0', fig: null }], fighter(), fighter(), { esc, today });
  assert.ok(!upcoming.includes('sb-tags') && !upcoming.includes('sb-result') && !upcoming.includes('is-winner'), 'no result parts on an upcoming bout');
}
console.log('snapshot-b result: ok');

// Boxing face-off (24 Nov 2026): figure choice, stance, KO split, initials prefix, and a stance-only tape.
{
  const reg = { 'tyson-fury': { ok: true }, 'adam-azim': { ok: false } };
  const Std = require('../assets/cutout-std.js');
  Std._take({ version: 1, dir: 'assets/img/cutouts-std/', ufc: [], boxing: ['tyson-fury'], mma: [], champion: [] });
  globalThis.window = globalThis.window || {}; window.BEFNCutoutStd = Std;
  assert.deepStrictEqual(B.boxingFigure('tyson-fury', reg, ''), { cutout: 'assets/img/cutouts-std/boxing/tyson-fury.webp', flag: '' });
  assert.deepStrictEqual(B.boxingFigure('saul-alvarez', reg, 'assets/img/boxing/tyson-fury-thumb.webp').cutout, 'assets/img/cutouts-std/boxing/tyson-fury.webp', 'held row photo gives the register id');
  assert.strictEqual(B.boxingFigure('adam-azim', reg, 'assets/img/boxing/adam-azim-thumb.webp'), null, 'a dropped cut-out leaves the space empty, no row photo');
  assert.strictEqual(B.boxingFigure('x', null, 'https://example.com/a.jpg'), null);
  assert.strictEqual(B.boxingFigure('x', reg, ''), null, 'no cut-out: empty');
  assert.strictEqual(B.boxingFigure('x', reg, 'assets/img/../../secret.webp'), null);
  assert.strictEqual(B.stanceOf('Stance: Orthodox Promotion: Matchroom'), 'Orthodox');
  assert.strictEqual(B.stanceOf('Stance: SOUTHPAW'), 'Southpaw');
  assert.strictEqual(B.stanceOf('Promotion: PBC'), '');
  assert.strictEqual(B.stanceOf(undefined), '');
  assert.deepStrictEqual(B.splitKOs('32-0 (26 KOs)'), { record: '32-0', kos: '26 KOs' });
  assert.deepStrictEqual(B.splitKOs('12–0 (1 KO)'), { record: '12–0', kos: '1 KO' });
  assert.deepStrictEqual(B.splitKOs('5-1-1'), { record: '5-1-1', kos: '' });
  assert.strictEqual(B.dropInitials('DS DeAndre Savage'), 'DeAndre Savage');
  assert.strictEqual(B.dropInitials('GM German Garcia Montes'), 'German Garcia Montes');
  assert.strictEqual(B.dropInitials('USA Team'), 'USA Team', 'kept when the prefix is not the initials');
  assert.strictEqual(B.dropInitials('Canelo Álvarez'), 'Canelo Álvarez');
  // Boxing tape: only a stated stance; no weight note, no bars, no empty table when neither stance is known.
  const s2 = [{ name: 'Conah Walker', record: '18-3-1', note: '9 KOs', fig: null }, { name: 'Alexis Rocha', record: '26-2-1', fig: null }];
  const html = B.tapeHTML(s2, { tape: { stance: 'Orthodox' } }, { tape: { stance: '' } }, { esc, today, billing: 'Main event', division: 'Welterweight' });
  assert.ok(html.includes('aria-label="Stance"') && html.includes('Orthodox') && !html.includes('has-bars') && !html.includes('Listed weight'));
  assert.ok(html.includes('18-3-1 <small>9 KOs</small>'));
  assert.ok(!B.tapeHTML(s2, { tape: {} }, { tape: {} }, { esc, today }).includes('sb-rows'));
}
console.log('snapshot-b boxing: ok');

// Gym line under each fighter (upcoming UFC cards). Plain context: shown only when a side has a gym, a dash for the other,
// at most two gyms, escaped, and absent when no side has one (results and boxing cards pass none).
{
  const base = [{ name: 'A One', record: '10-2', fig: null }, { name: 'B Two', record: '8-1', fig: null }];
  const none = B.tapeHTML(base, { tape: {} }, { tape: {} }, { esc, today });
  assert.ok(!none.includes('sb-gym'), 'no gym line without gyms');
  const one = B.tapeHTML([{ ...base[0], gym: ['City Kickboxing', 'Second Gym', 'Third <b>'] }, base[1]], { tape: {} }, { tape: {} }, { esc, today });
  assert.strictEqual((one.match(/class="sb-gym"/g) || []).length, 2, 'both sides get the line so columns stay level');
  assert.ok(one.includes('City Kickboxing, Second Gym</span>') && !one.includes('Third'), 'two gyms at most');
  assert.ok(one.includes('<small>Trains at</small> —</span>'), 'missing gym shows a dash, never blank');
  const bad = B.tapeHTML([{ ...base[0], gym: ['<img src=x>'] }, base[1]], { tape: {} }, { tape: {} }, { esc, today });
  assert.ok(!bad.includes('<img src=x>') && bad.includes('&lt;img src=x&gt;'), 'escaped');
}
console.log('snapshot-b gyms: ok');
