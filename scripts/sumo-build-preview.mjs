/**
 * One-time development snapshot builder. Does not touch production/main.
 * Uses bounded read-only calls to sumo-api.com and writes only data/sumo/.
 * The API is a secondary data source; published figures require JSA checks.
 */
import { mkdir, writeFile, rename } from 'node:fs/promises';
import { createSumoClient, collectRoster, buildRikishiIndex, SUMO_API_BASE } from './sumo-api-source.mjs';
import { readFile } from 'node:fs/promises';
import { TRACKED_DIVISIONS, trackedBanzukeCohort, announcedTorikumiMatches } from '../assets/sumo-data.mjs';
import { resolveBasho, publishedBanzuke } from './sumo-basho-calendar.mjs';

const PICKS = ['Onosato', 'Wakatakakage', 'Nishikigi'];
// The basho follows the calendar (second Sunday of Jan/Mar/May/Jul/Sep/Nov),
// so this never needs editing between tournaments. A saved next banzuke moves it on early.
const resolved = resolveBasho(new Date(), { published: publishedBanzuke() });
const CURRENT_BASHO = resolved.id;
const PREVIOUS_BASHO = resolved.previousBashoId;
const capturedAt = new Date().toISOString();
const client = createSumoClient({ maxCalls: 28, timeoutMs: 15000 });
const note = 'Developer preview; third-party source; cross-check results against the Japan Sumo Association before production.';

async function collectOptional(fn, label) {
  try { return { status: 'available', data: await fn() }; }
  catch (error) {
    console.warn(label + ': ' + error.message);
    return { status: 'unavailable', data: null, reason: String(error.message).slice(0,120) };
  }
}
async function save(path, value) {
  await mkdir('data/sumo', { recursive: true });
  const tmp = path + '.tmp';
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  await rename(tmp, path);
}

const all = await collectRoster(client, { pageSize: 250, maxPages: 5 });
const base = buildRikishiIndex(all, capturedAt);
const picked = PICKS
  .map(name => all.find(x => x.shikonaEn?.toLowerCase() === name.toLowerCase()))
  .filter(Boolean);
const featured = [];
for (const r of picked.slice(0, 3)) {
  const stats = await collectOptional(() => client.stats(r.id), 'stats ' + r.shikonaEn);
  const matches = await collectOptional(() => client.matches(r.id, { limit: 18 }), 'matches ' + r.shikonaEn);
  featured.push({ id: r.id, shikonaEn: r.shikonaEn, stats, matches });
}
const basho = await collectOptional(() => client.basho(CURRENT_BASHO), 'basho');
const banzuke = {};
for (const div of TRACKED_DIVISIONS) {
  banzuke[div] = await collectOptional(() => client.banzuke(CURRENT_BASHO, div), div + ' banzuke');
}
// Development-only historic movement baseline. No timed polling or bulk career scraping.
const previousBanzuke = {};
for (const div of TRACKED_DIVISIONS) {
  previousBanzuke[div] = await collectOptional(() => client.banzuke(PREVIOUS_BASHO, div), div + ' previous banzuke');
}
// Only separately published torikumi can authorise an upcoming pairing.
// The banzuke's empty-result opponent slots are NOT a verified schedule.
function upcomingDayFromBasho(bashoData, nowIso) {
  const start = String(bashoData?.startDate || '').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start))return null;
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
    timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(new Date(nowIso)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
  const tokyoDay=parts.year+'-'+parts.month+'-'+parts.day;
  const days=Math.round((Date.parse(tokyoDay+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000);
  const next=days+2;
  return next>=1&&next<=15?next:null;
}
const announcedDay=upcomingDayFromBasho(basho.data,capturedAt);
const torikumi={};
if(announcedDay){
  for(const div of TRACKED_DIVISIONS){
    const fetched=await collectOptional(()=>client.torikumi(CURRENT_BASHO,div,announcedDay),div+' torikumi day '+announcedDay);
    // An unpublished day can come back as a basho info object rather than bouts.
    // Only keep what actually contains announced bouts for this division and day.
    const rows=fetched.data?announcedTorikumiMatches(fetched.data,{bashoId:CURRENT_BASHO,division:div,day:announcedDay}):[];
    torikumi[div]=rows.length?fetched:{status:'unavailable',data:null,reason:'No confirmed torikumi published for day '+announcedDay};
  }
}

const featuredExtras = [];
for (const fighter of featured) {
  const rich = await collectOptional(() => client.rikishi(fighter.id), 'fighter detail '+fighter.shikonaEn);
  const sample=availableOpponent(fighter.id, banzuke);
  const h2h=sample ? await collectOptional(() => client.headToHead(fighter.id,sample.opponentId), 'head-to-head '+fighter.shikonaEn) : {status:'unavailable',data:null,reason:'No recorded source opponent'};
  featuredExtras.push({id:fighter.id, shikonaEn:fighter.shikonaEn, rikishi:rich, headToHead:sample?{opponentId:sample.opponentId, record:h2h}:null});
}
function availableOpponent(id, sections) {
  for (const item of Object.values(sections)) {
    const list=[...(item?.data?.east||[]),...(item?.data?.west||[])];
    const row=list.find(r => Number(r.rikishiID)===Number(id));
    const opponentId=Number((row?.record||[]).find(r=>['win','loss'].includes(r?.result) && Number(r.opponentID)>0)?.opponentID);
    if(Number.isSafeInteger(opponentId)&&opponentId>0) return {opponentId};
  }
  return null;
}
const availableBanzuke = {};
for (const division of TRACKED_DIVISIONS) {
  if (banzuke[division]?.status !== 'available') {
    throw new Error('Cannot publish incomplete three-division banzuke: ' + division);
  }
  availableBanzuke[division] = banzuke[division].data;
}
const { rikishi: tracked, divisionCounts: counts } = trackedBanzukeCohort(base.rikishi, availableBanzuke);
console.log('Current banzuke cohort: ' + tracked.length + ' (' + JSON.stringify(counts) + ')');
const roster = {
  ...base,
  count: tracked.length,
  sourceRosterCount: all.length,
  trackedDivisions: TRACKED_DIVISIONS,
  divisionCounts: counts,
  rikishi: tracked,
  preview: true,
  notice: note,
  officialJsa: 'https://www.sumo.or.jp/EnSumoDataRikishi/search'
};
const details = {
  schemaVersion: 1,
  preview: true,
  source: SUMO_API_BASE,
  collectedAt: capturedAt,
  notice: note,
  bashoId: CURRENT_BASHO,
  trackedDivisions: TRACKED_DIVISIONS,
  featured,
  featuredExtras,
  basho,
  banzuke,
  previousBashoId: PREVIOUS_BASHO,
  previousBanzuke,
  announcedDay,
  torikumi
};
// The daily refresh owns the results/torikumi fields. When rebuilding within the
// same basho, keep what it last verified rather than replacing it with this
// run's snapshot, which would drop the schedule currently being fought.
try {
  const previous = JSON.parse(await readFile('data/sumo/preview-details.json', 'utf8'));
  if (previous.bashoId === CURRENT_BASHO) {
    for (const key of ['announcedDay', 'torikumi', 'todayDay', 'todayTorikumi', 'dailyCollectedAt', 'dailyJstDay', 'dailyScheduleCount', 'dailySource', 'dailyStatus']) {
      if (key in previous) details[key] = previous[key];
    }
  }
} catch { /* first build: nothing to keep */ }
await save('data/sumo/rikishi-index.json', roster);
await save('data/sumo/preview-details.json', details);
console.log(JSON.stringify({
  status: 'ok', count: roster.count, divisions: counts, featured: featured.map(f => f.shikonaEn), basho: basho.status,
  banzuke: Object.fromEntries(Object.entries(banzuke).map(([key,value]) => [key,value.status])),
  previousBanzuke: Object.fromEntries(Object.entries(previousBanzuke).map(([key,value]) => [key,value.status])),
  exampleExtras: featuredExtras.map(x=>({name:x.shikonaEn,richKeys:Object.keys(x.rikishi?.data||{}).slice(0,25),h2hKeys:Object.keys(x.headToHead?.record?.data||{}).slice(0,25)})),
  announcedDay, torikumiSchemas:Object.fromEntries(Object.entries(torikumi).map(([d,t])=>[d,{status:t.status, keys:Object.keys(t.data||{}).slice(0,20), total:Array.isArray(t.data)?t.data.length:t.data?.records?.length, samples:JSON.stringify(t.data?.records?.slice?.(0,2)||t.data).slice(0,700)}])),
  apiCalls: client.callCount,
  exampleStatsKeys: Object.keys(featured[0]?.stats?.data ?? {}).slice(0, 30),
  exampleMatchKeys: Object.keys(featured[0]?.matches?.data ?? {}).slice(0, 30)
}));
