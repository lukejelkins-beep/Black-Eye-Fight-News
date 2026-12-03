// Standard cut-outs (owner decision 7, 1 Dec 2026): assets/cutout-std.js and the pages that use it.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const S = require('../assets/cutout-std.js');
const ROOT = path.join(__dirname, '..');

assert.strictEqual(S.ready(), false);
S._take({ version: 1, dir: 'assets/img/cutouts-std/', ufc: ['ilia-topuria'], boxing: ['oleksandr-usyk'], mma: [], champion: [] });
assert.strictEqual(S.ready(), true);
assert.strictEqual(S.has('ufc', 'ilia-topuria'), true);
assert.strictEqual(S.has('boxing', 'ilia-topuria'), false);
assert.strictEqual(S.has('ufc', '../x'), false);
assert.strictEqual(S.url('ufc', 'ilia-topuria', 's'), 'assets/img/cutouts-std/ufc/ilia-topuria-sm.webp');
assert.strictEqual(S.url('ufc', 'ilia-topuria', 'l'), 'assets/img/cutouts-std/ufc/ilia-topuria.webp');
assert.strictEqual(S.url('ufc', 'nobody', 'l'), '');
assert.strictEqual(S.setOf('assets/img/boxing-cutouts/'), 'boxing');
assert.strictEqual(S.setOf('assets/img/mma-cutouts/'), 'mma');
assert.strictEqual(S.setOf('assets/img/ufc-cutouts/'), 'ufc');
// Pages tag each register with its set (1 Dec 2026: the old per-sport folders are pipeline sources, not published).
for (const set of ['ufc', 'boxing', 'mma', 'champion']) assert.strictEqual(S.setOf(set), set);

// Three sizes, no frame: the image carries its size and nothing else.
const small = S.img('ufc', 'ilia-topuria', 's', 'Ilia <Topuria>');
assert.ok(small.includes('class="befn-std befn-std-s"') && small.includes('width="96" height="120"'));
assert.ok(small.includes('alt="Ilia &lt;Topuria&gt;"'));
assert.ok(S.img('ufc', 'ilia-topuria', 'm').includes('width="192" height="240"'));
assert.ok(S.img('ufc', 'ilia-topuria', 'l').includes('width="224" height="280"'));
// No standard cut-out: no image and no placeholder, but the slot keeps its space.
assert.strictEqual(S.img('ufc', 'nobody', 's'), '');
const empty = S.slot('ufc', 'nobody', 's');
assert.ok(empty.includes('befn-std-slot-s') && !empty.includes('<img'));

// remap: a merged register map narrowed to fighters with a standard cut-out, pointing at the standard folder.
S._take({ version: 1, dir: 'assets/img/cutouts-std/', ufc: ['ilia-topuria'], boxing: ['tyson-fury'], mma: [], champion: [] });
assert.deepStrictEqual(S.remap({ 'ilia-topuria': { ok: true, dir: 'ufc' }, 'tyson-fury': { ok: true, dir: 'boxing' },
  'no-std': { ok: true, dir: 'ufc' }, 'dropped': { ok: false } }),
  { 'ilia-topuria': { ok: true, dir: 'assets/img/cutouts-std/ufc/', set: 'ufc' }, 'tyson-fury': { ok: true, dir: 'assets/img/cutouts-std/boxing/', set: 'boxing' } });
assert.strictEqual(S.first(['mma', 'ufc'], 'ilia-topuria', 's'), 'assets/img/cutouts-std/ufc/ilia-topuria-sm.webp');
assert.strictEqual(S.slugOf('Jan Błachowicz'), 'jan-blachowicz');
// No page draws a greyed loser or a disc around a standard cut-out (owner decision 7).
for (const f of ['snapshot-result.css', 'snapshot-b.css']) assert.ok(!/is-lost\{filter|sb-disc/.test(fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8')), f);
// A UFC fighter reads the ufc set, then the champion set (a current champion is never shown blank, owner 1 Dec 2026).
S._take({ version: 1, dir: 'assets/img/cutouts-std/', ufc: ['a-b'], boxing: [], mma: [], champion: ['islam-makhachev'] });
assert.strictEqual(S.first(['ufc', 'champion'], 'islam-makhachev', 'l'), 'assets/img/cutouts-std/champion/islam-makhachev.webp');
assert.strictEqual(S.first(['ufc', 'champion'], 'a-b', 's'), 'assets/img/cutouts-std/ufc/a-b-sm.webp');
assert.strictEqual(S.first(['ufc', 'champion'], 'nobody', 'l'), '');
// remap gives a champion with no head-and-shoulders cut-out their belt portrait (Volkanovski on the Overview, 2 Dec 2026).
assert.deepStrictEqual(S.remap({ 'islam-makhachev': { ok: false }, 'a-b': { ok: true, dir: 'ufc' } }),
  { 'a-b': { ok: true, dir: 'assets/img/cutouts-std/ufc/', set: 'ufc' }, 'islam-makhachev': { ok: true, dir: 'assets/img/cutouts-std/champion/', set: 'champion' } });
// A malformed index leaves every set empty rather than throwing.
S._take(null);
assert.strictEqual(S.has('ufc', 'ilia-topuria'), false);

// The committed index lists only files that exist.
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cutout-standard-index.json'), 'utf8'));
S._take(index);
for (const set of ['ufc', 'boxing', 'mma']) {
  assert.ok(Array.isArray(index[set]) && index[set].length > 0, set);
  for (const slug of index[set].slice(0, 50)) {
    for (const size of ['s', 'l']) assert.ok(fs.existsSync(path.join(ROOT, S.url(set, slug, size))), S.url(set, slug, size));
  }
}

// The CSS never rounds, masks, flips or fades a standard cut-out.
const css = fs.readFileSync(path.join(ROOT, 'assets/cutout-std.css'), 'utf8');
for (const [k, v] of [['width', '96px'], ['width', '192px'], ['width', '224px']]) assert.ok(css.includes(k + ':' + v), v);
assert.ok(!/scaleX\(-1\)|border-radius:50%/.test(css));
// The switched places no longer fade the loser's picture or draw the flag disc.
const rows = fs.readFileSync(path.join(ROOT, 'assets/results-rows.css'), 'utf8');
assert.ok(!/:is\(\.result-contender-info,\.result-photo\)\{opacity/.test(rows));
assert.ok(!fs.readFileSync(path.join(ROOT, 'assets/snapshot-b.css'), 'utf8').includes('sb-row-fig'));
assert.ok(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('assets/cutout-std.js?v='));
console.log('cutout-std ok');

// The old per-sport cut-out folders are kept in the repository as the standardiser's input but are not published
// (scripts/build-site.mjs SOURCE_ONLY, 1 Dec 2026), so no page script, page or service worker may name a file in them.
{
  const OLD = /['"`]\/?assets\/img\/(?:ufc|boxing|mma)-cutouts\//;
  const files = fs.readdirSync(path.join(ROOT, 'assets')).filter(f => /\.(m?js|css|html)$/.test(f)).map(f => path.join(ROOT, 'assets', f))
    .concat(fs.readdirSync(ROOT).filter(f => /\.html$|^sw\.js$/.test(f)).map(f => path.join(ROOT, f)));
  for (const f of files) assert.ok(!OLD.test(fs.readFileSync(f, 'utf8')), path.relative(ROOT, f) + ' names an unpublished old cut-out folder');
  const build = fs.readFileSync(path.join(ROOT, 'scripts', 'build-site.mjs'), 'utf8');
  for (const d of ['ufc', 'boxing', 'mma']) assert.ok(build.includes("'assets/img/" + d + "-cutouts'"), d + '-cutouts is listed as source-only in the build');
}

// Same fighter under two spellings (owner, 3 Dec 2026: "fix the spelling"): the index's aliases point a profile slug at
// the cut-out filed under the other spelling. An alias never points at a missing cut-out or overrides a real one.
{
  const fresh = () => { delete require.cache[require.resolve('../assets/cutout-std.js')]; return require('../assets/cutout-std.js'); };
  const T = fresh();
  T._take({ version: 1, ufc: ['cam-nelson', 'real-one'], aliases: { ufc: { 'cameron-nelson': 'cam-nelson', 'ghost': 'not-held', 'real-one': 'cam-nelson' } } });
  assert.equal(T.url('ufc', 'cameron-nelson', 'l'), 'assets/img/cutouts-std/ufc/cam-nelson.webp');
  assert.equal(T.url('ufc', 'cameron-nelson', 's'), 'assets/img/cutouts-std/ufc/cam-nelson-sm.webp');
  assert.equal(T.has('ufc', 'ghost'), false);
  assert.equal(T.url('ufc', 'real-one', 'l'), 'assets/img/cutouts-std/ufc/real-one.webp');
  assert.equal(T.has('boxing', 'cameron-nelson'), false);
  // The shipped index: every alias resolves to a file on disk.
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cutout-standard-index.json'), 'utf8'));
  const S2 = fresh(); S2._take(idx);
  for (const [set, m] of Object.entries(idx.aliases || {}))
    for (const a of Object.keys(m)) assert.ok(fs.existsSync(path.join(ROOT, S2.url(set, a, 'l'))), a);
  fresh();
}
