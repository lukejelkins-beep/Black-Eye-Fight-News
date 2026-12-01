#!/usr/bin/env node
/* Suggests news reports an editor might use for data/removed-bout-reasons.json. It never writes a reason
   and never touches the published file: it lists, for each pairing in an "Off this card" box, the news-feed
   headlines that name a fighter from it, so an editor can open the report, check it and add a record by hand.

     node scripts/suggest-removed-bout-reasons.mjs [--out qa/removed-bout-reason-suggestions.json]

   The pairings are worked out by the page's own code (assets/upcoming-cards.js) from data/upcoming-cards.json
   and data/ufcalendar-card-enhancements.json, so the list matches what readers see. qa/ is not published. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const outArg = process.argv.indexOf('--out');
const OUT = join(ROOT, outArg > 0 ? process.argv[outArg + 1] : 'qa/removed-bout-reason-suggestions.json');
const read = p => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const key = f => f.map(x => norm(x).replace(/[^a-z0-9]/g, '')).sort().join(':');
const CUE = /withdr|pull(s|ed)? out|\bout of\b|injur|illness|postpon|cancel|scrapp|moved|replac|off (the )?card|rebook|visa|weight cut|miss(es|ed)? weight/i;

/* Removed pairings per event, as the page renders them. */
async function removedPairings() {
  const files = { 'data/upcoming-cards.json': read('data/upcoming-cards.json'), 'data/ufcalendar-card-enhancements.json': read('data/ufcalendar-card-enhancements.json') };
  const sandbox = {
    window: { BEFNSport: { get: () => 'mma' }, BEFNFightsUI: { view: 'upcoming', promotion: 'all', query: '' } },
    document: { hidden: false, addEventListener() {}, getElementById: () => null, querySelectorAll() { return []; } },
    URL, Date, Intl, console, location: { hash: '#fights' }, setInterval() {}, requestAnimationFrame() {}, AbortSignal, navigator: { language: 'en-AU' },
    fetch: async url => { const p = String(url).split('?')[0]; return files[p] ? { ok: true, json: async () => files[p] } : { ok: false, json: async () => null }; },
  };
  vm.runInNewContext(readFileSync(join(ROOT, 'assets/local-time.js'), 'utf8'), sandbox);
  vm.runInNewContext(readFileSync(join(ROOT, 'assets/upcoming-cards.js'), 'utf8'), sandbox);
  await sandbox.window.UpcomingCards.load();
  const html = sandbox.window.UpcomingCards.render('all');
  const out = [];
  for (const m of html.matchAll(/data-upcoming-card="([^"]+)"/g)) {
    const card = html.slice(m.index, html.indexOf('</details>', m.index));
    const box = card.slice(card.indexOf('class="upcoming-cancelled"'));
    if (!card.includes('class="upcoming-cancelled"')) continue;
    for (const li of box.matchAll(/<li><s><span class="befn-nm">([^<]+)<\/span> vs <span class="befn-nm">([^<]+)<\/span><\/s>/g))
      out.push({ eventId: m[1], fighters: [li[1], li[2]].map(x => x.replace(/&#39;/g, "'").replace(/&amp;/g, '&')) });
  }
  return out;
}

const pairs = await removedPairings();
const have = existsSync(join(ROOT, 'data/removed-bout-reasons.json')) ? read('data/removed-bout-reasons.json') : { events: {} };
const articles = [];
for (const p of ['data/news-live.json', 'data/news-language-live.json']) {
  if (!existsSync(join(ROOT, p))) continue;
  const d = read(p);
  for (const a of d.articles || []) articles.push({ ...a, feed: p });
}
const suggestions = pairs.map(({ eventId, fighters }) => {
  const done = (have.events?.[eventId]?.removedBouts || []).some(r => Array.isArray(r.fighters) && key(r.fighters) === key(fighters));
  const surnames = fighters.map(f => norm(f).split(/\s+/).filter(Boolean).pop()).filter(s => s && s.length > 2);
  const candidates = articles.filter(a => {
    const text = norm([a.title, ...(a.summaryPoints || [])].join(' '));
    const hits = surnames.filter(s => new RegExp('\\b' + s.replace(/[^a-z0-9]/g, '') + '\\b').test(text)).length;
    return hits === 2 || (hits === 1 && CUE.test(text));
  }).map(a => ({ title: a.title, source: a.source, url: a.url, publishedAt: a.publishedAt, feed: a.feed }));
  return { eventId, fighters, alreadyHasRecord: done, candidates };
});
const doc = {
  generatedAt: new Date().toISOString(),
  note: 'Suggestions only. Nothing here is published. Open each report, confirm the reason, then add a record by hand to data/removed-bout-reasons.json and run scripts/validate-removed-bout-reasons.mjs.',
  suggestions,
};
writeFileSync(OUT, JSON.stringify(doc, null, 2) + '\n');
const open = suggestions.filter(s => !s.alreadyHasRecord);
console.log(`${suggestions.length} removed pairing(s); ${open.length} without a record; ${open.filter(s => s.candidates.length).length} with candidate headlines -> ${OUT}`);
