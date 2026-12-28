#!/usr/bin/env node
/* Has the Sumo day finished? The evening watch (sumo-preview-evening-watch.yml) stops and asks for the last build of the
 * day when every bout on today's card has a result and, before day 15, the next day's card is out for each tracked
 * division. Exit 0 = finished, 1 = still going. On day 15 the watch used to stop on its first round, before the final bouts.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { TRACKED_DIVISIONS, announcedTorikumiMatches, dayMatchups } from '../assets/sumo-data.mjs';

export function dayStatus(details) {
  const day = Number(details?.todayDay || details?.dailyJstDay) || null;
  if (!day) return { day, waiting: null, nextCard: false, complete: true };
  const bashoId = String(details.bashoId);
  let listed = 0, waiting = 0;
  for (const division of TRACKED_DIVISIONS) {
    const fought = new Set(dayMatchups(details.banzuke?.[division]?.data, day).map(m => m.key));
    const card = announcedTorikumiMatches(details.todayTorikumi?.[division]?.data, { bashoId, division, day });
    listed += card.length;
    waiting += card.filter(m => !m.finished && !fought.has(m.key)).length;
  }
  const nextCard = day >= 15 || (Number(details.announcedDay) === day + 1 &&
    TRACKED_DIVISIONS.every(division => details.torikumi?.[division]?.status === 'available'));
  return { day, waiting: listed ? waiting : null, nextCard, complete: listed > 0 && waiting === 0 && nextCard };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const status = dayStatus(JSON.parse(readFileSync('data/sumo/preview-details.json', 'utf8')));
  console.log(JSON.stringify(status));
  process.exitCode = status.complete ? 0 : 1;
}
