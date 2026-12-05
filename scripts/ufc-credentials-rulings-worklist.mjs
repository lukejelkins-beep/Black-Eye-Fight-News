#!/usr/bin/env node
/**
 * Lists saved credential records that still predate the owner's 30 Nov 2026 rulings
 * (docs/ufc-credentials-pipeline.md, "Rulings applied"). Reads files only; no model calls.
 *
 *  - ruling2: Muay Thai or Sanda results left in a note as "not mapped" or "undecided"
 *    instead of being filed as kickboxing claims.
 *  - ruling1: a no-slot title (amateur MMA, pankration, karate, kung fu, Tang Soo Do,
 *    hand-to-hand combat, Kudo) mentioned in a note while the record has no other_titles.
 *  - ruling3: a claim whose text describes training only (started, trained, trains, taught)
 *    with no result, title, rank or record. A heuristic: each hit wants a look by eye.
 *
 * Usage: node scripts/ufc-credentials-rulings-worklist.mjs [--write]
 *   --write saves data/ufc-credentials/_rulings-worklist.json and a slug cohort file
 *   data/ufc-credentials-rulings-retrofix.json usable with the runner's --cohort.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DISCIPLINES, localToday} from './ufc-credentials-schema.mjs';

const MT = /muay thai|thai boxing|sanda|sanshou|taekwondo|tae kwon do/i;
const UNMAPPED = /no (discipline )?slot|not filed|not (be )?mapped|undecided|mapping is|needs? (a|an owner) (mapping )?ruling|luke to rule|per (the )?batch rules|awaiting (luke|owner|a) ruling|under current rules/i;
const MT_RESULT = /title|champion|record|\d+-\d+|medal|belt|kruang|prajied|grade|level|won|wins?\b/i;
const NO_SLOT = /amateur mma|pankration|karate|kung fu|tang soo do|hand[- ]to[- ]hand|kudo/i;
const NO_SLOT_UNFILED = /no (discipline )?slot|not filed|outside the seven|not claimed/i;
const TRAINING = /\b(began|started|start(ing)?|trained|trains|training|taught|teaches|coach(ed)?|instructor)\b/i;
const RESULT = /\b(won|wins?|champion|title|medal|gold|silver|bronze|placed|place|record|belt|black|brown|purple|blue|dan|national team|olympi|ncaa|all-american|qualified|competed|bouts?|fights?|\d+-\d+)\b/i;

export function worklistFor(record) {
  const items = [];
  for (const d of DISCIPLINES) {
    const x = record.disciplines?.[d]; if (!x) continue;
    const note = x.note || '';
    if (MT.test(note) && UNMAPPED.test(note) && MT_RESULT.test(note) && !/Ruling [24]/.test(note)) {
      const tkd = /taekwondo|tae kwon do/i.test(note) && !/muay thai|thai boxing|sanda|sanshou/i.test(note);
      items.push({ruling: tkd ? 4 : 2, discipline: d, why: tkd ? 'Taekwondo held as a note, not filed as kickboxing' : 'Muay Thai/Sanda held as a note, not filed as kickboxing', note: note.slice(0, 300)});
    }
    if (NO_SLOT.test(note) && NO_SLOT_UNFILED.test(note) && !record.other_titles?.length)
      items.push({ruling: 1, discipline: d, why: 'no-slot title in a note, record has no other_titles', note: note.slice(0, 300)});
    (x.claims || []).forEach((c, i) => {
      if (TRAINING.test(c.text) && !RESULT.test(c.text))
        items.push({ruling: 3, discipline: d, claim: i, why: 'claim reads as training only', text: c.text});
    });
  }
  return items;
}

export function buildWorklist(dir) {
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json') && !f.startsWith('_')).sort();
  const fighters = [];
  for (const f of files) {
    const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const items = worklistFor(r);
    if (items.length) fighters.push({slug: r.slug, name: r.name, researched: r.researched?.date ?? null, rulings: [...new Set(items.map(i => i.ruling))].sort(), items});
  }
  const count = n => fighters.filter(x => x.rulings.includes(n)).length;
  return {files: files.length, fighters, byRuling: {1: count(1), 2: count(2), 3: count(3), 4: count(4)}};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dir = path.join(root, 'data', 'ufc-credentials');
  const w = buildWorklist(dir);
  console.log(`${w.files} records; ${w.fighters.length} need a rulings retro-fix (Ruling 1: ${w.byRuling[1]}, Ruling 2: ${w.byRuling[2]}, Ruling 3: ${w.byRuling[3]}, Ruling 4 Taekwondo: ${w.byRuling[4]})`);
  if (process.argv.includes('--write')) {
    const today = localToday();
    fs.writeFileSync(path.join(dir, '_rulings-worklist.json'), JSON.stringify({schema: 1, generated: today, note: 'Records that predate the 30 Nov 2026 rulings. Built by scripts/ufc-credentials-rulings-worklist.mjs; Ruling 3 hits are heuristic.', byRuling: w.byRuling, fighters: w.fighters}, null, 1) + '\n');
    fs.writeFileSync(path.join(root, 'data', 'ufc-credentials-rulings-retrofix.json'), JSON.stringify({schema: 1, scope: 'ufc-external-credentials-rulings-retrofix', note: `Fighters whose saved record predates the 30 Nov 2026 rulings, from _rulings-worklist.json (${today}). For the runner's --cohort.`, fighters: w.fighters.map(f => ({slug: f.slug, rulings: f.rulings}))}, null, 1) + '\n');
    console.log('wrote data/ufc-credentials/_rulings-worklist.json and data/ufc-credentials-rulings-retrofix.json');
  }
}
