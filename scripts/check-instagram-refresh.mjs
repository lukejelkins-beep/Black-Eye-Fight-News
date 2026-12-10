#!/usr/bin/env node
/* Gate for an automatic Instagram CSV refresh (owner, 10 Dec 2026: "Auto-merge CSV-only refreshes").
 * Usage: node scripts/check-instagram-refresh.mjs <new.csv> [<current main csv>]
 * Passes only when the new file parses with the agreed columns (scripts/instagram-embeds.mjs), every row that has a
 * link keeps it as a post or reel permalink (a story or highlight link fails the refresh rather than being dropped
 * silently), the fighter count has not collapsed (at least 80% of main's), and the snapshot is not older than main's.
 * Exit 0 = safe to commit to main; exit 1 = left for a person, with the reason printed. */
import { readFileSync, existsSync } from 'node:fs';
import { toEmbeds } from './instagram-embeds.mjs';

export function checkRefresh(nextText, currentText) {
  const problems = [];
  let next;
  try { next = toEmbeds(nextText); } catch (e) { return { ok: false, problems: [e.message] }; }
  const count = Object.keys(next.fighters).length;
  if (next.dropped.length) problems.push(next.dropped.length + ' rows dropped: ' + next.dropped.slice(0, 5).map(d => (d.slug || '?') + ' (' + d.why + ')').join(', '));
  if (count < 20) problems.push('only ' + count + ' fighters');
  if (currentText) {
    let cur = null;
    try { cur = toEmbeds(currentText); } catch { /* an unreadable main copy never blocks a good refresh */ }
    if (cur) {
      const before = Object.keys(cur.fighters).length;
      if (count < Math.ceil(before * 0.8)) problems.push('fighters fell from ' + before + ' to ' + count);
      if (cur.newestItem && next.newestItem && next.newestItem < cur.newestItem) problems.push('older snapshot: newest item ' + next.newestItem + ' < ' + cur.newestItem);
    }
  }
  return { ok: !problems.length, problems, count, newestItem: next.newestItem };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [nextPath, curPath] = process.argv.slice(2);
  const r = checkRefresh(readFileSync(nextPath, 'utf8'), curPath && existsSync(curPath) ? readFileSync(curPath, 'utf8') : '');
  console.log(r.ok ? `OK: ${r.count} fighters, newest item ${r.newestItem}` : 'REFUSED: ' + r.problems.join('; '));
  process.exit(r.ok ? 0 : 1);
}
