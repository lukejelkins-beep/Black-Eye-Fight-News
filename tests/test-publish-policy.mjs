/* Fewer Render builds (owner, 28 Dec 2026): scripts/publish-policy.mjs and scripts/sumo-day-complete.mjs. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { changedFiles, decide, fightFingerprint, sumoFingerprint, ROUTINE_GAP, FIGHT_GAP, SUMO_GAP } from '../scripts/publish-policy.mjs';
import { dayStatus } from '../scripts/sumo-day-complete.mjs';

const at = iso => new Date(iso);
const ago = (now, minutes) => new Date(now.getTime() - minutes * 60000).toISOString();
const now = at('2027-01-12T09:00:00Z');
const base = { now, code: false, sumoChanged: false, fightsChanged: false, live: true };

test('code, forced runs and an unknown last build publish at once', () => {
  const lastBuild = ago(now, 1);
  assert.equal(decide({ ...base, lastBuild, code: true }).publish, true);
  assert.equal(decide({ ...base, lastBuild, force: true }).publish, true);
  for (const unknown of ['', undefined, 'null', 'not a date']) assert.equal(decide({ ...base, lastBuild: unknown }).publish, true);
});

test('each kind of update keeps its own gap', () => {
  const cases = [[{}, ROUTINE_GAP], [{ fightsChanged: true }, FIGHT_GAP], [{ sumoChanged: true }, SUMO_GAP],
    [{ sumoChanged: true, fightsChanged: true }, SUMO_GAP], [{ sumoChanged: true, live: false }, ROUTINE_GAP],
    [{ sumoFinal: true }, ROUTINE_GAP]];
  for (const [extra, gap] of cases) {
    assert.equal(decide({ ...base, ...extra, lastBuild: ago(now, gap - 1) }).publish, false, JSON.stringify(extra));
    assert.equal(decide({ ...base, ...extra, lastBuild: ago(now, gap) }).publish, true, JSON.stringify(extra));
  }
  assert.equal(decide({ ...base, sumoChanged: true, sumoFinal: true, lastBuild: ago(now, 20) }).publish, true, 'the finished day does not wait');
});

test('a busy January stays inside 500 build minutes', () => {
  const MINUTES = 3.3; // average of 36 builds, 20-26 Dec 2026
  const fightDays = new Set([1, 2, 3, 9, 10, 16, 17, 23, 24, 30, 31]);
  let last = Date.parse('2026-12-31T12:00:00Z'), builds = 0;
  for (let t = Date.parse('2027-01-01T00:00:00Z'); t < Date.parse('2027-02-01T00:00:00Z'); t += 5 * 60000) {
    const d = new Date(t), day = d.getUTCDate(), minute = d.getUTCHours() * 60 + d.getUTCMinutes();
    const live = day >= 10 && day <= 24;
    const r = decide({
      now: d, lastBuild: new Date(last).toISOString(), code: false, live,
      sumoChanged: live && minute >= 240 && minute <= 620, sumoFinal: minute === 620,
      fightsChanged: fightDays.has(day) && minute < 480,
    });
    if (r.publish) { builds++; last = t; }
  }
  console.log(builds + ' builds, about ' + Math.round(builds * MINUTES) + ' minutes');
  assert(builds * MINUTES <= 450, 'leaves room for merges');
});

const details = JSON.parse(gunzipSync(readFileSync('tests/fixtures/sumo-preview-details-202611.json.gz')));
const clone = x => JSON.parse(JSON.stringify(x));
/* Day 15 of the saved November basho: `open` leaves the first n bouts without a result. */
function finalDay(open = 0, division = 'Makuuchi') {
  const d = clone(details), rows = [], left = [];
  const entries = [...d.banzuke[division].data.east, ...d.banzuke[division].data.west];
  const seen = new Set();
  for (const row of entries) {
    const rec = row.record?.[14], a = Number(row.rikishiID), b = Number(rec?.opponentID);
    const key = [a, b].sort((x, y) => x - y).join(':');
    if (!a || !b || seen.has(key) || !['win', 'loss'].includes(rec.result)) continue;
    seen.add(key);
    const isOpen = left.length < open;
    if (isOpen) left.push(key);
    rows.push({ bashoId: d.bashoId, division, day: 15, eastId: a, westId: b, winnerId: isOpen ? 0 : rec.result === 'win' ? a : b, kimarite: isOpen ? '' : rec.kimarite, matchNo: rows.length + 1 });
  }
  for (const row of entries) {
    const rec = row.record?.[14];
    if (rec && left.includes([Number(row.rikishiID), Number(rec.opponentID)].sort((x, y) => x - y).join(':'))) rec.result = '';
  }
  d.todayDay = 15; d.announcedDay = 15; d.torikumi = {};
  d.todayTorikumi = { [division]: { status: 'available', data: { date: d.bashoId, torikumi: rows } } };
  return d;
}

test('the final day is complete only when its last bout has a result', () => {
  assert(finalDay().todayTorikumi.Makuuchi.data.torikumi.length > 10);
  assert.deepEqual(dayStatus(finalDay(1)), { day: 15, waiting: 1, nextCard: true, complete: false });
  assert.equal(dayStatus(finalDay(0)).complete, true);
  assert.equal(dayStatus({ ...finalDay(0), todayTorikumi: {} }).complete, false, 'no card yet is not a finished day');
  assert.equal(dayStatus({ ...finalDay(0), todayDay: null, dailyJstDay: null }).complete, true, 'outside a basho there is nothing to wait for');
});

test('only bouts change the Sumo fingerprint', () => {
  const before = finalDay(1);
  const touched = clone(before);
  touched.dailyCollectedAt = '2027-01-01T00:00:00Z';
  assert.equal(sumoFingerprint(touched), sumoFingerprint(before), 'timestamps');
  const moved = clone(before);
  moved.torikumi = moved.todayTorikumi; moved.todayTorikumi = {};
  assert.equal(sumoFingerprint(moved), sumoFingerprint(before), 'the same card under tomorrow or today');
  assert.notEqual(sumoFingerprint(finalDay(0)), sumoFingerprint(before), 'a new result');
});

test('only recent fight results count as new', () => {
  const row = (id, date, method = 'KO') => ({ id, date, winner: 0, method, status: 'completed' });
  const live = { results: [row('a', '2027-01-10')] };
  assert.equal(fightFingerprint({ results: [...live.results, row('old', '2015-05-02')] }, now), fightFingerprint(live, now));
  assert.notEqual(fightFingerprint({ results: [...live.results, row('b', '2027-01-11')] }, now), fightFingerprint(live, now));
  assert.notEqual(fightFingerprint({ results: [row('a', '2027-01-10', 'TKO')] }, now), fightFingerprint(live, now));
});

test('changedFiles lists edits, additions and removals', () => {
  assert.deepEqual(changedFiles({ files: { a: '1', b: '1', c: '1' } }, { files: { a: '1', b: '2', d: '1' } }).sort(), ['b', 'c', 'd']);
});

test('the release and evening watch workflows use the policy', () => {
  const release = readFileSync('.github/workflows/befn-render-deploy-recovery.yml', 'utf8');
  assert.match(release, /node scripts\/publish-policy\.mjs/);
  assert.match(release, /if: steps\.policy\.outputs\.publish == 'true'/);
  const watch = readFileSync('.github/workflows/sumo-preview-evening-watch.yml', 'utf8');
  assert.match(watch, /node scripts\/sumo-day-complete\.mjs/);
  assert.match(watch, /befn-render-deploy-recovery\.yml\/dispatches/);
  assert.match(watch, /actions: write/);
});
