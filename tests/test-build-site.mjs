import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, referencedDataFiles, analyticsId, DATA_DIRS, OPTIONAL_DATA, SOURCE_ONLY } from '../scripts/build-site.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const out = mkdtempSync(join(tmpdir(), 'befn-dist-'));
const report = build(ROOT, out);

test('reader pages and app files are published', () => {
  for (const name of ['index.html', 'privacy.html', 'terms.html', 'manifest.webmanifest', 'sw.js', 'robots.txt']) {
    assert.ok(existsSync(join(out, name)), name);
  }
  assert.ok(existsSync(join(out, 'assets', 'upcoming-cards.js')));
  assert.ok(existsSync(join(out, 'push', 'OneSignalSDKWorker.js')));
});

test('every data file a page requests is published', () => {
  const refs = referencedDataFiles(ROOT).filter(ref => existsSync(join(ROOT, ref)));
  assert.ok(refs.includes('data/results.json'));
  assert.ok(refs.includes('data/upcoming-cards.json'));
  for (const ref of refs) assert.ok(existsSync(join(out, ref)), ref);
});

test('no required data file is missing from the real build', () => {
  assert.deepEqual(report.missing, [], 'referenced but missing: ' + report.missing.join(', '));
});

test('a missing required feed is reported; an optional one is not', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'befn-fixture-'));
  const fixtureOut = join(fixture, 'dist');
  try {
    mkdirSync(join(fixture, 'data'));
    writeFileSync(join(fixture, 'data', 'present.json'), '{}');
    const optional = [...OPTIONAL_DATA.keys()].find(ref => !ref.includes('YYYY'));
    writeFileSync(join(fixture, 'index.html'),
      `<script>fetch('data/present.json');fetch('data/required.json');fetch('${optional}')</script>`);
    const r = build(fixture, fixtureOut);
    assert.deepEqual(r.missing, ['data/required.json']);
    assert.deepEqual(r.optionalMissing, [optional]);
    assert.ok(existsSync(join(fixtureOut, 'data', 'present.json')));
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('every OPTIONAL_DATA entry has a reason', () => {
  for (const [ref, reason] of OPTIONAL_DATA) assert.ok(reason && reason.length > 10, ref);
});

test('internal files and research data stay off the public site', () => {
  for (const path of ['AGENTS.md', 'CLAUDE.md', 'README.md', '.github', 'docs', 'qa', 'scripts', 'tests', 'threads-review', 'package.json',
    'data/ufc-research-archive.json', 'data/ufcalendar-fighter-research.json', 'data/ufc-research-workers']) {
    assert.ok(!existsSync(join(out, path)), path + ' must not be published');
  }
  // A folder under data/ is legitimate two ways: it is copied whole from DATA_DIRS, or it
  // exists because a page asks for a file inside it (data/sumo/*.json, say) and only those
  // referenced files are copied. Anything else is a folder nobody asked to publish.
  const allowedDirs = new Set([
    ...DATA_DIRS.map(dir => dir.split('/')[1]),
    ...referencedDataFiles(ROOT).map(ref => ref.split('/')).filter(parts => parts.length > 2).map(parts => parts[1]),
  ]);
  const published = readdirSync(join(out, 'data'));
  assert.ok(published.every(name => name.endsWith('.json') || allowedDirs.has(name)), published.join(', '));
  // 44 -> 45 on 28 Nov 2026: data/ufc-fighter-gyms.json (UFC profile "Trains at" line) is a referenced file.
  // 45 -> 46 on 28 Nov 2026: data/ufc-cutout-head-metrics.json (head measurements for consistent cut-outs).
  // 46 -> 47 on 1 Dec 2026: data/ufc-former-champions.json (belt picture beside former champions on the boards).
  // 47 -> 48 on 1 Dec 2026: data/cutout-standard-index.json (which fighters have a standard cut-out, assets/cutout-std.js);
  // its full register, data/cutout-standard-register.json, is not referenced and stays off the site.
  // 48 -> 49 on 1 Dec 2026: data/removed-bout-reasons.json (editorial reasons under "Off this card", assets/upcoming-cards.js).
  // 49 -> 50 on 1 Dec 2026: data/live-results.json (automated live results while a UFC card is on, assets/live-event.js).
  // 50 -> 51 on 3 Dec 2026: data/ufc-bmf-title.json (BMF belt in the Honours of its winners, assets/fighter-insights.js).
  // 51 -> 52 on 5 Dec 2026: data/ufc-prediction-history.json (past UFC predictions table, assets/fight-predictions.js, #755).
  // 52 -> 53 on 5 Dec 2026: data/ufc-hall-of-fame.json (UFC Hall of Fame page, assets/hall-of-fame.js, #765); the
  // hand-curated data/ufc-hall-of-fame-official.json is a build input only and is not referenced.
  // 53 -> 54 on 6 Dec 2026: data/ufc-ko-clips.json (UFC knockout clips on profiles and Analysis, assets/ko-clips.js).
  // 54 -> 55 on 7 Dec 2026: data/ufc-action-photo-register.json (action photo on UFC profiles, assets/fighter-profile-a.js).
  // 55 -> 56 on 8 Dec 2026: data/ufc-who-wins-weights.json (weight edge and home divisions for "Who wins?", assets/who-wins.js).
  // 56 -> 57 on 10 Dec 2026: data/fighter-instagram.json (Instagram tab on profiles, assets/fighter-instagram.js), written by the
  // build from data/instagram/instagram-embeds.csv; the CSV itself stays off the site.
  // 57 -> 58 on 14 Dec 2026: data/ufc-tape-edges.json (age and reach win shares on the tale of the tape, assets/fighter-insights.js).
  assert.ok(published.filter(name => name.endsWith('.json')).length <= 58, 'only referenced data files are published');
  assert.ok(!existsSync(join(out, 'data', 'instagram')), 'the Instagram CSV stays off the site');
  assert.ok(!existsSync(join(out, 'data', 'cutout-standard-register.json')), 'the standard cut-out register stays off the site');
  // Widening allowedDirs must not let a research file ride along inside a published folder:
  // only the files a page actually asks for are copied.
  for (const ref of ['data/sumo/official-portrait-research.json', 'data/sumo/portrait-intake-status.json']) {
    if (existsSync(join(ROOT, ref))) assert.ok(!existsSync(join(out, ref)), ref + ' must not be published');
  }
});

// 1 Dec 2026 (owner: "old cut-out folders are removed once every page is switched"): the old per-sport cut-outs stay in
// the repository as scripts/standardise-cutouts.py's input, but only the standard set is published.
test('the old cut-out folders stay in the repository but off the site; the standard set is published', () => {
  assert.deepEqual([...SOURCE_ONLY].sort(), ['assets/img/boxing-cutouts', 'assets/img/mma-cutouts', 'assets/img/ufc-cutouts']);
  for (const dir of SOURCE_ONLY) assert.ok(!existsSync(join(out, dir)), dir + ' must not be published');
  assert.ok(existsSync(join(out, 'assets', 'img', 'cutouts-std', 'ufc')), 'the standard cut-outs are published');
  assert.ok(existsSync(join(out, 'assets', 'img', 'ufc-champions')), 'the belt portraits are still published');
});

test('derived per-fighter statistics are published, JSON only', () => {
  const stats = join(out, 'data', 'ufc-stats');
  if (!existsSync(join(ROOT, 'data', 'ufc-stats'))) return;
  assert.ok(existsSync(join(stats, 'names.json')));
  const fighters = readdirSync(join(stats, 'fighters'));
  assert.ok(fighters.length > 500, 'fighter files are requested by computed path and must be copied');
  assert.ok(fighters.every(name => name.endsWith('.json')));
});

// A tripwire for runaway growth, not a budget. The published site was 156 MB on 2026-11-22
// (assets 142 MB: kimarite clips 54, UFC and poster images 44, Sumo portraits 43; data 47 MB),
// all of it owner-cleared media the site is meant to serve. The old 80 MB line was written when
// the build was a fraction of that and had been failing since the Sumo merge.
// 2026-11-25: 197.7 MB, almost all the growth being UFC headshots and cutouts (assets/img
// 44 -> 84 MB, #487); kimarite 54, Sumo portraits 43, data 52. The 200 MB line would have tripped
// on the next photo batch. 260 MB keeps about 30% headroom, as before: room for more approved
// photos, small enough that an unintended folder (raw research, video masters) still trips it.
// 2026-11-30: 276 MB before cut-outs, about 315 MB with them, after the owner approved ESPN headshots
// for 1,118 retired UFC fighters (portrait, card and thumbnail crops about 21 MB, cut-outs about
// 39 MB) on top of the retired fighters' profile files (data/ufc-stats/departed, #655/#656).
// 410 MB keeps the same ~30% headroom.
// 2026-12-01: 392 MB with the standard cut-outs (#683/#686) beside the old ones; about 323 MB once the old
// per-sport cut-out folders became source-only (about 69 MB off). The 410 MB line stays.
// 2026-12-06: 375 MB on main, 419 MB with the 100 UFC knockout clips and stills the owner cleared that day
// (assets/img/ufc-ko, about 44 MB). 540 MB keeps about 30% headroom.
// 2026-12-07: about 470 MB with the 35 vintage knockouts (#775) and 42 submission clips (assets/img/ufc-sub, about 30 MB).
// Still under the 540 MB line.
// 2026-12-08: about 615 MB with 157 more owner-cleared finish clips from five UFC uploads (about 90 MB,
// re-encoded at CRF 27 to keep phones light). 800 MB keeps about 30% headroom.
test('the build does not grow unexpectedly', () => {
  assert.ok(report.megabytes < 800,`dist is ${report.megabytes} MB; if this growth is intended, raise the limit deliberately`);
});

test.after(() => rmSync(out, { recursive: true, force: true }));

test('stylesheets are bundled per unbroken run, in order, without crossing an inline <style>', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'befn-css-'));
  const fixtureOut = join(fixture, 'dist');
  try {
    mkdirSync(join(fixture, 'assets'));
    for (const n of ['a', 'b', 'c', 'd']) writeFileSync(join(fixture, 'assets', n + '.css'), '.' + n + '{color:red}');
    writeFileSync(join(fixture, 'sw.js'), "const SHELL = [\n  '/',\n];\n");
    writeFileSync(join(fixture, 'index.html'),
      '<link rel="stylesheet" href="assets/a.css?v=1"><script src="x.js"></script><link rel="stylesheet" href="assets/b.css">' +
      '<style>.inline{}</style><link rel="stylesheet" href="assets/c.css"><link rel="stylesheet" href="assets/d.css?v=2">');
    const r = build(fixture, fixtureOut);
    assert.equal(r.styles.length, 2, 'two runs, split by the inline style');
    const html = readFileSync(join(fixtureOut, 'index.html'), 'utf8');
    assert.match(html, /^<link rel="stylesheet" href="assets\/site\.[a-f0-9]{12}\.css"><script src="x\.js"><\/script><style>\.inline\{\}<\/style><link rel="stylesheet" href="assets\/site\.[a-f0-9]{12}\.css">$/);
    const first = readFileSync(join(fixtureOut, r.styles[0]), 'utf8');
    assert.ok(first.indexOf('.a{') < first.indexOf('.b{'), 'page order kept');
    const sw = readFileSync(join(fixtureOut, 'sw.js'), 'utf8');
    for (const n of r.styles) assert.ok(sw.includes("'/" + n + "'"), 'service worker caches ' + n);
  } finally { rmSync(fixture, { recursive: true, force: true }); }
});

test('the real build bundles the site stylesheets', () => {
  assert.ok(report.styles.length >= 1);
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.ok((html.match(/rel="stylesheet"/g) || []).length < 15, 'far fewer stylesheet requests than the ~40 in the source page');
});

test('Google Analytics goes into every page head only when config/analytics.json has an ID', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'befn-ga-'));
  try {
    mkdirSync(join(fixture, 'config'));
    writeFileSync(join(fixture, 'index.html'), '<!doctype html><html><head><title>x</title></head><body><header>h</header></body></html>');
    writeFileSync(join(fixture, 'sumo.html'), '<html><head lang="en"><title>s</title></head></html>');
    writeFileSync(join(fixture, 'verify123.html'), 'verify123');
    writeFileSync(join(fixture, 'config', 'analytics.json'), '{"ga4MeasurementId":""}');
    let r = build(fixture, join(fixture, 'blank'));
    assert.deepEqual(r.analyticsPages, []);
    assert.ok(!readFileSync(join(fixture, 'blank', 'index.html'), 'utf8').includes('gtag'));

    writeFileSync(join(fixture, 'config', 'analytics.json'), '{"ga4MeasurementId":"G-TEST12345"}');
    r = build(fixture, join(fixture, 'on'));
    assert.deepEqual(r.analyticsPages.sort(), ['index.html', 'sumo.html']);
    const page = readFileSync(join(fixture, 'on', 'index.html'), 'utf8');
    assert.match(page, /^<!doctype html><html><head><script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-TEST12345"><\/script><script>.*gtag\('config','G-TEST12345'\);<\/script><title>/);
    assert.equal(page.match(/googletagmanager/g).length, 1, 'not inside <header>');
    assert.equal(readFileSync(join(fixture, 'on', 'verify123.html'), 'utf8'), 'verify123');

    r = build(fixture, join(fixture, 'app'), null, { analytics: false });
    assert.deepEqual(r.analyticsPages, []);

    writeFileSync(join(fixture, 'config', 'analytics.json'), '{"ga4MeasurementId":"UA-1234-1\'"}');
    assert.throws(() => analyticsId(fixture), /G-XXXXXXXXXX/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test('the committed analytics config is valid', () => {
  assert.doesNotThrow(() => analyticsId(ROOT));
});
