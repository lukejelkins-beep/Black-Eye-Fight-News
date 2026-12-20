#!/usr/bin/env node
/* Build the public site into dist/ so Render publishes reader files only.
 *
 * Render used to publish the repository root, which made research archives,
 * provider caches, workflows and internal docs downloadable from the live site.
 * This script copies an allowlist instead:
 *   - root pages and app files (HTML, manifest, service worker, robots.txt)
 *   - assets/ and push/, except the source-only folders in SOURCE_ONLY
 *   - only the data/*.json files that the pages or scripts actually request
 *   - whole derived-data folders in DATA_DIRS, whose files are requested by a
 *     computed path (e.g. data/ufc-stats/fighters/<slug>.json), JSON only
 *
 * A data file the code references but the repo lacks FAILS the build (exit 1),
 * unless it is listed in OPTIONAL_DATA with a reason. A silently missing feed
 * used to ship as a green build and only show up as a broken page.
 *
 * Usage: node scripts/build-site.mjs [--out dist]
 * Render: build command `node scripts/build-site.mjs`, publish directory `dist`.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReleaseManifest, MANIFEST_PATH } from './release-manifest.mjs';
import { buildInstagramEmbeds, JSON_PATH as INSTAGRAM_JSON } from './instagram-embeds.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.indexOf('--out');
const OUT = resolve(ROOT, outArg > -1 ? process.argv[outArg + 1] : 'dist');

const ROOT_FILE = /^(.+\.html|manifest\.webmanifest|sw\.js|robots\.txt)$/;
const COPY_DIRS = ['assets', 'push'];
// Folders under assets/ that stay in the repository as pipeline input but are never published.
// The old per-sport cut-outs (assets/img/ufc-cutouts, boxing-cutouts, mma-cutouts) are the source
// scripts/standardise-cutouts.py makes the standard set from (assets/img/cutouts-std/), and the photo
// runner and cut-out builders write them there. Every page reads the standard set since #683/#686, so
// the originals are kept out of the site (owner, 1 Dec 2026: "old cut-out folders are removed once
// every page is switched"; docs/design/DECISIONS.md).
export const SOURCE_ONLY = ['assets/img/ufc-cutouts', 'assets/img/boxing-cutouts', 'assets/img/mma-cutouts'];
// Public, derived statistics loaded per fighter at runtime. Never add raw
// research or provider caches here.
// data/sumo/basho-archive and data/sumo/banzuke-release hold one saved tournament or banzuke per
// file, loaded by the Sumo Basho review and Banzuke changes pages; published with the provider's
// permission (owner, 24 Nov 2026; docs/design/DECISIONS.md).
// data/ufc-credentials-display holds reader copies of the credentials programme, one small file per profile, built
// by scripts/build-ufc-credentials-display.mjs (the research files in data/ufc-credentials are never published).
// data/boxing/careers holds one boxer's full pro record per file (scripts/build-boxing-careers.py, owner 10 Dec 2026),
// loaded when that boxer's profile opens, and data/boxing/punch-stats their CompuBox counts (PR #835).
export const DATA_DIRS = ['data/ufc-stats', 'data/ufc-credentials-display', 'data/sumo/basho-archive', 'data/sumo/banzuke-release', 'data/boxing/careers', 'data/boxing/punch-stats'];
// Referenced data files that may legitimately be absent. Each needs a reason.
export const OPTIONAL_DATA = new Map([
  // Placeholders in code comments, not real requests.
  ['data/sumo/banzuke-release/YYYYMM.json', 'path template in a comment (assets/sumo.js)'],
  ['data/sumo/basho-archive/YYYYMM.json', 'path template in a comment (assets/sumo-review-data.mjs)'],
  // fighter-insights.js loads reviewed cohorts tolerantly (a 404 becomes null);
  // the ranked cohort has not been published yet.
  ['data/ufc-ranked-profiles.json', 'unpublished reviewed cohort, fetched with a null fallback'],
  // Past UFC picks (owner, 4 Dec 2026): written only by ufc-market-odds-fit.yml, which alone can read the private
  // closing-line cache; assets/fight-predictions.js fetches it with a null fallback and hides the section until it lands.
  ['data/ufc-prediction-history.json', 'written by the market-odds fit workflow after merge; fetched with a null fallback'],
]);
// Data files the build writes itself from a source file in the repo (so the repo holds no copy of the output).
// Instagram on profiles (owner, 9 Dec 2026): data/instagram/instagram-embeds.csv -> data/fighter-instagram.json.
export const GENERATED_DATA = new Map([[INSTAGRAM_JSON, buildInstagramEmbeds]]);
// Google Analytics 4 (owner, 14 Dec 2026: "Add Google Analytics", to measure a small paid ad test).
// The Measurement ID lives in config/analytics.json, not a Render env var: the release gate
// (.github/workflows/befn-render-deploy-recovery.yml) rebuilds dist in CI and compares its file hashes
// with the live site, so Render and CI must inject the same tag. A blank ID adds nothing.
export const ANALYTICS_CONFIG = 'config/analytics.json';
const GA4_ID = /^G-[A-Z0-9]{4,20}$/;
export function analyticsId(root = ROOT) {
  const file = join(root, ANALYTICS_CONFIG);
  if (!existsSync(file)) return '';
  const id = String(JSON.parse(readFileSync(file, 'utf8')).ga4MeasurementId || '').trim();
  if (id && !GA4_ID.test(id)) throw new Error(ANALYTICS_CONFIG + ': ga4MeasurementId must look like G-XXXXXXXXXX');
  return id;
}
export function analyticsTag(id) {
  return '<script async src="https://www.googletagmanager.com/gtag/js?id=' + id + '"></script>' +
    "<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','" + id + "');</script>";
}
/* Put the tag first in every published page that has a <head> (a bare verification file has none). Returns the pages. */
export function injectAnalytics(out, names, id) {
  if (!id) return [];
  const tagged = [];
  for (const name of names.filter(n => n.endsWith('.html'))) {
    const file = join(out, name), html = readFileSync(file, 'utf8');
    const head = html.match(/<head(?:\s[^>]*)?>/i);
    if (!head) continue;
    const at = head.index + head[0].length;
    writeFileSync(file, html.slice(0, at) + analyticsTag(id) + html.slice(at));
    tagged.push(name);
  }
  return tagged;
}
const DATA_REF = /(?:^|[^A-Za-z0-9_-])\/?(data\/[A-Za-z0-9_./-]+?\.json)/g;

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

export function rootFiles(root = ROOT) {
  return readdirSync(root).filter(name => ROOT_FILE.test(name) && statSync(join(root, name)).isFile());
}

/* Every data/*.json path named in a root page, the service worker or a script under assets/. */
export function referencedDataFiles(root = ROOT) {
  const sources = rootFiles(root).map(name => join(root, name));
  if (existsSync(join(root, 'assets'))) {
    sources.push(...walk(join(root, 'assets')).filter(file => /\.(m?js|html)$/.test(file)));
  }
  const found = new Set();
  for (const file of sources) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(DATA_REF)) found.add(match[1]);
  }
  return [...found].sort();
}

/* Speed (owner, 20 Dec 2026: "lagging when I try to load pages"). Most data files in the repo are pretty-printed
 * for readable diffs, which makes the biggest ones up to twice the size a phone has to parse (the post-fight totals
 * are 6.8 MB as stored, 3.9 MB without the indentation). The published copy of every data file of MIN_MINIFY_BYTES
 * or more is rewritten without whitespace: the same values in the same order, so every reader sees the same data.
 * A file that does not parse is copied as it is. Returns the number of files rewritten and the bytes saved. */
export const MIN_MINIFY_BYTES = 64 * 1024;
export function minifyData(out) {
  let files = 0, saved = 0;
  const dir = join(out, 'data');
  if (!existsSync(dir)) return { files, saved };
  for (const file of walk(dir)) {
    if (!file.endsWith('.json')) continue;
    const size = statSync(file).size;
    if (size < MIN_MINIFY_BYTES) continue;
    const text = readFileSync(file, 'utf8');
    let compact;
    try { compact = JSON.stringify(JSON.parse(text)); } catch { continue; }
    if (compact.length >= text.length) continue;
    writeFileSync(file, compact + '\n');
    files++; saved += size - statSync(file).size;
  }
  return { files, saved };
}

/* Fewer stylesheet requests (speed, 28 Nov 2026). In the published index.html, each unbroken run of
 * <link rel="stylesheet" href="assets/....css"> (only scripts between them, no inline <style>) is joined, in page
 * order, into one assets/site.<hash>.css that takes the run's first link's place. Inline <style> blocks sit between
 * some runs, so each run is bundled on its own and the cascade order is unchanged. Nothing bundled uses @import.
 * The service worker's shell list gains the bundles. The source files stay in dist for anything else that names
 * them. Returns the bundle names. */
const STYLE_LINK = /<link rel="stylesheet" href="(assets\/[A-Za-z0-9_.-]+\.css)(?:\?[^"]*)?">/g;
export function bundleStyles(out) {
  const page = join(out, 'index.html');
  if (!existsSync(page)) return [];
  const html = readFileSync(page, 'utf8');
  const links = [...html.matchAll(STYLE_LINK)].filter(m => existsSync(join(out, m[1])));
  const runs = [];
  for (const m of links) {
    const run = runs[runs.length - 1], prev = run && run[run.length - 1];
    if (prev && !/<style\b/i.test(html.slice(prev.index + prev[0].length, m.index))) run.push(m); else runs.push([m]);
  }
  const names = [], edits = [];
  for (const run of runs.filter(r => r.length >= 2)) {
    const css = run.map(m => '/* ' + m[1] + ' */\n' + readFileSync(join(out, m[1]), 'utf8').replace(/^\uFEFF/, '')).join('\n');
    if (/@import\b/.test(css)) throw new Error('bundleStyles: @import in a bundled stylesheet would change meaning');
    const name = 'assets/site.' + createHash('sha256').update(css).digest('hex').slice(0, 12) + '.css';
    writeFileSync(join(out, name), css);
    names.push(name);
    run.forEach((m, i) => edits.push([m.index, m[0].length, i ? '' : '<link rel="stylesheet" href="' + name + '">']));
  }
  if (!edits.length) return [];
  let next = '', at = 0;
  for (const [index, length, text] of edits.sort((a, b) => a[0] - b[0])) { next += html.slice(at, index) + text; at = index + length; }
  writeFileSync(page, next + html.slice(at));
  const sw = join(out, 'sw.js');
  if (existsSync(sw)) writeFileSync(sw, readFileSync(sw, 'utf8').replace('const SHELL = [\n', 'const SHELL = [\n' + names.map(n => "  '/" + n + "',\n").join('')));
  return names;
}

export function build(root = ROOT, out = OUT, revision = null, { analytics = true } = {}) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  const copied = [];
  for (const name of rootFiles(root)) {
    cpSync(join(root, name), join(out, name));
    copied.push(name);
  }
  const analyticsPages = analytics ? injectAnalytics(out, copied, analyticsId(root)) : [];
  for (const dir of COPY_DIRS) {
    if (!existsSync(join(root, dir))) continue;
    cpSync(join(root, dir), join(out, dir), {
      recursive: true,
      filter: src => !/(^|\/)(__pycache__|\.DS_Store)(\/|$)/.test(src) && !SOURCE_ONLY.includes(relative(root, src).split(sep).join('/')),
    });
    copied.push(dir + '/');
  }

  const dataDirs = [];
  for (const dir of DATA_DIRS) {
    if (!existsSync(join(root, dir))) continue;
    cpSync(join(root, dir), join(out, dir), {
      recursive: true,
      filter: src => statSync(src).isDirectory() || src.endsWith('.json'),
    });
    dataDirs.push(dir + '/');
  }

  const missing = [];
  const optionalMissing = [];
  const data = [];
  const generated = {};
  for (const ref of referencedDataFiles(root)) {
    const src = join(root, ref);
    const make = GENERATED_DATA.get(ref);
    if (make) {
      const made = make(root);
      if (!made) { missing.push(ref); continue; }
      mkdirSync(dirname(join(out, ref)), { recursive: true });
      writeFileSync(join(out, ref), made.json);
      generated[ref] = { count: made.count, dropped: made.dropped };
      data.push(ref);
      continue;
    }
    if (!existsSync(src)) { (OPTIONAL_DATA.has(ref) ? optionalMissing : missing).push(ref); continue; }
    mkdirSync(dirname(join(out, ref)), { recursive: true });
    cpSync(src, join(out, ref));
    data.push(ref);
  }

  const minified = minifyData(out);
  const styles = bundleStyles(out);
  if (!missing.length) {
    writeFileSync(join(out, MANIFEST_PATH), JSON.stringify(buildReleaseManifest(out, revision)) + '\n');
  }
  const bytes = walk(out).reduce((sum, file) => sum + statSync(file).size, 0);
  return { out: relative(root, out) || '.', files: copied, analyticsPages, data, generated, dataDirs, missing, optionalMissing, styles, minified, megabytes: +(bytes / 1048576).toFixed(1) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let revision = process.env.RENDER_GIT_COMMIT || null;
  if (!revision) {
    try {
      revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch {
      // Local builds from a source archive have no Git revision.
    }
  }
  const report = build(ROOT, OUT, revision);
  console.log(`Built ${report.out}: ${report.files.length} root items, ${report.data.length} data files, ` +
    `${report.dataDirs.length} data folders, ${report.megabytes} MB` + (report.styles.length ? `, ${report.styles.length} stylesheet bundles` : '') +
    (report.minified && report.minified.files ? `, ${report.minified.files} data files minified (-${(report.minified.saved / 1048576).toFixed(1)} MB)` : '') +
    (report.analyticsPages.length ? `, Google Analytics on ${report.analyticsPages.length} pages` : ''));
  for (const [ref, g] of Object.entries(report.generated)) {
    console.log(`Generated ${ref}: ${g.count} fighters` + (g.dropped.length ? `, ${g.dropped.length} rows dropped` : ''));
    for (const d of g.dropped) console.log(`  dropped ${d.slug || '(blank slug)'}: ${d.why}`);
  }
  if (report.optionalMissing.length) console.log('Optional, not in the repo: ' + report.optionalMissing.join(', '));
  if (report.missing.length) {
    console.error('BUILD FAILED. Referenced by the site but missing from the repo: ' + report.missing.join(', ') +
      '\nRestore the file, remove the reference, or add it to OPTIONAL_DATA in scripts/build-site.mjs with a reason.');
    process.exit(1);
  }
}
