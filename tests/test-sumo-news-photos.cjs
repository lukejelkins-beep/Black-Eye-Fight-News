'use strict';
// Sumo news photos (owner, 3 Dec 2026: "more visual with photos, similar to the other areas").
// The rikishi a translated headline names, read from the Japanese original, and the approved JSA picture shown
// for him; then the Sumo News view drawn with the same lead, cards and timeline as Boxing and MMA.
const assert = require('node:assert/strict');
const P = require('../assets/sumo-news-photos.js');
const F = require('../assets/news-front.js');

const sha = n => String(n).repeat(64).slice(0, 64);
const roster = { rikishi: [
  { sourceId: 1, shikonaEn: 'Onosato', shikonaJp: '大の里　泰輝' },
  { sourceId: 2, shikonaEn: 'Kirishima', shikonaJp: '霧島　鐵力' },
  { sourceId: 3, shikonaEn: 'Hakuyu', shikonaJp: '白熊(はくゆう)' },
  { sourceId: 4, shikonaEn: 'Kagayaki', shikonaJp: '輝　大士' },
  { sourceId: 5, shikonaEn: 'Fujiseiun', shikonaJp: '藤青雲　龍輝' },
  { sourceId: 6, shikonaEn: 'Nophoto', shikonaJp: '無写真' },
  { sourceId: 7, shikonaEn: 'Badsum', shikonaJp: '偽写真山' },
  { sourceId: 8, shikonaEn: 'Notapproved', shikonaJp: '未承認山' }
] };
const photos = {}, cutouts = {}, heads = {};
[1, 2, 3, 4, 5, 7, 8].forEach(id => {
  photos[id] = { approved: id !== 8, sha256: sha(id) };
  heads[id] = { path: 'assets/sumo-photos/head/jsa-' + id + '.webp', sourceSha256: id === 7 ? sha(9) : sha(id) };
  if (id !== 5) cutouts[id] = { path: 'assets/sumo-photos/cutout/jsa-' + id + '.webp', sourceSha256: id === 7 ? sha(9) : sha(id) };
});
const index = P.buildIndex({ roster, photos, cutouts, heads });
const names = (jp, en) => P.named({ originalTitle: jp, title: en || '' }, index).map(w => w.name);

// Register checks: same rule as sumo.js (approved, derivative made from that exact file).
assert.equal(P.ringKanji('大の里　泰輝'), '大の里');
assert.equal(P.ringKanji('白熊(はくゆう)'), '白熊');
const ids = index.map(w => w.name);
assert(!ids.includes('Nophoto'), 'no picture held: not in the index');
assert(!ids.includes('Badsum'), 'a cut-out or head made from another file is refused');
assert(!ids.includes('Notapproved'), 'an unapproved photo is refused');
assert(!ids.includes('Kagayaki'), 'a one-kanji ring name never counts');
assert.equal(index.find(w => w.name === 'Fujiseiun').cutout, '', 'no cut-out held: head crop only');

// Who a headline names.
assert.deepEqual(names('横綱・大の里、優勝一夜明け会見'), ['Onosato']);
assert.deepEqual(names('熊本出身の藤青雲、大関霧島の胸借りる'), ['Fujiseiun', 'Kirishima'], 'headline order; a 2-kanji name after a rank counts');
assert.deepEqual(names('霧島市で相撲大会'), [], 'a 2-kanji name with no rank and no English name is a place, not the rikishi');
assert.deepEqual(names('霧島が稽古', 'Kirishima trains hard'), ['Kirishima'], 'a 2-kanji name counts when the translation names him too');
assert.deepEqual(names('動物園の白熊が人気', 'Polar bear popular at the zoo'), [], 'ordinary word: no match');
assert.deepEqual(names('元大関霧島の陸奥親方', 'Former Ozeki Kirishima'), [], 'a "former" rank means a retired man');
assert.deepEqual(names('輝く笑顔'), []);
assert.deepEqual(names(''), []);

// Decorate: head for cards and rows, cut-outs (up to two) for the lead; stories without a rikishi unchanged.
const base = [
  { title: 'Fujiseiun and Ōzeki Kirishima', originalTitle: '藤青雲、大関霧島の胸借りる', url: 'https://example.com/a', source: 'Nikkan Sports', sport: 'sumo', language: 'ja', translatedFrom: 'Japanese', translationProvider: 'DeepL', publishedAt: '2026-12-02T10:00:00Z' },
  { title: 'Onosato press conference', originalTitle: '大の里 会見全文', url: 'https://example.com/b', source: 'Sports Hochi', sport: 'sumo', language: 'ja', translatedFrom: 'Japanese', translationProvider: 'DeepL', publishedAt: '2026-12-02T09:00:00Z' },
  { title: 'A sumo show opens in Kabukicho', originalTitle: '相撲ショー 歌舞伎町に誕生', url: 'https://example.com/c', source: 'Yahoo! News Japan', sport: 'sumo', language: 'ja', translatedFrom: 'Japanese', translationProvider: 'DeepL', publishedAt: '2026-12-02T08:00:00Z' }
];
const d = P.decorate(base, index);
assert.equal(d[0].sumoPhoto.head, 'assets/sumo-photos/head/jsa-5.webp', 'first named rikishi with a head crop');
assert.deepEqual(d[0].sumoPhoto.cutouts.map(c => c.name), ['Kirishima'], 'only rikishi with a cut-out stand in the lead');
assert.equal(d[2], base[2], 'no rikishi: the story is unchanged');
assert(!('sumoPhoto' in base[0]), 'the feed objects are not changed');

// The Sumo News view.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = { esc, safeURL: u => esc(u) };
const now = Date.parse('2026-12-02T12:00:00Z');
const html = F.pageHTML({ view: 'sumo', sort: 'latest', clusters: F.buildClusters(d), updatedAt: '2026-12-02T11:00:00Z', now, tz: 'UTC' }, h);
assert(/class="nwa-top/.test(html), 'top section with photo stories');
assert(/nwa-lead is-sumo/.test(html) && /nwa-rikishi-band/.test(html), 'the lead is a rikishi band');
assert(html.includes('src="assets/sumo-photos/cutout/jsa-2.webp"'), 'the lead shows the cut-out');
assert(/nwa-card-img is-rikishi"><img src="assets\/sumo-photos\/head\/jsa-1\.webp"/.test(html), 'a side card shows the head crop');
assert(/<article class="nwa-row" data-sport="sumo" data-url="https:\/\/example\.com\/c">/.test(html), 'a story with no rikishi is a text row');
assert(html.includes('From Japan, headlines translated by DeepL'), 'translation credited in the head');
assert.equal((html.match(/class="nwa-translated"/g) || []).length, 3, 'every story says translated');
// Owner, 7 Dec 2026: no visible photo source line; the credits page is linked from the footer.
assert(!html.includes('Rikishi photos ©'), 'no visible JSA credit line');
assert(!html.includes('Sumo news from Japan'), 'no old text box on the Sumo view');
assert(!/src="#"/.test(html), 'no image without a vetted path');

// Without the registers (still loading), the same stories show as text, with no credit line.
const plain = F.pageHTML({ view: 'sumo', sort: 'latest', clusters: F.buildClusters(base), now, tz: 'UTC' }, h);
assert(!plain.includes('sumo-photos') && !plain.includes('Rikishi photos'), 'no pictures before the registers load');
assert(plain.includes('Onosato press conference'), 'the stories still show');

// The page lets only BEFN's own Sumo derivatives through its URL guard.
const fs = require('node:fs');
const app = fs.readFileSync(require('node:path').join(__dirname, '..', 'assets', 'app-inline-2.js'), 'utf8');
assert(app.includes('assets\\/sumo-photos\\/(?:head|cutout)\\/[a-zA-Z0-9_-]+\\.webp$'), 'safeURL allows the Sumo head and cut-out files');
const page = fs.readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
assert(page.indexOf('assets/sumo-news-photos.js') > 0 && page.indexOf('assets/sumo-news-photos.js') < page.indexOf('assets/app-inline-2.js'), 'index.html loads the module before the page code');

console.log('Sumo news photos passed');
