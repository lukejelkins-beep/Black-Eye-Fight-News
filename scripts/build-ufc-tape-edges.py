#!/usr/bin/env python3
"""Build data/ufc-tape-edges.json: how often the older fighter, and the fighter with the longer reach, has won a UFC bout,
by the size of the gap.

Owner request (14 Dec 2026): "how often the person who is x amount of years older/younger and/or has x amount more reach
wins", shown on the tale of the tape of fight cards, from data we already use.

Source: the free UFCStats.com export (Greco1899/scrape_ufc_stats CSVs), the same files the tale of the tape and the UFC
history builders read: ufc_fight_results.csv (who won), ufc_event_details.csv (the date) and ufc_fighter_tott.csv
(birth date and reach). No key, no quota, no paid worker.

Rules
  * Only bouts with a winner count. Draws and no contests are left out.
  * A fighter is matched on the folded name. A name the export lists more than once is ambiguous and that bout is
    left out, never guessed.
  * Age gap: the exact gap between the two birth dates in years (days / 365.25), in two-year buckets, 10+ last.
    Same birth date: left out. Missing birth date: left out of the age table.
  * Age pairs (owner, 14 Dec 2026: "include info about the age of the respective fighters"): each bout also counts
    under the two fighters' whole ages on the night, [older, younger, older won, bouts], so the page can look up
    matchups like the one on the card (each age within a year). Bouts without an event date are left out of it.
  * Reach gap: whole inches from the listed reach, in two-inch buckets, 7+ last. Level reach is counted but has no
    favourite. Missing reach: left out of the reach table. UFCStats lists today's reach, which does not change in an
    adult's career, so it stands for reach on fight night.
  * Output is deterministic (sorted, no timestamps) so an unchanged export is a no-op.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import json
import re
import sys
import unicodedata
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "ufc-tape-edges.json"
BASE = "https://raw.githubusercontent.com/Greco1899/scrape_ufc_stats/main/"
FILES = ("ufc_fight_results.csv", "ufc_event_details.csv", "ufc_fighter_tott.csv")
SOURCE_LABEL = "UFCStats.com via the Greco1899/scrape_ufc_stats CSV export"

# [min, max) in years and inches; None = open ended. The page uses the same edges (assets/snapshot-b.js).
AGE_BUCKETS = [(0, 2), (2, 4), (4, 6), (6, 8), (8, 10), (10, None)]
REACH_BUCKETS = [(1, 3), (3, 5), (5, 7), (7, None)]


def fold(name) -> str:
    text = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", text)


def parse_reach(text):
    m = re.fullmatch(r"\s*(\d{2,3})\"?\s*", str(text or ""))
    if not m:
        return None
    inches = int(m.group(1))
    return inches if 50 <= inches <= 95 else None


def parse_day(text, fmts=("%b %d, %Y", "%B %d, %Y")):
    for fmt in fmts:
        try:
            return dt.datetime.strptime(str(text or "").strip(), fmt).date()
        except ValueError:
            continue
    return None


def index_fighters(tott_text: str) -> dict:
    """folded name -> {'born': date|None, 'reach': int|None}, or None when the name is listed more than once."""
    rows = defaultdict(list)
    for r in csv.DictReader(io.StringIO(tott_text)):
        key = fold(r.get("FIGHTER"))
        if key:
            rows[key].append(r)
    out = {}
    for key, rs in rows.items():
        if len(rs) != 1:
            out[key] = None
            continue
        born = parse_day(rs[0].get("DOB"))
        out[key] = {"born": born if born and 1940 <= born.year <= 2010 else None, "reach": parse_reach(rs[0].get("REACH"))}
    return out


def whole_age(born: dt.date, day: dt.date) -> int:
    return day.year - born.year - ((day.month, day.day) < (born.month, born.day))


def bucket_of(gap: float, buckets) -> int | None:
    for i, (lo, hi) in enumerate(buckets):
        if gap >= lo and (hi is None or gap < hi):
            return i
    return None


def build(results_text: str, events_text: str, tott_text: str) -> dict:
    dates = {}
    for r in csv.DictReader(io.StringIO(events_text)):
        d = parse_day(r.get("DATE"), ("%B %d, %Y", "%b %d, %Y"))
        if d:
            dates[str(r.get("EVENT") or "").strip()] = d
    people = index_fighters(tott_text)
    age = [[0, 0] for _ in AGE_BUCKETS]      # [older won, bouts]
    pairs = defaultdict(lambda: [0, 0])      # (older age, younger age) -> [older won, bouts]
    reach = [[0, 0] for _ in REACH_BUCKETS]  # [longer reach won, bouts]
    skipped = {"noWinner": 0, "ambiguousName": 0, "unknownName": 0}
    counted = {"age": 0, "reach": 0, "levelReach": 0}
    days = []
    for r in csv.DictReader(io.StringIO(results_text)):
        outcome = str(r.get("OUTCOME") or "").strip()
        if outcome not in ("W/L", "L/W"):
            skipped["noWinner"] += 1
            continue
        parts = [p.strip() for p in str(r.get("BOUT") or "").split(" vs. ")]
        if len(parts) != 2:
            skipped["unknownName"] += 1
            continue
        a, b = (people.get(fold(p), False) for p in parts)
        if a is None or b is None:
            skipped["ambiguousName"] += 1
            continue
        if a is False or b is False:
            skipped["unknownName"] += 1
            continue
        a_won = outcome == "W/L"
        used = False
        if a["born"] and b["born"] and a["born"] != b["born"]:
            gap = (b["born"] - a["born"]).days / 365.25        # > 0: a is older
            older_won = a_won if gap > 0 else not a_won
            i = bucket_of(abs(gap), AGE_BUCKETS)
            if i is not None:
                age[i][0] += older_won
                age[i][1] += 1
                counted["age"] += 1
                used = True
            night = dates.get(str(r.get("EVENT") or "").strip())
            if night:
                ages = sorted((whole_age(a["born"], night), whole_age(b["born"], night)), reverse=True)
                if 16 <= ages[1] and ages[0] <= 60:
                    pairs[tuple(ages)][0] += older_won
                    pairs[tuple(ages)][1] += 1
        if a["reach"] and b["reach"]:
            gap = a["reach"] - b["reach"]
            if gap == 0:
                counted["levelReach"] += 1
            else:
                longer_won = a_won if gap > 0 else not a_won
                i = bucket_of(abs(gap), REACH_BUCKETS)
                reach[i][0] += longer_won
                reach[i][1] += 1
                counted["reach"] += 1
            used = True
        d = dates.get(str(r.get("EVENT") or "").strip())
        if used and d:
            days.append(d)
    table = lambda buckets, rows: [{"min": lo, "max": hi, "won": w, "bouts": n} for (lo, hi), (w, n) in zip(buckets, rows)]
    return {
        "schema": 1,
        "source": SOURCE_LABEL,
        "note": ("Finished UFC bouts with a winner. age: how often the older fighter won, by the gap between birth dates "
                 "in years; agePairs: [older age, younger age, older won, bouts] by whole ages on the night; reach: how often the fighter with the longer listed reach won, by the gap in inches. "
                 "min is inclusive, max exclusive, null open ended. Ambiguous names and missing values are left out."),
        "from": min(days).isoformat() if days else None,
        "to": max(days).isoformat() if days else None,
        "age": table(AGE_BUCKETS, age),
        "agePairs": [[o, y, w, n] for (o, y), (w, n) in sorted(pairs.items())],
        "reach": table(REACH_BUCKETS, reach),
        "counted": counted,
        "skipped": skipped,
    }


def guard_problem(before: dict, out: dict) -> str | None:
    """Never replace a good table with one from a truncated export: refuse a fall of more than 10% in counted bouts."""
    for k in ("age", "reach"):
        old = (before.get("counted") or {}).get(k) or 0
        new = out["counted"][k]
        if old and new < old * 0.9:
            return f"{k} bouts fell from {old} to {new}"
    return None


def read(source: str | None, name: str) -> str:
    if source:
        return (Path(source) / name).read_text(encoding="utf-8")
    with urllib.request.urlopen(BASE + name, timeout=60) as r:
        return r.read().decode("utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--dir", help="folder holding the three Greco CSVs (default: download)")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()
    out = build(*(read(args.dir, f) for f in FILES))
    path = Path(args.out)
    if path.exists():
        problem = guard_problem(json.loads(path.read_text()), out)
        if problem:
            print(f"refusing to write, previous table kept: {problem}")
            return 3
    body = json.dumps(out, indent=1, sort_keys=True) + "\n"
    if not path.exists() or path.read_text() != body:
        path.write_text(body)
    c = out["counted"]
    print(f"age: {c['age']} bouts, reach: {c['reach']} bouts (+{c['levelReach']} level), {out['from']} to {out['to']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
