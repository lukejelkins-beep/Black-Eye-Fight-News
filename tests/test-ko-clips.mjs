import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ko = require('../assets/ko-clips.js');
const reg = JSON.parse(readFileSync(new URL('../data/ufc-ko-clips.json', import.meta.url)));
ko._use(reg);

test('the register holds 334 owner-cleared clips (290 knockouts, 44 submissions) whose files exist', () => {
  assert.equal(reg.schema, 1);
  assert.equal(reg.rights, 'owner-cleared');
  assert.equal(reg.clips.length, 334);
  assert.equal(ko.all().length, 334);
  assert.equal(ko.knockouts().length, 290);
  assert.equal(ko.submissions().length, 44);
  assert.equal(new Set(reg.clips.map(c => c.id)).size, 334);
  for (const c of reg.clips) {
    for (const f of [c.video, c.still]) assert.ok(existsSync(new URL('../' + f, import.meta.url)), f);
    assert.match(c.date, /^\d{4}-\d\d-\d\d$/);
    assert.ok(c.winner && c.loser && c.method && reg.sources[c.source], c.id);
    // Fighters from before the UFC statistics era (UFC 1 to 17) have no profile, so no slug.
    if (c.era !== 'vintage') assert.ok(c.winnerSlug, c.id);
    // Submissions live in their own folder and say so in the method.
    if (c.finish === 'sub') assert.ok(c.video.startsWith('assets/img/ufc-sub/') && /submission/i.test(c.method), c.id);
    else assert.ok(c.video.startsWith('assets/img/ufc-ko/'), c.id);
  }
});

test('every winner with a slug has a UFC profile file', () => {
  for (const c of reg.clips.filter(c => c.winnerSlug)) {
    const live = new URL('../data/ufc-stats/fighters/' + c.winnerSlug + '.json', import.meta.url);
    const gone = new URL('../data/ufc-stats/departed/' + c.winnerSlug + '.json', import.meta.url);
    assert.ok(existsSync(live) || existsSync(gone), c.winnerSlug);
  }
});

test('lookups by fighter and by bout', () => {
  assert.deepEqual(ko.forFighter('Rich Franklin').map(c => c.id), ['rich-franklin-chuck-liddell-2010', 'rich-franklin-nate-quarry-2005']);
  assert.equal(ko.forBout({ winner: 'Gerard Gordeau', loser: 'Teila Tuli', date: '1993-11-12' }).id, 'gerard-gordeau-teila-tuli-1993');
  assert.deepEqual(ko.forFighter('Dustin Poirier').map(c => c.id), ['dustin-poirier-benoit-saint-denis-2024', 'dustin-poirier-conor-mcgregor-2021', 'dustin-poirier-max-holloway-2012']);
  assert.equal(ko.forFighter('dustin-poirier').length, 3);
  assert.equal(ko.forFighter('Nobody Atall').length, 0);
  assert.equal(ko.forBout({ winner: 'Dustin Poirier', loser: 'Conor McGregor', date: '2021-01-24' }).id, 'dustin-poirier-conor-mcgregor-2021');
  assert.equal(ko.forBout({ winner: 'Conor McGregor', loser: 'Dustin Poirier', date: '2021-01-24' }), null);
  assert.equal(ko.techniques().reduce((n, g) => n + g.clips.length, 0), 290);
  // Every submission lands in a named hold group, none falls through.
  const subs = ko.techniques('sub');
  assert.equal(subs.reduce((n, g) => n + g.clips.length, 0), 44);
  assert.deepEqual(ko.forFighter('Charles Oliveira').filter(ko.isSub).map(c => c.id), ['charles-oliveira-hatsu-hioki-2014', 'charles-oliveira-eric-wisely-2012']);
  assert.equal(ko.forBout({ winner: 'Nate Diaz', loser: 'Conor McGregor', date: '2016-03-05' }).finish, 'sub');
});

test('a clip is silent, inline and starts on its still', () => {
  const h = ko.html(ko.forFighter('Dustin Poirier')[1], { who: 'opponent' });
  assert.match(h, /<video muted playsinline preload="none"/);
  assert.match(h, /poster="assets\/img\/ufc-ko\/dustin-poirier-conor-mcgregor-2021\.webp"/);
  assert.match(h, /def\. Conor McGregor/);
  assert.match(h, /UFC 257 · Jan 2021/);
  assert.equal(ko.html({ video: 'https://evil.example/x.mp4', still: 'x.webp' }), '');
  const sub = ko.html(ko.forBout({ winner: 'Khabib Nurmagomedov', loser: 'Justin Gaethje', date: '2020-10-24' }));
  assert.match(sub, /src="assets\/img\/ufc-sub\/khabib-nurmagomedov-justin-gaethje-2020\.mp4"/);
  assert.match(sub, /aria-label="Play the submission: Khabib Nurmagomedov def\. Justin Gaethje"/);
  assert.match(sub, /Submission \(triangle choke\) · R2 1:34 · UFC 254 · Oct 2020/);
});
