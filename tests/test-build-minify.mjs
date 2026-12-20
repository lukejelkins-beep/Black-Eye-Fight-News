// Published data files of 64 KB or more are minified in dist (speed, 20 Dec 2026): same values, no whitespace.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { minifyData, MIN_MINIFY_BYTES } from '../scripts/build-site.mjs';

test('large data files are minified with identical values; small and broken files are left alone', () => {
  const out = mkdtempSync(join(tmpdir(), 'befn-minify-'));
  mkdirSync(join(out, 'data', 'sub'), { recursive: true });
  const big = { schema: 1, fighters: Array.from({ length: 3000 }, (_, i) => ({ name: 'Fighter ' + i, wins: i % 30, note: 'é "q" ✓' })) };
  const bigText = JSON.stringify(big, null, 2);
  assert.ok(bigText.length >= MIN_MINIFY_BYTES);
  writeFileSync(join(out, 'data', 'sub', 'big.json'), bigText);
  const small = JSON.stringify({ a: 1 }, null, 2);
  writeFileSync(join(out, 'data', 'small.json'), small);
  const broken = '{"a": [' + ' '.repeat(MIN_MINIFY_BYTES);
  writeFileSync(join(out, 'data', 'broken.json'), broken);

  const r = minifyData(out);
  assert.equal(r.files, 1);
  assert.ok(r.saved > 0);
  const after = readFileSync(join(out, 'data', 'sub', 'big.json'), 'utf8');
  assert.deepEqual(JSON.parse(after), big);
  assert.ok(after.length < bigText.length);
  assert.equal(readFileSync(join(out, 'data', 'small.json'), 'utf8'), small);
  assert.equal(readFileSync(join(out, 'data', 'broken.json'), 'utf8'), broken);
});
