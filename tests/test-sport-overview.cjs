/* Boxing and MMA Overviews: hero choice, results, champions, page safety. */
const assert = require('assert');
const O = require('../assets/sport-overview.js');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = { esc, safeURL: x => /^https:|^assets\/|^#/.test(x) ? esc(x) : '#', localImage: () => '' };
const now = Date.parse('2026-11-24T06:00:00Z');
const ev = (id, date, sport, fighters, note, division = 'Heavyweight') => ({ id, date, sport, title: fighters.join(' vs '), location: 'Arena, City, Country', promotion: 'P', bouts: [{ section: 'main', fighters, division, note }] });
const events = [
  ev('past', '2026-11-20', 'boxing', ['Old One', 'Old Two'], 'WBC world title'),
  ev('kab', '2026-11-28', 'boxing', ['Agit Kabayel', 'Nelson Hysa'], 'WBC heavyweight world title'),
  ev('elim', '2026-12-04', 'boxing', ['Adam Azim', 'Gabriel Valenzuela'], 'IBF world title eliminator', 'Super Lightweight'),
  ev('uni', '2026-12-05', 'boxing', ['David Benavidez', 'Michal Cieslak'], 'WBA/WBC/WBO world title unification', 'Cruiserweight'),
  ev('fury', '2026-12-11', 'boxing', ['Tyson Fury', 'Anthony Joshua'], 'Main event'),
  ev('ufc', '2026-12-05', 'mma', ['Israel Adesanya', 'Sharabutdin Magomedov'], 'Reported headline bout', 'Middleweight'),
];
const bout = (id, sport, a, b, winner, method, round) => ({ id, sport, event: id, division: 'Light Heavyweight', fighters: [{ name: a }, { name: b }], winner, method, round });
const results = {
  results: [bout('m1', 'MMA', 'Navajo Stirling', 'Jiri Prochazka', 0, 'KO/TKO (punch)', 2), bout('b1', 'Boxing', 'Lauren Price', 'Michaela Kotaskova', 0, 'unanimous decision', 10),
    bout('m2', 'MMA', 'Nik Bagley', 'Bruno Souza', null, 'no contest (accidental groin kick)', 1)],
  events: [{ id: 'E1', name: 'UFC Fight Night', date: '2026-11-21', status: 'completed', mainBoutId: 'm1', takeaways: [{ text: 'Stirling knocked out Prochazka.' }] },
    { id: 'E2', name: 'Price vs Kotaskova', date: '2026-11-20', status: 'completed', mainBoutId: 'b1' },
    { id: 'E3', name: 'CW 213', date: '2026-11-14', status: 'completed', mainBoutId: 'm2' }],
};
const featured = { boxing: ['fury'], mma: [] };

// Hero: a result for 3 days after a main event, else the biggest upcoming fight.
let hero = O.pickHero({ events, results, featured, now }, 'mma');
assert.strictEqual(hero.type, 'result'); assert.strictEqual(O.resultHeadline(O.outcome(hero.bout), hero.bout), 'Stirling stops Prochazka in round 2');
hero = O.pickHero({ events, results, featured, now: Date.parse('2026-11-25T06:00:00Z') }, 'mma');
assert.strictEqual(hero.type, 'upcoming', 'four days on, the result gives way');
hero = O.pickHero({ events, results, featured, now }, 'boxing');
assert.strictEqual(hero.type, 'upcoming'); assert.strictEqual(hero.event.id, 'fury', 'Price was 4 days ago; the featured fight leads');
// Without a featured fight: the strongest title fight within 3 weeks, and an eliminator is not a world title.
assert.strictEqual(O.bigUpcoming(events, 'boxing', {}, now).id, 'uni');
assert(O.titleScore({ note: 'IBF world title eliminator' }) < O.titleScore({ note: 'WBC world title' }));
// A featured fight too far away does not lead.
assert.strictEqual(O.bigUpcoming(events, 'boxing', featured, Date.parse('2026-10-01T00:00:00Z')).id !== 'fury', true);

// Outcomes and wording.
assert.strictEqual(O.outcome(results.results[2]).kind, 'nc');
assert.strictEqual(O.resultHeadline(O.outcome(results.results[1]), results.results[1]), 'Price beats Kotaskova on points');
assert.strictEqual(O.methodShort('unanimous decision'), 'UD'); assert.strictEqual(O.methodShort('KO/TKO (punch)'), 'KO/TKO');
assert.strictEqual(O.mainEvents(results, 'mma').length, 2); assert.strictEqual(O.mainEvents(results, 'boxing').length, 1);

// Boxing champions: most of the four belts; regular titles left out; undisputed flagged.
const ch = O.boxingChampions([
  { division: 'Heavyweight', belts: { WBA: [{ name: 'Murat Gassiev', status: '· Regular' }], WBC: [{ name: 'Agit Kabayel' }], IBF: [{ name: 'Filip Hrgovic' }], WBO: [{ name: 'Daniel Dubois' }] } },
  { division: 'Super Bantamweight', belts: { WBA: [{ name: 'Naoya Inoue' }], WBC: [{ name: 'Naoya Inoue' }], IBF: [{ name: 'Naoya Inoue' }], WBO: [{ name: 'Naoya Inoue' }] } },
  { division: 'Empty', belts: { WBA: [{ name: 'Vacant' }] } },
]);
assert.strictEqual(ch.length, 2); assert(!ch[0].others.includes('Murat Gassiev')); assert.strictEqual(ch[1].undisputed, true); assert.strictEqual(ch[0].undisputed, false);

// Page: both areas render, sport-scoped, escaped, and the past card is gone.
const stories = [{ title: '<b>x</b> news', url: 'https://example.com/a', source: 'Src', publishedAt: '2026-11-24T01:00:00Z' }];
const box = O.build({ area: 'boxing', now, events, results, featured, stories, champions: { boxing: [], mma: [] } }, h);
assert(box.includes('Fury vs Joshua') && box.includes('in 17 days')); assert(!box.includes('Old One')); assert(!box.includes('Adesanya'));
assert(box.includes('&lt;b&gt;x&lt;/b&gt;') && !box.includes('<b>x</b> news'));
assert(box.includes('Price')); assert(!box.includes('Stirling'));
const mma = O.build({ area: 'mma', now, events, results, featured, stories: [], champions: { mma: [{ division: 'Heavyweight', name: 'Ciryl Gane' }] } }, h);
// A fresh result is the Latest result strip, not the hero (owner, 1 Dec 2026: posters lead on both sports).
assert(mma.includes('Navajo Stirling beat Jiri Prochazka') && !mma.includes('Stirling stops Prochazka') && mma.includes('UFC champions') && mma.includes('Ciryl Gane') && mma.includes('No contest'));
assert(!mma.includes('Latest news'), 'no news block without stories');
assert(O.build({ area: 'mma', now, events: [], results: null }, h).includes('Loading'));
console.log('sport overview tests passed');

// ---- Own links and photos (the all-sports front page was retired, owner 2 Dec 2026; its sumo calendar is tested in test-also-this-week.cjs) ----
{
  // Own links and photos: site routes and BEFN-held webp files only.
  assert.strictEqual(O.ownLink(h, '#results'), '#results'); assert.strictEqual(O.ownLink(h, 'sumo.html#review'), 'sumo.html#review');
  assert.strictEqual(O.ownLink(h, 'javascript:alert(1)'), '#'); assert(!O.ownLink(h, '#x"onclick').includes('"'), 'a quote never reaches the attribute');
  assert.strictEqual(O.ownSrc(h, 'assets/sumo-photos/cutout/jsa-8850.webp'), 'assets/sumo-photos/cutout/jsa-8850.webp');
  assert.strictEqual(O.ownSrc(h, 'assets/../secret.webp'), '#');
  assert.strictEqual(O.buildFront, undefined, 'no front page builder is left');
  // The page's "Also this week" line goes in after the top of the Overview, before Latest results.
  const withAlso = O.build({ area: 'boxing', now, events, results, featured, also: '<a class="sov-next sov-also">ALSO</a>' }, h);
  assert(withAlso.includes('ALSO') && withAlso.indexOf('ALSO') > withAlso.indexOf('sov-hero') && withAlso.indexOf('ALSO') < withAlso.indexOf('Latest results'));
  console.log('own links and the also slot passed');
}

// UFC champion spotlight: the champions' standard head-and-shoulders cut-outs (owner, 1 Dec 2026), heavyweight first, looping.
{
  const fs = require('fs'), path = require('path');
  const reg = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/ufc-champion-photo-register.json'), 'utf8'));
  const champions = { mma: [{ division: 'Heavyweight', name: 'Ciryl Gane', start: '14 Sep 2026', defences: 0 },
    { division: 'Featherweight', name: 'Alexander Volkanovski', start: '12 Apr 2025', defences: 2 },
    { division: 'Flyweight', name: 'No Photo <b>', start: '', defences: 1 }, { division: 'Middleweight', name: 'Vacant' },
    { division: 'Women’s strawweight', name: 'Mackenzie Dern', start: '1 Jan 2026', defences: 0 }] };
  const cutouts = { 'ciryl-gane': { ok: true, dir: 'assets/img/cutouts-std/ufc/', set: 'ufc' }, 'alexander-volkanovski': { ok: true, dir: 'assets/img/cutouts-std/ufc/', set: 'ufc' } };
  const base = { area: 'mma', now, events, results, featured, champions, cutouts, stories: [] };
  const html = O.build(Object.assign({ championPhotos: reg }, base), h);
  assert(html.includes('class="sov-spot"') && html.includes('data-spot-n="4"'), 'spotlight shown with 4 champions (vacant left out)');
  assert(!/Vacant/.test(html), 'vacant titles left out');
  assert(/class="sov-spot-f is-c" data-spot-i="0" href="#fighter\/ufc--ciryl-gane"/.test(html), 'heavyweight starts in the centre');
  assert(html.includes('src="assets/img/cutouts-std/ufc/ciryl-gane.webp"') && !html.includes('ufc-champions/'), 'the standard cut-out, not the belt portrait');
  assert(/class="befn-std befn-std-l"[^>]*width="224" height="280"/.test(html), 'at the large standard size');
  assert(/class="sov-spot-f is-r" data-spot-i="1"/.test(html), 'next champion on the right');
  assert(/class="sov-spot-f is-l[^"]*" data-spot-i="3"/.test(html), 'it loops: the last champion is on the left');
  assert(/data-spot-i="1"[^>]*tabindex="-1" aria-hidden="true"/.test(html), 'side champions are not tab stops');
  assert(html.includes('Since 12 Apr 2025 · 2 defences') && html.includes('Since 14 Sep 2026<'), 'reign line, no "0 defences"');
  assert(html.includes('No Photo &lt;b&gt;') && !html.includes('sov-spot-none') && /data-spot-i="2"[^>]*><\/a>/.test(html), 'a champion without a standard cut-out leaves the space empty, name escaped');
  assert(html.includes('>W strawweight</button>') && (html.match(/data-spot-go=/g) || []).length === 4, 'one division button each');
  assert(html.includes('data-spot="play"') && html.includes('aria-label="Pause rotation"'), 'rotation can be paused');
  assert(html.includes('1 / 4'));
  assert(O.build(base, h).includes('sov-spot'), 'the spotlight no longer needs the belt-portrait register');
  assert.strictEqual(O.championCutoutURL('Petr Yan', { photos: [{ slug: 'petr-yan', file: 'x', cutout: { file: 'https://evil.example/x.webp' } }] }), '', 'only BEFN-held files');
  assert.deepStrictEqual([0, 1, 2, 9, 10].map(j => O.spotOffset(j, 0, 11)), [0, 1, 2, -2, -1], 'loop offsets');
  assert.deepStrictEqual([0, 9, 10].map(j => O.spotOffset(j, 10, 11)), [1, -1, 0]);
  // Every photo and cut-out in the register exists and names a current UFC champion.
  const divs = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/ufc-divisions.json'), 'utf8')).divisions;
  const champs = new Set(Object.values(divs).map(d => d.champion && d.champion.slug).filter(Boolean));
  for (const p of reg.photos) {
    assert(fs.existsSync(path.join(__dirname, '..', p.file)), p.file);
    assert(p.cutout && fs.existsSync(path.join(__dirname, '..', p.cutout.file)), p.slug + ' has a cut-out');
    assert.strictEqual(p.width * 5, p.height * 4, p.slug + ' is 4:5');
    assert(champs.has(p.slug), p.slug + ' is a current champion');
    assert(p.rights && p.credit && p.sha256 && p.cutout.sha256, p.slug + ' has provenance');
  }
}
console.log('champion spotlight ok');

// Tapping the latest result, a result row or the result hero's button opens that event's card on Results (2 Dec 2026).
{
  const page = O.build({ area: 'mma', now, events, results, featured, stories: [], champions: { mma: [] } }, h);
  assert(/class="sov-next sov-last" href="#fights\/results\/E1"/.test(page), 'latest result strip links to its card');
  assert(/class="sov-res-go" href="#fights\/results\/E1"/.test(page), 'result row links to its card');
  assert.strictEqual(O.resultLink({ id: 'bad id"' }), '#results', 'an unusual id falls back to Results');
}
// A fighter whose photos are filed under a numbered slug finds that cut-out (Waldo Cortes Acosta, 2 Dec 2026).
{
  const cut = { 'waldo-cortes-acosta-2': { ok: true, set: 'ufc', dir: 'assets/img/cutouts-std/ufc/' } };
  const hh = Object.assign({}, h, { localImage: () => 'assets/img/ufc/waldo-cortes-acosta-2-thumb.webp' });
  assert.strictEqual(O.stdKey(hh, 'Waldo Cortes Acosta', cut), 'waldo-cortes-acosta-2');
  assert.strictEqual(O.stdKey(hh, 'Someone Else', cut), 'someone-else', 'only a numbered form of the same name');
  assert.strictEqual(O.stdKey(h, 'Waldo Cortes Acosta', cut), 'waldo-cortes-acosta', 'no photo, no alias');
}
console.log('overview result links and cut-out keys ok');

// A fight within 3 weeks is confirmed: the hero drops "Reported headline bout" (owner, 2 Dec 2026).
{
  const page = O.build({ area: 'mma', now: Date.parse('2026-12-01T06:00:00Z'), events, results: { results: [], events: [] }, featured: {}, stories: [], champions: { mma: [] } }, h);
  assert(page.includes('Adesanya vs Magomedov') && !/Reported headline bout/.test(page), 'no reported note inside 3 weeks');
}
