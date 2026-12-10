import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseCSV, canonicalItem, toEmbeds, COLUMNS } from '../scripts/instagram-embeds.mjs';
const require = createRequire(import.meta.url);
const IG = require('../assets/fighter-instagram.js');

const head = COLUMNS.join(',');
const csv = rows => [head, ...rows].join('\r\n') + '\r\n';

test('parses quoted captions with commas, quotes and newlines', () => {
  const rows = parseCSV('a,b\r\n"x, ""y""\nz",2\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, "y"\nz', '2']]);
});

test('keeps only canonical post and reel permalinks', () => {
  assert.equal(canonicalItem('https://www.instagram.com/p/DAbc123xyz/', 'post'), 'https://www.instagram.com/p/DAbc123xyz/');
  assert.equal(canonicalItem('https://instagram.com/someone/reel/DAbc123xyz?igsh=1', 'reel'), 'https://www.instagram.com/reel/DAbc123xyz/');
  assert.equal(canonicalItem('https://www.instagram.com/reels/DAbc123xyz/', 'reel'), 'https://www.instagram.com/reel/DAbc123xyz/');
  assert.equal(canonicalItem('https://www.instagram.com/p/DAbc123xyz/', 'reel'), '', 'a /p/ link is not a reel');
  for (const bad of ['https://www.instagram.com/stories/someone/3456789012/', 'https://www.instagram.com/stories/highlights/1789/',
    'https://www.instagram.com/s/aGlnaGxpZ2h0/', 'https://www.instagram.com/someone/', 'http://www.instagram.com/p/DAbc123xyz/',
    'https://evil.example/p/DAbc123xyz/', 'https://www.instagram.com.evil.example/p/DAbc123xyz/', 'javascript:alert(1)', ''])
    assert.equal(canonicalItem(bad, 'post'), '', bad);
});

test('builds per-fighter entries and shows only what exists', () => {
  const out = toEmbeds(csv([
    'ilia-topuria,Ilia Topuria,iliatopuria,https://www.instagram.com/p/POST111aa/,2026-12-08,image,"Champ, again",https://www.instagram.com/reel/REEL111aa/,2026-12-07,clips,Training',
    'post-only,Post Only,postonly,https://www.instagram.com/p/POST222bb/,2026-12-01,carousel,,,,,',
    'reel-only,Reel Only,reelonly,,,,,https://www.instagram.com/reel/REEL333cc/,2026-11-30,clips,Hi',
    'story-only,Story Only,storyonly,https://www.instagram.com/stories/storyonly/123456789/,2026-12-01,story,,,,,',
    'Bad Slug,Bad,bad,https://www.instagram.com/p/POST444dd/,2026-12-01,image,,,,,',
  ]));
  assert.deepEqual(Object.keys(out.fighters), ['iliatopuria', 'postonly', 'reelonly']);
  assert.equal(out.fighters.iliatopuria.post.caption, 'Champ, again');
  assert.equal(out.fighters.postonly.reel, undefined);
  assert.equal(out.fighters.reelonly.post, undefined);
  assert.equal(out.newestItem, '2026-12-08');
  assert.ok(out.dropped.some(d => d.slug === 'story-only'));
  assert.ok(out.dropped.some(d => d.why === 'not a BEFN slug'));
});

test('a CSV without the agreed columns fails the build', () => {
  assert.throws(() => toEmbeds('befn_slug,post_url\nx,y\n'), /lacks columns/);
});

test('profile panel: both, one, or nothing; captions escaped', () => {
  const { fighters } = toEmbeds(csv([
    'a-b,A B,ab,https://www.instagram.com/p/POST111aa/,2026-12-08,image,"<img src=x onerror=alert(1)>",https://www.instagram.com/reel/REEL111aa/,2026-12-07,clips,',
    'c-d,C D,cd,https://www.instagram.com/p/POST222bb/,2026-12-01,image,,,,,',
  ]));
  const both = IG.panelHTML(IG.entryFor('a-b', fighters));
  assert.equal((both.match(/class="instagram-media"/g) || []).length, 2);
  assert.match(both, /data-instgrm-permalink="https:\/\/www\.instagram\.com\/reel\/REEL111aa\/"/);
  assert.ok(!both.includes('<img src=x'));
  assert.match(both, /Latest post <span>· 8 Dec 2026/);
  const one = IG.panelHTML(IG.entryFor('c-d', fighters));
  assert.equal((one.match(/class="instagram-media"/g) || []).length, 1);
  assert.match(one, /is-one/);
  assert.equal(IG.panelHTML(IG.entryFor('nobody', fighters)), '');
  assert.ok(IG.entryFor('ab', fighters), 'Muse slug without hyphens matches');
  assert.equal(IG.entryFor('a-b', { ab: { post: { url: 'https://www.instagram.com/stories/x/1/' } } }), null);
});

test('Fight Talk posts: one per item, fighter role, official permalinks only', () => {
  const { fighters } = toEmbeds(csv([
    'a-b,A B,ab,https://www.instagram.com/p/POST111aa/,2026-12-08 10:00:00,image,,https://www.instagram.com/reel/REEL111aa/,2026-12-07 09:00:00,video,Hi',
    'c-d,C D,cd,,,,,https://www.instagram.com/reel/REEL222bb/,2026-12-01,video,',
  ]));
  const posts = IG.talkPosts(fighters);
  assert.equal(posts.length, 3);
  const p = posts.find(x => x.url.includes('POST111aa'));
  assert.equal(p.postedAt, '2026-12-08T10:00:00Z');
  assert.equal(p.role, 'fighter');
  assert.equal(p.handle, '@ab');
  assert.equal(p.nativeEmbed, true);
  assert.ok(posts.every(x => x.platform === 'Instagram' && x.type === 'post' && x.sport === 'mma' && typeof x.summary === 'string'));
});

test('refresh gate: refuses stories, a collapsed list and an older snapshot', async () => {
  const { checkRefresh } = await import('../scripts/check-instagram-refresh.mjs');
  const rows = n => Array.from({ length: n }, (_, i) => `f${i}-x,F ${i},f${i},https://www.instagram.com/p/POST${1000 + i}a/,2026-12-0${i % 9 + 1} 10:00:00,image,,,,,`);
  const main = csv(rows(30));
  assert.equal(checkRefresh(main, main).ok, true);
  assert.equal(checkRefresh(csv(rows(20)), main).ok, false, 'fell by a third');
  assert.equal(checkRefresh(csv([...rows(30), 'z-z,Z,z,https://www.instagram.com/stories/z/123456789/,2026-12-09,story,,,,,']), main).ok, false, 'story link');
  assert.equal(checkRefresh(csv(rows(30).map(r => r.replace(/2026-12-0\d/, '2026-11-01'))), main).ok, false, 'older snapshot');
  assert.equal(checkRefresh('befn_slug\nx\n', main).ok, false, 'wrong columns');
});
