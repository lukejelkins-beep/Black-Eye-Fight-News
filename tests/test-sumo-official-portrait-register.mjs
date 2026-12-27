import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const roster=JSON.parse(readFileSync(new URL('../data/sumo/rikishi-index.json',import.meta.url)));
const photos=JSON.parse(readFileSync(new URL('../data/sumo/approved-photos.json',import.meta.url))).bySourceId;
const register=JSON.parse(readFileSync(new URL('../data/sumo/official-portrait-research.json',import.meta.url)));
// The register is a research record of the November 2026 roster (its rosterSnapshot); it is frozen, while
// the live roster rolls with each banzuke. Wrestlers who have left keep their career-history entry, so every
// record is still checked against a known identity there.
const career=JSON.parse(readFileSync(new URL('../data/sumo/career-history.json',import.meta.url))).bySourceId;
test('official portrait research register is a complete unique mapping of frozen 190-roster',()=>{
 assert.equal(register.rosterSnapshot,'2026-11-14T10:52:12.665Z');
 assert.equal(register.records.length,190);
 assert.equal(new Set(register.records.map(r=>r.sourceId)).size,190);
 for(const r of register.records){
   const w=roster.rikishi.find(w=>w.sourceId===r.sourceId)||{officialNskId:Number(career[r.sourceId]?.officialNskId)};
   assert.ok(w.officialNskId,'unknown identity '+r.sourceId);
   assert.equal(r.officialNskId,w.officialNskId);
   assert.equal(r.officialProfileUrl,`https://www.sumo.or.jp/EnSumoDataRikishi/profile/${w.officialNskId}/`);
 }
});
test('unlicensed official images are never presented as reusable',()=>{
 for(const r of register.records){
  assert.equal(r.officialPortraitReuse,'permission-not-established');
  assert.equal(r.officialPortraitImageUrl,null);
  assert.equal(r.officialPortraitStatus,'not-individually-verified');
  assert.ok(!r.approvedLocalPhoto || r.approvedLocalPhoto.path.startsWith('assets/sumo-photos/'));
 }
 assert.equal(register.summary.officialPortraitReuseApproved,0);
});
