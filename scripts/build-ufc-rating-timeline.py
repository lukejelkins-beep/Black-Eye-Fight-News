#!/usr/bin/env python3
"""Each UFC fighter's BEFN rating after every UFC fight, for the rating-history chart on profiles (owner, 29 Nov 2026).

For every UFC event date D in the stats build, a full point-in-time build that sees only fights before D + 1 day gives
every fighter's career rating as it stood after that night; the rating of each fighter who fought on D is kept. All
points use today's model, so a fighter's history is consistent with their rating now; after a model change, run it again
from the start.

Writes data/ufc-stats/rating-timeline.json:
  {"schema": 1, "asOf": ..., "model": ..., "fighters": {slug: [[date, rating, measured fights, rated], ...]}}
rating is the headline rating (1500 = the pool's average); build-ufc-stats.py turns it into the 0-100 score the site
shows and adds each fighter's points and peak to their file. rated is 1 once the fighter had the 3 measured fights a
rating needs (earlier points are provisional and not shown as a peak).

Slow: one build per event date (about 12 s each). It runs WORKERS builds at once.
  python3 scripts/build-ufc-rating-timeline.py                    # every event date (about 50 min with 3 workers)
  python3 scripts/build-ufc-rating-timeline.py --since 2026-11-01 # add newer events to the existing file (monthly)
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/ufc-stats/rating-timeline.json"
FIGHTERS = ROOT / "data/ufc-stats/fighters"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def event_fighters() -> dict:
    """date -> set of slugs who had a UFC fight that day, from the current fighter files."""
    out = {}
    for p in FIGHTERS.glob("*.json"):
        d = json.loads(p.read_text(encoding="utf-8"))
        for f in d.get("fights") or []:
            day = str(f.get("date") or "")[:10]
            if day:
                out.setdefault(day, set()).add(d["slug"])
    return out


_mods = {}


def snapshot(args):
    """Ratings the day after `day` for the fighters who fought on it (runs in a worker process)."""
    day, slugs = args
    if not _mods:
        sys.path.insert(0, str(ROOT / "scripts"))
        _mods["study"] = load("consistency", ROOT / "scripts/ufc-rating-consistency-study.py")
        _mods["build"] = load("ufc_build", ROOT / "scripts/build-ufc-stats.py")
    cut = dt.date.fromisoformat(day) + dt.timedelta(days=1)
    fighters, _win, _ff = _mods["study"].build_at(_mods["build"], cut)
    rows = {}
    for s in slugs:
        v = fighters.get(s)
        if v and v.get("rating") is not None:
            rows[s] = [day, round(v["rating"], 2), v.get("statFights", 0), 1 if v.get("eligible") else 0]
    return day, rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", help="only event dates on or after this (YYYY-MM-DD); keeps earlier points from the file")
    ap.add_argument("--workers", type=int, default=3)
    a = ap.parse_args()
    sys.path.insert(0, str(ROOT / "scripts"))
    model = load("ufc_ratings", ROOT / "scripts/ufc_ratings.py").MODEL
    as_of = json.loads((ROOT / "data/ufc-stats/index.json").read_text(encoding="utf-8"))["asOf"]
    events = event_fighters()
    keep = {}
    if a.since and OUT.exists():
        old = json.loads(OUT.read_text(encoding="utf-8"))
        if old.get("model") != model:
            sys.exit(f"model changed ({old.get('model')} -> {model}): run again without --since")
        keep = {s: [p for p in pts if p[0] < a.since] for s, pts in old.get("fighters", {}).items()}
    days = sorted(d for d in events if not a.since or d >= a.since)
    print(f"{len(days)} event dates, {a.workers} workers", file=sys.stderr, flush=True)
    series = {s: list(pts) for s, pts in keep.items()}
    with ProcessPoolExecutor(max_workers=a.workers) as pool:
        for i, (day, rows) in enumerate(pool.map(snapshot, [(d, sorted(events[d])) for d in days]), 1):
            for s, row in rows.items():
                series.setdefault(s, []).append(row)
            if i % 25 == 0 or i == len(days):
                print(f"  {i}/{len(days)} {day}", file=sys.stderr, flush=True)
    series = {s: sorted(p) for s, p in sorted(series.items()) if p}
    OUT.write_text(json.dumps({"schema": 1, "asOf": as_of, "model": model, "fighters": series},
                              separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(series)} fighters, {sum(map(len, series.values()))} points -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
