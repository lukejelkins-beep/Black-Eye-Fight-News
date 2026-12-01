#!/usr/bin/env python3
"""Automated live results for UFC cards while they are on (owner, 1 Dec 2026).

"Live event page: automated only. Results appear as the feed delivers them, with no BEFN round
scoring and no staffed desk." Nobody enrols a card: every UFC card in data/upcoming-cards.json
that carries official segment start times (scripts/refresh-upcoming-cards.py reads them from the
UFC.com event page) is checked from its first segment start until LIVE_AFTER_MAIN after its main
card starts. The browser's live view (assets/live-event.js) uses the same window.

Source: UFC.com's own results articles for the card ("<title>-results" and
"<title>-prelim-results" under /news/), read with the headline parser that
scripts/refresh-results.py already uses for enrolled cards ("A defeats B by ... Round 2, 3:14").
A card may name its own `liveFeeds` (UFC.com https links) instead of the derived ones.

Rules:
- Only whole pairs are matched, by both fighters' names, to a bout on the card. A result the
  parser does not recognise (a draw, a no contest, a changed opponent) is not recorded, so the
  bout stays "no result yet" until the finished card is imported into data/results.json.
- A recorded result is never removed. A failed or missing source keeps what is held.
- No BEFN scoring of any kind is produced here.
- The file is written only when a result changes, or once per scheduled run as a heartbeat
  (at most every HEARTBEAT), so the 30-second polling loop does not commit every tick.

Output: data/live-results.json
  {"schema": 1, "updatedAt": "...Z", "events": [{"id", "title", "date", "windowStart",
   "windowEnd", "checkedAt", "feedDelayed", "sources": [...], "results": [{"boutId",
   "fighters": [a, b], "winner": 0|1, "status": "completed", "method", "round", "time",
   "source"}]}]}

  python scripts/refresh-live-results.py               # one check (heartbeat allowed)
  python scripts/refresh-live-results.py --no-heartbeat
  python scripts/refresh-live-results.py --in-window   # exit 0 while a UFC card is live
"""
import argparse, copy, datetime as dt, importlib.util, json, re, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
UPCOMING = ROOT / 'data/upcoming-cards.json'
LIVE = ROOT / 'data/live-results.json'
LIVE_AFTER_MAIN = dt.timedelta(hours=6)   # main card start + 6 h: about 3 h of main card, then 3 h to spare
KEEP_AFTER = dt.timedelta(days=2)         # finished cards stay in the file this long, then drop out
HEARTBEAT = dt.timedelta(seconds=240)
SECTIONS = ('early', 'prelims', 'main')

_spec = importlib.util.spec_from_file_location('refresh_results', ROOT / 'scripts/refresh-results.py')
rr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rr)


def when(text):
    try:
        t = dt.datetime.fromisoformat(str(text).replace('Z', '+00:00'))
    except (TypeError, ValueError):
        return None
    return t if t.tzinfo else None


def iso(t):
    return t.astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def in_scope(card):
    return bool(re.match(r'UFC\b', str(card.get('promotion') or ''), re.I))


def window(card):
    """(start, end) of a card's live window, or None when its segment times are not known."""
    starts = {s.get('section'): when(s.get('startAt')) for s in card.get('segments') or [] if isinstance(s, dict)}
    starts = {k: v for k, v in starts.items() if k in SECTIONS and v}
    if not starts or not in_scope(card):
        return None
    main = starts.get('main') or max(starts.values())
    return min(starts.values()), main + LIVE_AFTER_MAIN


def live_cards(upcoming, now):
    out = []
    for card in (upcoming or {}).get('events', []):
        w = window(card)
        if w and w[0] <= now < w[1]:
            out.append(card)
    return out


def slug(text):
    t = unicodedata.normalize('NFKD', str(text or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')


def feeds_for(card):
    own = [u for u in card.get('liveFeeds') or [] if re.match(r'https://(www\.)?ufc\.com/', str(u))]
    if own:
        return own
    base = 'https://www.ufc.com/news/' + slug(card.get('title'))
    return [base + '-results', base + '-prelim-results']


def match(card, parsed):
    """The bout and winner index for a parsed headline, by both names, or (None, None)."""
    want = [rr.normal(n) for n in parsed['names']]
    if len(set(want)) != 2 or not all(want):
        return None, None
    for bout in card.get('bouts', []):
        names = bout.get('fighters') or []
        if len(names) != 2:
            continue
        keys = [rr.normal(n) for n in names]
        if set(keys) == set(want):
            return bout, keys.index(want[0])
    return None, None


def check_card(card, entry, fetch):
    """Read the card's sources into entry['results']; returns (sources read, sources failed)."""
    held = {r['boutId']: r for r in entry.get('results', [])}
    read, failed = [], 0
    for source in feeds_for(card):
        try:
            page = fetch(source)
        except Exception as exc:  # a missing article (404) before the first result is normal
            failed += 1
            print('Live source not readable:', card['id'], type(exc).__name__)
            continue
        read.append(source)
        for text in rr.headlines(page):
            parsed = rr.parse(text)
            if not parsed:
                continue
            bout, winner = match(card, parsed)
            if not bout:
                continue
            row = {'boutId': bout.get('id') or '|'.join(bout['fighters']), 'fighters': list(bout['fighters']),
                   'winner': winner, 'status': 'completed', 'method': parsed.get('method') or '',
                   'round': parsed.get('round'), 'time': parsed.get('time'), 'source': source}
            if parsed.get('scores'):
                row['scores'] = parsed['scores']
            held[row['boutId']] = row
    order = [b.get('id') or '|'.join(b.get('fighters') or []) for b in card.get('bouts', [])]
    entry['results'] = sorted(held.values(), key=lambda r: order.index(r['boutId']) if r['boutId'] in order else len(order))
    return read, failed


def material(entry):
    return json.dumps([entry.get('results', []), entry.get('feedDelayed')], sort_keys=True, ensure_ascii=False)


def refresh(live, upcoming, fetch, now, heartbeat=True):
    live = copy.deepcopy(live) if live else {}
    live.setdefault('schema', 1)
    events = {e['id']: e for e in live.get('events', []) if isinstance(e, dict) and e.get('id')}
    changed = False
    for card in live_cards(upcoming, now):
        start, end = window(card)
        entry = events.get(card['id']) or {'id': card['id'], 'results': []}
        before = material(entry)
        entry.update(title=card.get('title', ''), date=card.get('date', ''), windowStart=iso(start), windowEnd=iso(end))
        read, failed = check_card(card, entry, fetch)
        entry['feedDelayed'] = not read
        entry['sources'] = read or entry.get('sources', [])
        last = when(entry.get('checkedAt'))
        due = heartbeat and read and (not last or now - last >= HEARTBEAT)
        if card['id'] not in events or material(entry) != before or due:
            if read:
                entry['checkedAt'] = iso(now)
            changed = True
        events[card['id']] = entry
    kept = [e for e in events.values() if not when(e.get('windowEnd')) or when(e['windowEnd']) + KEEP_AFTER > now]
    if len(kept) != len(events):
        changed = True
    if changed:
        live['updatedAt'] = iso(now)
    live['events'] = sorted(kept, key=lambda e: e.get('windowStart') or '')
    return live, changed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-heartbeat', action='store_true', help='Write only when a result changes')
    ap.add_argument('--in-window', action='store_true', help='Exit 0 while a UFC card is inside its live window')
    args = ap.parse_args()
    upcoming = json.loads(UPCOMING.read_text())
    now = dt.datetime.now(dt.timezone.utc)
    if args.in_window:
        raise SystemExit(0 if live_cards(upcoming, now) else 1)
    before = json.loads(LIVE.read_text()) if LIVE.exists() else {'schema': 1, 'updatedAt': None, 'events': []}
    after, changed = refresh(before, upcoming, rr.fetch, now, not args.no_heartbeat)
    if changed:
        LIVE.write_text(json.dumps(after, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
