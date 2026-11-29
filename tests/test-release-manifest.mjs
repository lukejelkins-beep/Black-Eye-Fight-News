import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { build } from '../scripts/build-site.mjs';
import {
  MANIFEST_PATH,
  readPublishedManifest,
  validateReleaseManifest,
  verificationFiles,
  verifyPublishedFiles
} from '../scripts/release-manifest.mjs';

const revision = 'a'.repeat(40);
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'befn-release-'));
  const out = join(root, 'dist');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'assets'));
  mkdirSync(join(root, 'data'));
  writeFileSync(join(root, 'index.html'),
    '<link rel="stylesheet" href="assets/a.css"><link rel="stylesheet" href="assets/b.css"><script>fetch("data/news.json")</script>');
  writeFileSync(join(root, 'sw.js'), "const SHELL = [\n  '/',\n];\n");
  writeFileSync(join(root, 'assets/a.css'), 'html{color:black}');
  writeFileSync(join(root, 'assets/b.css'), 'body{color:blue}');
  writeFileSync(join(root, 'assets/photo.jpg'), 'approved photo fixture');
  writeFileSync(join(root, 'data/news.json'), '[]');
  writeFileSync(join(root, 'data/private-research.json'), '{}');
  return { root, out };
}

function manifest(out) {
  return JSON.parse(readFileSync(join(out, MANIFEST_PATH), 'utf8'));
}

test('release hashes built HTML, CSS and the PWA shell, and excludes unpublished data', async t => {
  const { root, out } = fixture(t);
  const report = build(root, out, revision);
  const release = validateReleaseManifest(manifest(out));
  assert.equal(release.revision, revision);
  assert.ok(release.files[report.styles[0]]);
  assert.ok(release.files['data/news.json']);
  assert.equal(release.files['data/private-research.json'], undefined);
  assert.equal(release.files[MANIFEST_PATH], undefined);
  const serve = async url => new Response(readFileSync(join(out, decodeURIComponent(url.pathname.slice(1)))));
  await verifyPublishedFiles('https://example.org', release, undefined, serve);
  const serveRaw = async url => new Response(readFileSync(join(root, url.pathname.slice(1))));
  await assert.rejects(verifyPublishedFiles('https://example.org', release, undefined, serveRaw), /index.html \(hash differs\), sw.js \(hash differs\)/);
});

test('the digest ignores research-only changes and detects a feed-only or photo-only change', t => {
  const { root, out } = fixture(t);
  build(root, out, revision);
  const before = manifest(out);
  writeFileSync(join(root, 'data/private-research.json'), '{"updated":true}');
  build(root, out, 'b'.repeat(40));
  assert.equal(manifest(out).digest, before.digest);

  writeFileSync(join(root, 'data/news.json'), '[{"headline":"New"}]');
  build(root, out, 'b'.repeat(40));
  const news = manifest(out);
  assert.notEqual(news.digest, before.digest);
  assert.deepEqual(verificationFiles(news, before), ['index.html', 'sw.js', 'data/news.json']);

  writeFileSync(join(root, 'assets/photo.jpg'), 'updated approved photo fixture');
  build(root, out, 'c'.repeat(40));
  const photo = manifest(out);
  assert.notEqual(photo.digest, news.digest);
  assert.deepEqual(verificationFiles(photo, news), ['index.html', 'sw.js', 'assets/photo.jpg']);
  assert.throws(() => validateReleaseManifest({ ...photo, digest: before.digest }), /files or digest/);
});

test('legacy production is detectable, but transport failure does not authorize a deploy', async () => {
  const origin = 'https://example.org';
  const legacy = async url => url.pathname === '/index.html' ? new Response('live') : new Response('', { status: 404 });
  assert.equal(await readPublishedManifest(origin, legacy), null);
  const unavailable = async () => new Response('', { status: 503 });
  await assert.rejects(readPublishedManifest(origin, unavailable), /HTTP 503/);
  const missing = async () => new Response('', { status: 404 });
  await assert.rejects(readPublishedManifest(origin, missing), /404 for index.html/);
});
