#!/usr/bin/env node
/* Checks data/removed-bout-reasons.json, the editorial reasons for bouts shown under "Off this card"
   on upcoming cards (owner, 1 Dec 2026: a reason is shown only from a linked news report, with its
   date and source).

     node scripts/validate-removed-bout-reasons.mjs [path]

   Errors (exit 1) are records the page would refuse or that break the rule: no https source URL,
   no real report date, no source name, an over-long or quoted reason, a duplicate pairing.
   Warnings (exit 0) are records that are valid but will not show today, because their event is not
   on data/upcoming-cards.json. The page applies the same checks (assets/upcoming-cards.js,
   validReason), so a record that fails here never reaches a reader. */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = /^\d{4}-\d\d-\d\d$/;
const realDay = s => typeof s === 'string' && DAY.test(s) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const pairKey = fighters => fighters.map(norm).sort().join(':');

/* Returns {errors, warnings}: arrays of strings. `today` (YYYY-MM-DD) is injectable for tests. */
export function validateRemovedBoutReasons(doc, { today = new Date().toISOString().slice(0, 10), eventIds = null } = {}) {
  const errors = [], warnings = [];
  if (!doc || typeof doc !== 'object') return { errors: ['file is not a JSON object'], warnings };
  if (doc.schema !== 1) errors.push('schema must be 1');
  if (!doc.events || typeof doc.events !== 'object' || Array.isArray(doc.events)) {
    errors.push('events must be an object keyed by upcoming-cards event id');
    return { errors, warnings };
  }
  for (const [id, event] of Object.entries(doc.events)) {
    const at = `events["${id}"]`;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) errors.push(`${at}: event id must be lower-case letters, digits and hyphens`);
    if (eventIds && !eventIds.has(id)) warnings.push(`${at}: not on data/upcoming-cards.json today, so nothing shows`);
    const list = event && event.removedBouts;
    if (!Array.isArray(list) || !list.length) { errors.push(`${at}.removedBouts must be a non-empty list`); continue; }
    const seen = new Set();
    list.forEach((r, i) => {
      const w = `${at}.removedBouts[${i}]`;
      if (!r || typeof r !== 'object') { errors.push(`${w}: not an object`); return; }
      const f = r.fighters;
      if (!Array.isArray(f) || f.length !== 2 || !f.every(x => typeof x === 'string' && x.trim()) || norm(f[0]) === norm(f[1]))
        errors.push(`${w}: fighters must be two different names as spelled on the card`);
      else if (f.some(x => /^(tba|tbd)\b/i.test(x.trim()))) errors.push(`${w}: fighters cannot be TBA/TBD`);
      else {
        const k = pairKey(f);
        if (seen.has(k)) errors.push(`${w}: duplicate pairing ${f.join(' vs ')}`);
        seen.add(k);
      }
      if (typeof r.reason !== 'string' || r.reason.trim().length < 8) errors.push(`${w}: reason is missing`);
      else {
        if (r.reason.length > 160) errors.push(`${w}: reason is longer than 160 characters; paraphrase it`);
        if (/["“”«»]/.test(r.reason)) errors.push(`${w}: reason must be a short paraphrase, not a quotation`);
        if (/[<>\n]/.test(r.reason)) errors.push(`${w}: reason must be plain text on one line`);
      }
      if (typeof r.sourceName !== 'string' || !r.sourceName.trim() || r.sourceName.length > 40) errors.push(`${w}: sourceName is missing (the outlet, e.g. "ESPN")`);
      let url = null;
      try { url = new URL(r.sourceUrl); } catch { /* reported below */ }
      if (!url || url.protocol !== 'https:') errors.push(`${w}: sourceUrl must be an https link to the news report`);
      if (!realDay(r.reportedAt)) errors.push(`${w}: reportedAt must be the report's date as YYYY-MM-DD`);
      else if (r.reportedAt > today) errors.push(`${w}: reportedAt ${r.reportedAt} is in the future`);
      if (typeof r.addedBy !== 'string' || !r.addedBy.trim()) errors.push(`${w}: addedBy is missing`);
      if (!realDay(r.addedAt)) errors.push(`${w}: addedAt must be YYYY-MM-DD`);
      else if (realDay(r.reportedAt) && r.addedAt < r.reportedAt) errors.push(`${w}: addedAt is before the report date`);
    });
  }
  return { errors, warnings };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = process.argv[2] || join(ROOT, 'data', 'removed-bout-reasons.json');
  let doc;
  try { doc = JSON.parse(readFileSync(path, 'utf8')); } catch (e) { console.error(`${path}: ${e.message}`); process.exit(1); }
  const cards = join(ROOT, 'data', 'upcoming-cards.json');
  const eventIds = existsSync(cards) ? new Set(JSON.parse(readFileSync(cards, 'utf8')).events.map(e => e.id)) : null;
  const { errors, warnings } = validateRemovedBoutReasons(doc, { eventIds });
  for (const w of warnings) console.warn('warning: ' + w);
  for (const e of errors) console.error('error: ' + e);
  const n = Object.values(doc.events || {}).reduce((s, e) => s + (Array.isArray(e?.removedBouts) ? e.removedBouts.length : 0), 0);
  console.log(errors.length ? `${errors.length} error(s) in ${n} record(s)` : `${n} record(s) valid`);
  process.exit(errors.length ? 1 : 0);
}
