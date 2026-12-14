"""Two-source pro records for MMA fight cards (owner, 14 Dec 2026: "Fill sourced records, else blank").

A card shows a fighter's professional record only when two independent sources agree on the same W-L-D:
  1. BEFN's saved overall record, data/ufc-overall-records.json (UFCalendar's all-promotion record plus the UFC fights
     since it was observed; scripts/build-ufc-overall-records.py), found by the fighter's slug, never for a shared name;
  2. ESPN's athlete record (statsSummary "wins-losses-draws"), the athlete found by ESPN's search with exactly one MMA
     player of that name.
They must match exactly. Anything else (no BEFN record, no single ESPN match, a mismatch, ESPN down) leaves the record
empty and the card shows no record line. A record this module wrote earlier is checked again on every run and cleared
when the two sources stop agreeing. Records from other sources (Fightmag pages for boxing and KSW) are left alone.
"""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

OVERALL = Path("data/ufc-overall-records.json")
ESPN_SEARCH = "https://site.web.api.espn.com/apis/search/v2?limit=10&type=player&query="
ESPN_ATHLETE = "https://site.web.api.espn.com/apis/common/v3/sports/mma/athletes/"
ESPN_PAGE = "https://www.espn.com/mma/fighter/_/id/"
SOURCE_TAG = "two-source:befn-ufcalendar+espn"
WLD = re.compile(r"^\d{1,3}-\d{1,3}-\d{1,3}$")


def fold(name) -> str:
    text = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", text)


def befn_records(overall: dict) -> dict:
    """Folded name -> {"record", "slug", "observedOn"}; shared names are left out (a name alone cannot pick one)."""
    shared = set(overall.get("sharedNames") or [])
    out, seen = {}, {}
    for slug, r in (overall.get("records") or {}).items():
        if not all(isinstance(r.get(k), int) for k in ("W", "L", "D")):
            continue
        # The slug is the folded name (a numbered slug such as carlos-hernandez-7 never matches a name: left out).
        key = fold(slug)
        seen[key] = seen.get(key, 0) + 1
        out[key] = {"record": f"{r['W']}-{r['L']}-{r['D']}", "slug": slug, "observedOn": r.get("observedOn")}
    return {k: v for k, v in out.items() if k not in shared and seen[k] == 1}


def get_json(url: str, user_agent: str, timeout: int = 12):
    req = Request(url, headers={"User-Agent": user_agent, "Accept": "application/json"})
    with urlopen(req, timeout=timeout) as response:
        if response.status != 200:
            raise ValueError(f"HTTP {response.status}")
        return json.loads(response.read(2_000_000).decode("utf-8", "replace"))


def espn_athlete_id(name: str, fetch) -> str | None:
    """The one ESPN MMA player whose name folds to this name, else None."""
    data = fetch(ESPN_SEARCH + quote(name))
    hits = []
    for group in data.get("results") or []:
        for c in group.get("contents") or []:
            m = re.search(r"~a:(\d+)$", str(c.get("uid") or ""))
            if m and str(c.get("sport") or "").lower() == "mma" and fold(c.get("displayName")) == fold(name):
                hits.append(m.group(1))
    hits = sorted(set(hits))
    return hits[0] if len(hits) == 1 else None


def espn_record(athlete_id: str, fetch) -> str | None:
    data = fetch(ESPN_ATHLETE + athlete_id)
    for s in ((data.get("athlete") or {}).get("statsSummary") or {}).get("statistics") or []:
        if s.get("name") == "wins-losses-draws":
            value = str(s.get("displayValue") or "").strip()
            return value if WLD.fullmatch(value) else None
    return None


def fill_event(event: dict, befn: dict, fetch, checked_at: str) -> dict:
    """Fill or recheck this MMA card's records. Returns counts {"filled", "cleared", "kept"}."""
    counts = {"filled": 0, "cleared": 0, "kept": 0}
    if str(event.get("sport") or "").lower() != "mma":
        return counts
    for bout in event.get("bouts") or []:
        fighters = bout.get("fighters") or []
        if len(fighters) != 2:
            continue
        records = list(bout.get("records") or [None, None]) + [None, None]
        sources = list(bout.get("recordSources") or [None, None]) + [None, None]
        checks = list(bout.get("recordChecks") or [None, None]) + [None, None]
        records, sources, checks = records[:2], sources[:2], checks[:2]
        changed = False
        for i, name in enumerate(fighters):
            ours = isinstance(checks[i], dict) and checks[i].get("rule") == SOURCE_TAG
            if records[i] and not ours:
                continue  # another source's record (e.g. Fightmag): not this module's to touch
            mine = befn.get(fold(name))
            theirs, athlete = None, None
            if mine:
                try:
                    athlete = espn_athlete_id(name, fetch)
                    theirs = espn_record(athlete, fetch) if athlete else None
                except Exception:
                    if ours:
                        counts["kept"] += 1  # ESPN unreachable: keep what both sources agreed on last time
                    continue
            if mine and theirs and mine["record"] == theirs:
                new_check = {"rule": SOURCE_TAG, "checkedAt": checked_at, "befnSlug": mine["slug"],
                             "ufcalendarObservedOn": mine["observedOn"], "espnAthleteId": athlete}
                if records[i] != theirs or not ours:
                    counts["filled"] += 1
                records[i], sources[i], checks[i] = theirs, ESPN_PAGE + athlete, new_check
                changed = True
            elif ours:
                records[i], sources[i], checks[i] = None, None, None
                counts["cleared"] += 1
                changed = True
        if changed:
            if any(records) or any(sources):
                bout["records"], bout["recordSources"] = records, sources
            else:
                bout.pop("records", None)
                bout.pop("recordSources", None)
            if any(checks):
                bout["recordChecks"] = checks
            else:
                bout.pop("recordChecks", None)
    return counts


def fill_all(events: list, user_agent: str, checked_at: str, overall_path: Path = OVERALL) -> dict:
    befn = befn_records(json.loads(overall_path.read_text(encoding="utf-8")))
    cache = {}

    def fetch(url):
        if url not in cache:
            cache[url] = get_json(url, user_agent)
        return cache[url]

    total = {"filled": 0, "cleared": 0, "kept": 0}
    for event in events:
        for k, v in fill_event(event, befn, fetch, checked_at).items():
            total[k] += v
    return total
