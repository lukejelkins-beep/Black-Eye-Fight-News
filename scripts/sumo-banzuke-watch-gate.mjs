/**
 * Gate for .github/workflows/sumo-banzuke-release-watch.yml. The daily run (and a manual run) always
 * goes ahead. The hourly run goes ahead only when a banzuke in data/sumo/banzuke-release-dates.json
 * is due (the day before to two days after its date, Japan time) and is not saved yet, so the new
 * banzuke reaches the site within the hour instead of the next morning. No network.
 *   SCHEDULE='47 * * * *' node scripts/sumo-banzuke-watch-gate.mjs [--now ISO]
 * Prints GitHub step outputs: run=true|false and daily=true|false.
 */
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { tokyoDate, RELEASE_DIR } from './sumo-basho-calendar.mjs';

export const DAILY_SCHEDULE = '17 22 * * *';
const DAY = 86400000;

/* Basho ids whose release date is within [date - 1 day, date + 2 days] of today in Japan. */
export function dueReleases(dates, now = new Date()) {
  const today = Date.parse(tokyoDate(now) + 'T00:00:00Z');
  return Object.entries(dates?.releases || {})
    .filter(([, r]) => /^\d{4}-\d{2}-\d{2}$/.test(r?.date || ''))
    .filter(([, r]) => { const d = Date.parse(r.date + 'T00:00:00Z'); return today >= d - DAY && today <= d + 2 * DAY; })
    .map(([id]) => id).sort();
}

export function decide({ schedule = '', dates, now = new Date(), saved = id => existsSync(`${RELEASE_DIR}/${id}.json`) }) {
  const daily = !schedule || schedule === DAILY_SCHEDULE; // a manual run has no schedule
  const pending = dueReleases(dates, now).filter(id => !saved(id));
  return { run: daily || pending.length > 0, daily, pending };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const i = process.argv.indexOf('--now');
  const now = i > 0 ? new Date(process.argv[i + 1]) : new Date();
  let dates = null;
  try { dates = JSON.parse(readFileSync('data/sumo/banzuke-release-dates.json', 'utf8')); } catch { /* no dates: daily only */ }
  const r = decide({ schedule: process.env.SCHEDULE || '', dates, now });
  console.error(`schedule=${process.env.SCHEDULE || 'manual'} due-and-unsaved=${r.pending.join(',') || 'none'} run=${r.run}`);
  console.log('run=' + r.run);
  console.log('daily=' + r.daily);
}
