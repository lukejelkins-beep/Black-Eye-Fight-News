#!/usr/bin/env python3
"""Point-in-time BEFN career ratings, for the "change over 12 / 24 / 36 months" boards (rule 4 of the scoring rule book,
owner 28 Nov 2026). Each snapshot is a full stats build that only sees fights before its date, so a change compares the
one tested rating with itself.

Writes data/ufc-stats/rating-history.json: {"schema": 1, "asOf": ..., "snapshots": {date: {slug: [rating, measured
fights, pool]}}}. build-ufc-stats.py reads it. Slow (one full build per snapshot, about a minute each): run it after a
model change, and monthly so the 12 / 24 / 36-month dates stay within 45 days of a snapshot.

  python3 scripts/build-ufc-rating-history.py                     # snapshots 12, 24 and 36 months before the stats date
  python3 scripts/build-ufc-rating-history.py --from-study /tmp/ufc-consistency/change.json   # reuse a study's builds
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/ufc-stats/rating-history.json"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def compact(fighters: dict) -> dict:
    return {s: [round(v["rating"], 2) if v.get("rating") is not None else None, v.get("statFights", 0), v.get("pool")]
            for s, v in sorted(fighters.items())}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from-study", help="change.json written by scripts/ufc-rating-consistency-study.py")
    a = ap.parse_args()
    as_of = json.loads((ROOT / "data/ufc-stats/index.json").read_text())["asOf"]
    snaps = {}
    if a.from_study:
        study = json.loads(Path(a.from_study).read_text())
        for key in ("m12", "m24", "m36"):
            snaps[study[key]["asOf"]] = compact(study[key]["fighters"])
    else:
        sys.path.insert(0, str(ROOT / "scripts"))
        study = load("consistency", ROOT / "scripts/ufc-rating-consistency-study.py")
        build = load("ufc_build", ROOT / "scripts/build-ufc-stats.py")
        end = dt.date.fromisoformat(as_of)
        for months in (12, 24, 36):
            cut = end - dt.timedelta(days=round(months * 30.44))
            fighters, _win, _ff = study.build_at(build, cut)
            snaps[cut.isoformat()] = compact(fighters)
            print("snapshot", cut, len(fighters), file=sys.stderr, flush=True)
    OUT.write_text(json.dumps({"schema": 1, "asOf": as_of, "snapshots": snaps}, separators=(",", ":")) + "\n")
    print(f"{len(snaps)} snapshots -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
