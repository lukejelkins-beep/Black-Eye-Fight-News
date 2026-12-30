#!/usr/bin/env node
/* When may a changed site be published? (owner, 28 Dec 2026: fit Render's free plan, 500 build minutes and 5 GB a month.)
 *
 * Render builds the whole site for every deploy, about 3.3 minutes each, so routine data refreshes share a few builds:
 *   - code or page changes, or a forced run: straight away
 *   - Sumo results or the next day's matchups during a basho: at most every SUMO_GAP, and once more when the evening
 *     watch says the day is complete. Readers do not wait for these builds: sumo.html reads the live files from GitHub
 *     (SUMO_FETCH), and the build only refreshes the site's backup copy
 *   - results from a fight card in the last few days: at most every FIGHT_GAP
 *   - everything else (news, social, statistics): at most every ROUTINE_GAP
 * Whatever is waiting goes out with the next build. befn-render-deploy-recovery.yml asks this script before it validates
 * and deploys. An unknown state publishes: a build too many is better than a site that stops updating.
 *
 *   node scripts/publish-policy.mjs --manifest dist/release-manifest.json --previous previous-release.json \
 *     --last-build 2027-01-12T09:00:00Z [--force] [--sumo-final]
 * Prints publish=, code= and reason= lines for $GITHUB_OUTPUT.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { TRACKED_DIVISIONS, announcedTorikumiMatches, dayMatchups } from '../assets/sumo-data.mjs';
import { resolveBasho, publishedBanzuke } from './sumo-basho-calendar.mjs';

export const ROUTINE_GAP = 12 * 60;
export const FIGHT_GAP = 4 * 60;
export const SUMO_GAP = 4 * 60;
export const SUMO_FINAL_GAP = 15;
const FIGHT_DAYS = 3;
export const SUMO_FILE = 'data/sumo/preview-details.json';
export const RESULTS_FILE = 'data/results.json';
// Pages and scripts, as opposed to data feeds and photos.
const CODE = /^(?:[^/]+\.(?:html|js|webmanifest|txt)|assets\/.*\.(?:m?js|css)|push\/.*)$/;

export function changedFiles(previous, next) {
  const names = new Set([...Object.keys(previous.files), ...Object.keys(next.files)]);
  return [...names].filter(name => previous.files[name] !== next.files[name]);
}

/* Every known bout in the Sumo snapshot: day, pair, winner and technique. Timestamps, which every refresh rewrites, and the
 * midnight move of tomorrow's card to today's leave it unchanged. */
export function sumoFingerprint(details) {
  const bouts = new Map();
  for (const division of TRACKED_DIVISIONS) {
    const bashoId = String(details.bashoId), banzuke = details.banzuke?.[division]?.data;
    for (let day = 1; day <= 15; day++) {
      const rows = [
        ...announcedTorikumiMatches(details.torikumi?.[division]?.data, { bashoId, division, day }),
        ...announcedTorikumiMatches(details.todayTorikumi?.[division]?.data, { bashoId, division, day }),
        ...dayMatchups(banzuke, day),
      ];
      for (const m of rows) {
        const id = `${day}:${m.key}`, winner = m.winnerId || bouts.get(id)?.winner || 0;
        bouts.set(id, { winner, kimarite: m.kimarite || bouts.get(id)?.kimarite || '' });
      }
    }
  }
  return JSON.stringify([details.bashoId, [...bouts].map(([id, b]) => `${id}:${b.winner}:${b.kimarite}`).sort()]);
}

/* Results of cards fought in the last FIGHT_DAYS days; older cards filled in from the archive can wait. */
export function fightFingerprint(payload, now) {
  const from = new Date(now.getTime() - FIGHT_DAYS * 86400000).toISOString().slice(0, 10);
  return JSON.stringify((payload?.results || []).filter(r => r.date >= from)
    .map(r => [r.id, r.winner ?? null, r.method ?? null, r.status ?? null, r.provisional ?? null]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}

export function decide({ now, lastBuild, code, sumoChanged, fightsChanged, live, force = false, sumoFinal = false }) {
  if (force) return { publish: true, reason: 'forced run' };
  if (code) return { publish: true, reason: 'page or code change' };
  const last = lastBuild ? Date.parse(lastBuild) : NaN;
  if (!Number.isFinite(last)) return { publish: true, reason: 'time of the last build is unknown' };
  const age = Math.floor((now.getTime() - last) / 60000);
  const rules = [['routine updates', ROUTINE_GAP]];
  if (fightsChanged) rules.push(['new fight results', FIGHT_GAP]);
  if (live && sumoChanged) rules.push(['new Sumo results', SUMO_GAP]);
  if (live && sumoChanged && sumoFinal) rules.push(['the Sumo day is complete', SUMO_FINAL_GAP]);
  const [what, gap] = rules.reduce((a, b) => (b[1] < a[1] ? b : a));
  return age >= gap
    ? { publish: true, reason: `${what}, last build ${age} min ago` }
    : { publish: false, reason: `${what} wait for ${gap} min between builds, last build ${age} min ago` };
}

function atRevision(revision, file) {
  return JSON.parse(execFileSync('git', ['show', `${revision}:${file}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }));
}
/* True when the live copy differs or cannot be read. */
function differs(revision, file, fingerprint) {
  try { return fingerprint(atRevision(revision, file)) !== fingerprint(JSON.parse(readFileSync(file, 'utf8'))); } catch { return true; }
}

function main(argv) {
  const value = name => { const i = argv.indexOf(name); return i > -1 ? argv[i + 1] : ''; };
  const now = value('--now') ? new Date(value('--now')) : new Date();
  const next = JSON.parse(readFileSync(value('--manifest'), 'utf8'));
  const previousFile = value('--previous');
  let result, code = true;
  if (!previousFile || !existsSync(previousFile)) result = { publish: true, reason: 'the live release has no manifest to compare' };
  else {
    const previous = JSON.parse(readFileSync(previousFile, 'utf8'));
    const changed = changedFiles(previous, next);
    code = changed.some(name => CODE.test(name));
    result = decide({
      now, lastBuild: value('--last-build'), code,
      sumoChanged: changed.includes(SUMO_FILE) && differs(previous.revision, SUMO_FILE, sumoFingerprint),
      fightsChanged: changed.includes(RESULTS_FILE) && differs(previous.revision, RESULTS_FILE, d => fightFingerprint(d, now)),
      live: resolveBasho(now, { published: publishedBanzuke() }).phase === 'live',
      force: argv.includes('--force'), sumoFinal: argv.includes('--sumo-final'),
    });
  }
  console.log(`publish=${result.publish}\ncode=${code}\nreason=${result.reason}`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main(process.argv.slice(2));
