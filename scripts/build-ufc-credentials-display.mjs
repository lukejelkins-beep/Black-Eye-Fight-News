#!/usr/bin/env node
/**
 * Reader copies of the UFC credentials programme for fighter profiles (owner handover, 30 Nov 2026).
 *
 * Reads data/ufc-credentials/<roster slug>.json (783 research files, schema checked by
 * scripts/ufc-credentials-schema.mjs) and writes data/ufc-credentials-display/<profile slug>.json for every
 * fighter with at least one verified or claimed discipline, plus index.json (the profile slugs that have a file).
 * The site reads only these copies: no research notes, sources-checked lists, run history or validation logs.
 *
 * Display only: nothing here feeds a rating, score, leaderboard or certificate.
 *
 *   node scripts/build-ufc-credentials-display.mjs           write the copies and print the totals
 *   node scripts/build-ufc-credentials-display.mjs --check   fail if the saved copies are out of date
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DISCIPLINES, validateRecord} from './ufc-credentials-schema.mjs';
import {FILE_SLUG_ALIASES, loadRoster, validationSlugs} from './ufc-credentials-run.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE_DIR = 'data/ufc-credentials';
export const OUT_DIR = 'data/ufc-credentials-display';
const STATS_DIR = 'data/ufc-stats/fighters';

/**
 * Research file -> profile slug where the two differ. Each entry has a reason; null means the file is not shown on
 * any profile (reported in the totals instead).
 */
export const PROFILE_OVERRIDES = Object.freeze({
  // The file's identity note: the flyweight "Bulldog", whose UFC and stats slug is bruno-silva
  // (data/ufc-v4-certified-careers.json statsAliases: bruno-silva -> bruno-gustavo-da-silva).
  'bruno-gustavo-da-silva': 'bruno-silva',
  // The file's identity note: the middleweight Bruno "Blindado" Silva, "UFC slug is bruno-silva-blindado".
  'bruno-silva': 'bruno-silva-blindado',
  // Duplicate identity of hyunsung-park (statsAliases), which has its own file; this one adds nothing to show.
  'park-hyun-sung': null,
  // Owner-confirmed duplicate of carlos-hernandez, and the file's identity is unclear: never shown.
  'carlos-hernandez-7': null,
  ...Object.fromEntries(Object.entries(FILE_SLUG_ALIASES)),
});

export const DISCIPLINE_LABEL = {wrestling: 'Wrestling', grappling: 'Submission grappling', judo: 'Judo',
  kickboxing: 'Kickboxing', boxing: 'Boxing', bjj: 'Brazilian jiu-jitsu', sambo: 'Sambo'};
const SHORT = {wrestling: 'Wrestling', grappling: 'Grappling', judo: 'Judo', kickboxing: 'Kickboxing',
  boxing: 'Boxing', bjj: 'BJJ', sambo: 'Sambo'};
/** Level names in reader words, strongest first. `other` has no name of its own: its claims say what it is. */
export const LEVEL_LABEL = {olympic: 'Olympian', world_medal: 'World medallist', continental_medal: 'Continental medallist',
  national_champion: 'National champion', ncaa_d1: 'NCAA Division I', national_team: 'National team',
  ncaa_other: 'College (NCAA)', pro: 'Professional', belt_red: 'Red belt', belt_coral: 'Coral belt',
  belt_black: 'Black belt', belt_brown: 'Brown belt', belt_purple: 'Purple belt', belt_blue: 'Blue belt',
  belt_white: 'White belt', high_school: 'High school', youth: 'Youth'};
const LEVEL_ORDER = Object.keys(LEVEL_LABEL);
const BELTS = ['belt_red', 'belt_coral', 'belt_black', 'belt_brown', 'belt_purple', 'belt_blue', 'belt_white'];
const DISCIPLINE_ORDER = ['wrestling', 'bjj', 'grappling', 'judo', 'sambo', 'kickboxing', 'boxing'];
const CONFLICT_NOTE = /conflict|disagree|contradict/i;
const REVIEW_NOTE = /escalat/i;

/**
 * Open ruling settled by the owner's delegation (30 Nov 2026): training without competing, ranking or a rank is not a
 * credential. A claim that only says the fighter trained, practised, took up or grew up with a sport is kept in the
 * research file but not shown; a discipline left with no other claim is not shown.
 */
const TRAINING = /\b(?:train(?:s|ed|ing)?|practi[sc](?:e|ed|es|ing)|took up|began|started|background in|grew up|studied)\b/i;
const COMPETED = /champion|medal|\bwon\b|\bwins?\b|title|belt|\bplace|finished|competed|tournament|\bteam\b|olymp|record|undefeated|fought|fighting|\bmatch(?:es)?\b|\bbouts?\b|\bevents?\b|master of sport|semester|wrestled for|varsity|all-american|ncaa|\branked?\b|grade|dan\b/i;
export const trainingOnly = text => TRAINING.test(text) && !COMPETED.test(text);

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** The level a discipline is summed up by: belt first for jiu-jitsu (it is the rank), else the strongest level. */
export function topLevel(key, levels) {
  const belt = BELTS.find(b => levels.includes(b));
  return key === 'bjj' && belt ? belt : LEVEL_ORDER.find(l => levels.includes(l)) || null;
}
/** The one line a discipline is summed up by, for a chip: "BJJ black belt", "Wrestling · NCAA D-I". */
export function headline(key, levels) {
  const top = topLevel(key, levels);
  if (!top) return SHORT[key];
  if (top.startsWith('belt_')) return SHORT[key] + ' ' + LEVEL_LABEL[top].toLowerCase();
  return SHORT[key] + ' · ' + LEVEL_LABEL[top].replace(/^NCAA Division I$/, 'NCAA D-I');
}

/** One research record -> the reader copy, or null when no discipline is verified or claimed. */
export function displayRecord(record, profileSlug) {
  const flags = new Set(record.flags || []);
  const disciplines = [];
  for (const key of DISCIPLINE_ORDER) {
    const d = record.disciplines?.[key];
    if (!d || !['verified', 'claimed'].includes(d.status) || !d.claims?.length) continue;
    const kept = d.claims.filter(c => !trainingOnly(c.text));
    if (!kept.length) continue;
    const claims = [...kept].sort((a, b) => a.tier.localeCompare(b.tier) || (b.year || 0) - (a.year || 0)).map(c => ({
      text: c.text, url: c.source_url, source: c.source_name, tier: c.tier, year: c.year ?? null,
      level: c.level, ...(c.tier === 'C' ? {claimed: true} : {}),
    }));
    const note = String(d.note || '');
    disciplines.push({
      key, label: DISCIPLINE_LABEL[key], status: d.status, headline: headline(key, d.levels || []),
      rank: LEVEL_LABEL[topLevel(key, d.levels || [])] || null,
      levels: (d.levels || []).filter(l => LEVEL_LABEL[l]).sort((a, b) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b))
        .map(l => LEVEL_LABEL[l]),
      singleSource: new Set(claims.map(c => host(c.url))).size === 1,
      conflict: flags.has('conflict') && CONFLICT_NOTE.test(note),
      underReview: flags.has('needs_escalation') && REVIEW_NOTE.test(note),
      claims,
    });
  }
  // Titles with no discipline slot (owner Ruling 1, 30 Nov 2026: amateur MMA, pankration, karate, kung fu, Tang Soo Do,
  // hand-to-hand combat, Kudo). Each has a source; they earn no discipline status and are shown as reported.
  const otherTitles = (record.other_titles || []).filter(t => !trainingOnly(t.title)).map(t => ({
    title: t.title, body: t.body || null, url: t.source_url, source: t.source_name, year: t.year ?? null}));
  if (!disciplines.length && !otherTitles.length) return null;
  disciplines.sort((a, b) => (a.status === 'verified' ? 0 : 1) - (b.status === 'verified' ? 0 : 1));
  return {
    schema: 1, slug: profileSlug, name: record.name, researched: record.researched?.date || null,
    identityUnclear: record.identity?.status !== 'confirmed' || flags.has('identity_unclear'),
    // A record-level flag that no discipline note places stays on the whole record, so it is never dropped.
    conflict: flags.has('conflict') && !disciplines.some(d => d.conflict),
    underReview: flags.has('needs_escalation') && !disciplines.some(d => d.underReview),
    disciplines,
    ...(otherTitles.length ? {otherTitles} : {}),
  };
}

/** Build every copy in memory. Returns {files: Map(slug -> record), report}. */
export function buildAll(root = ROOT) {
  const roster = loadRoster(root);
  const allowed = validationSlugs(roster);
  const profiles = new Set(fs.readdirSync(path.join(root, STATS_DIR)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)));
  const today = new Date().toISOString().slice(0, 10);
  const files = new Map();
  const report = {sourceFiles: 0, slots: {verified: 0, claimed: 0, none_found: 0, unknown: 0}, flags: {},
    shown: 0, nothingToShow: 0, notShown: [], unresolved: [], invalid: [], mapped: []};
  for (const file of fs.readdirSync(path.join(root, SOURCE_DIR)).filter(f => f.endsWith('.json') && !f.startsWith('_')).sort()) {
    const raw = JSON.parse(fs.readFileSync(path.join(root, SOURCE_DIR, file), 'utf8'));
    report.sourceFiles++;
    const v = validateRecord(raw, {today, rosterSlugs: allowed});
    if (!v.ok) { report.invalid.push({file, errors: v.errors}); continue; }
    const rec = v.record;
    for (const d of DISCIPLINES) report.slots[rec.disciplines[d].status]++;
    for (const f of rec.flags) report.flags[f] = (report.flags[f] || 0) + 1;
    const fileSlug = file.slice(0, -5);
    const override = Object.hasOwn(PROFILE_OVERRIDES, fileSlug);
    const slug = override ? PROFILE_OVERRIDES[fileSlug] : fileSlug;
    const shown = displayRecord(rec, slug);
    if (!shown) { report.nothingToShow++; continue; }
    if (slug === null) { report.notShown.push(fileSlug); continue; }
    if (!profiles.has(slug)) { report.unresolved.push(fileSlug); continue; }
    if (files.has(slug)) throw Error(`two research files resolve to profile ${slug}`);
    if (override) report.mapped.push(fileSlug + ' -> ' + slug);
    files.set(slug, shown);
  }
  report.shown = files.size;
  return {files, report};
}

const stringify = o => JSON.stringify(o, null, 1) + '\n';

export function outputs(files) {
  const out = new Map([...files].map(([slug, rec]) => [slug + '.json', stringify(rec)]));
  out.set('index.json', stringify({schema: 1, note: 'Profile slugs with a credentials file (scripts/build-ufc-credentials-display.mjs).',
    slugs: [...files.keys()].sort()}));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {files, report} = buildAll();
  const dir = path.join(ROOT, OUT_DIR);
  const want = outputs(files);
  if (process.argv.includes('--check')) {
    const have = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')) : [];
    const stale = [...want].filter(([f, text]) => !fs.existsSync(path.join(dir, f)) || fs.readFileSync(path.join(dir, f), 'utf8') !== text).map(([f]) => f);
    const extra = have.filter(f => !want.has(f));
    if (stale.length || extra.length) { console.error('Out of date:', [...stale, ...extra].join(', ')); process.exit(1); }
  } else {
    fs.rmSync(dir, {recursive: true, force: true});
    fs.mkdirSync(dir, {recursive: true});
    for (const [f, text] of want) fs.writeFileSync(path.join(dir, f), text);
  }
  console.log(JSON.stringify(report, null, 1));
  if (report.invalid.length || report.unresolved.length) process.exit(1);
}
