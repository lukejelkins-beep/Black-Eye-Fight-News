import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, dueReleases, DAILY_SCHEDULE } from '../scripts/sumo-banzuke-watch-gate.mjs';

const dates = { releases: { '202701': { date: '2026-12-21' }, '202703': { date: '2027-03-01' } } };
const HOURLY = '47 * * * *';

test('daily and manual runs always go ahead', () => {
  const now = new Date('2026-12-05T05:00:00Z');
  assert.deepEqual(decide({ schedule: DAILY_SCHEDULE, dates, now, saved: () => false }), { run: true, daily: true, pending: [] });
  assert.equal(decide({ schedule: '', dates, now, saved: () => true }).run, true);
});

test('hourly runs only around a release date, Japan time, until it is saved', () => {
  const at = (iso, saved = () => false) => decide({ schedule: HOURLY, dates, now: new Date(iso), saved });
  assert.equal(at('2026-12-19T05:00:00Z').run, false);           // 19 Dec in Japan: too early
  assert.equal(at('2026-12-19T16:00:00Z').run, true);            // already 20 Dec in Japan
  assert.deepEqual(at('2026-12-20T21:00:00Z').pending, ['202701']); // release morning, 06:00 JST
  assert.equal(at('2026-12-23T05:00:00Z').run, true);            // two days late still checks
  assert.equal(at('2026-12-24T05:00:00Z').run, false);
  assert.equal(at('2026-12-21T05:00:00Z', id => id === '202701').run, false); // saved: stop
  assert.equal(at('2026-12-21T05:00:00Z').daily, false);
});

test('missing or malformed dates mean daily only', () => {
  assert.deepEqual(dueReleases(null), []);
  assert.deepEqual(dueReleases({ releases: { '202701': { date: 'soon' } } }, new Date('2026-12-21T05:00:00Z')), []);
});
