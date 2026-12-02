/* assets/landing.js keeps one shared helper after the all-sports front page was retired (owner, 2 Dec 2026). */
const assert=require('assert');
const L=require('../assets/landing.js');
assert.deepStrictEqual(Object.keys(L),['mergeCutouts'],'only the cut-out merge is left');
// mergeCutouts: each register's rows are tagged with its sport's set, a slug held in both
// sports is dropped, and nothing at all gives null so callers keep their fallback.
const merged=L.mergeCutouts([['ufc',{cutouts:{'a-one':{ok:true},'both-ways':{ok:true}}}],
 ['boxing',{cutouts:{'b-two':{ok:true},'both-ways':{ok:true}}}]]);
assert.strictEqual(merged['a-one'].dir,'ufc');
assert.strictEqual(merged['b-two'].dir,'boxing');
assert.strictEqual(merged['both-ways'].ok,false);
assert.strictEqual(L.mergeCutouts([['ufc',null]]),null);
assert.strictEqual(L.mergeCutouts(null),null);
console.log('landing helpers: ok');
