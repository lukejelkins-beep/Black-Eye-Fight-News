// Arena cut-outs (owner, 9 Dec 2026): every row is cleared, sourced and credited, and its files match the register.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const sha = f => createHash('sha256').update(readFileSync(f)).digest('hex');
const reg = JSON.parse(readFileSync('data/sumo/arena-cutouts.json', 'utf8'));
const roster = JSON.parse(readFileSync('data/sumo/rikishi-index.json', 'utf8')).rikishi;
const credits = readFileSync('sumo-photo-credits.html', 'utf8');

test('each arena cut-out is cleared, sourced, credited and matches its files', () => {
  assert.equal(reg.schemaVersion, 1);
  const rows = Object.entries(reg.bySourceId);
  assert.ok(rows.length > 0);
  for (const [id, a] of rows) {
    const w = roster.find(x => String(x.sourceId) === id);
    assert.ok(w, id + ' is on the roster');
    assert.equal(a.name, w.shikonaEn);
    assert.equal(a.approved, true);
    assert.match(a.path, /^assets\/sumo-photos\/arena-cutout\/[a-z0-9-]+\.webp$/);
    assert.ok(existsSync(a.path) && existsSync(a.original), a.name + ' files exist');
    assert.equal(sha(a.path), a.sha256, a.name + ' cut-out hash');
    assert.equal(sha(a.original), a.originalSha256, a.name + ' original hash');
    assert.match(a.sourceUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\/File/);
    assert.match(a.commonsSha1, /^[0-9a-f]{40}$/);
    assert.ok(a.credit && a.license && a.licenseUrl);
    assert.ok(credits.includes(a.sourceUrl), a.name + ' is on sumo-photo-credits.html');
  }
});

test('Sumo News prefers the arena cut-out to the JSA one', () => {
  const api = createRequire(import.meta.url)('../assets/sumo-news-photos.js');
  const [id, a] = Object.entries(reg.bySourceId)[0];
  const w = roster.find(x => String(x.sourceId) === id);
  const photos = { [id]: { approved: true, sha256: 'x' } };
  const cutouts = { [id]: { path: 'assets/sumo-photos/cutout/jsa-' + id + '.webp', sourceSha256: 'x' } };
  const base = { roster: { rikishi: [w] }, photos, cutouts, heads: {} };
  assert.equal(api.buildIndex(base)[0].cutout, cutouts[id].path);
  assert.equal(api.buildIndex({ ...base, arena: reg.bySourceId })[0].cutout, a.path);
  const uncleared = { [id]: { ...a, approved: false } };
  assert.equal(api.buildIndex({ ...base, arena: uncleared })[0].cutout, cutouts[id].path);
});
