// Action photos on UFC profiles (owner, 7 Dec 2026): every register row points at two files that exist, names a UFC
// fighter BEFN holds stats for, and carries a credit, a source and the owner's dated attestation.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ufc-action-photo-register.json'), 'utf8'));
assert.strictEqual(reg.schema, 1);
const slugs = Object.keys(reg.photos);
assert.ok(slugs.length > 0, 'the register holds photos');
const known = new Set(['fighters', 'departed'].flatMap(d => fs.readdirSync(path.join(ROOT, 'data/ufc-stats', d)).map(f => f.replace(/\.json$/, ''))));
for (const slug of slugs) {
  const p = reg.photos[slug];
  assert.match(slug, /^[a-z0-9-]+$/, slug);
  assert.ok(known.has(slug), slug + ' is not a UFC fighter BEFN holds stats for');
  assert.strictEqual(p.file, 'assets/img/action/' + slug + '.webp');
  assert.strictEqual(p.fileSm, 'assets/img/action/' + slug + '-sm.webp');
  for (const f of [p.file, p.fileSm]) assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' is missing');
  assert.ok(p.credit && p.imageUrl && p.sha256, slug + ' lacks credit, source or checksum');
  assert.match(p.attestation, /^owner, \d{4}-\d{2}-\d{2}: /, slug);
}
// No stray files: every action image belongs to a register row.
for (const f of fs.readdirSync(path.join(ROOT, 'assets/img/action'))) {
  assert.ok(reg.photos[f.replace(/(-sm)?\.webp$/, '')], f + ' has no register row');
}
// Boxers' action photos (owner, 8 Dec 2026): the register's "boxing" map, files in assets/img/action-boxing/.
const box = reg.boxing || {};
for (const [slug, p] of Object.entries(box)) {
  assert.match(slug, /^[a-z0-9-]+$/, slug);
  assert.strictEqual(p.file, 'assets/img/action-boxing/' + slug + '.webp');
  assert.strictEqual(p.fileSm, 'assets/img/action-boxing/' + slug + '-sm.webp');
  for (const f of [p.file, p.fileSm]) assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' is missing');
  assert.ok(p.credit && p.imageUrl && p.sha256, slug + ' lacks credit, source or checksum');
  assert.match(p.attestation, /^owner, \d{4}-\d{2}-\d{2}: /, slug);
}
for (const f of fs.readdirSync(path.join(ROOT, 'assets/img/action-boxing'))) {
  assert.ok(box[f.replace(/(-sm)?\.webp$/, '')], f + ' has no boxing register row');
}
// Full-body cut-outs: every kept row has its file and a dated attestation (the Analysis carousel needs both).
const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fullbody-cutout-register.json'), 'utf8')).cutouts;
for (const [slug, r] of Object.entries(fb)) {
  if (!r.ok) continue;
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/img/fullbody-cutouts', slug + '.webp')), slug + ' full-body file is missing');
  assert.match(r.attestation, /^owner, \d{4}-\d{2}-\d{2}: /, slug);
}
console.log('action photos ok:', slugs.length, 'UFC,', Object.keys(box).length, 'boxing,', Object.keys(fb).length, 'full-body');
