#!/usr/bin/env python3
"""BEFN ratings for UFC fighters who have left the UFC, as they stood after each of their UFC fights (owner, 30 Nov
2026: "create befn, striking, grappling etc ratings for all retired fighters and give them the career highs").

For every UFC event date D on which a retired fighter fought (since UFC 28, 17 Nov 2000), one point-in-time statistics
build sees only fights before D + 1 day, rates the fighters active at that time (UFC fight in the 36 months before), and
the rating of each retired fighter who fought on D is kept. This is the same method as the active fighters' rating
timeline (scripts/build-ufc-rating-timeline.py), with one difference: the UFC history since 2000
(data/ufc-history-fights.json) counts here, results and rounds both, because most retired careers are only in that
history. The published active ratings never read it and do not change; this script writes only
data/ufc-retired-ratings.json, which the statistics build puts on the retired fighters' profiles.

So each point is "how BEFN rates this fighter today's way, as of that night": the BEFN score out of 100 (50 = an
average established fighter), the striking, grappling and wrestling skills and the results rating as percentiles
against the UFC fighters active then, the rank among them, and the measured fights behind it. Ages and pre-UFC records
are known only for today's roster, so retired fighters get neither adjustment (the rating's own rule for unknown data).

Writes data/ufc-retired-ratings.json:
  {"schema": 1, "model": ..., "from": "2000-11-17", "pointFields": [...],
   "fighters": {slug: {"points": [[...], ...], "last": <the full rating after the fighter's last UFC fight>}}}

Slow: one build per event date (about 13 s each, 683 dates). Runs WORKERS builds at once and keeps a checkpoint, so
an interrupted run resumes:  python3 scripts/build-ufc-retired-ratings.py [--workers 3]
Run it again after a model change or when the history changes (a new retired fighter, a corrected fight).
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/ufc-retired-ratings.json"
CHECKPOINT = ROOT / ".cache/ufc-retired-ratings-checkpoint.json"
DEPARTED = ROOT / "data/ufc-stats/departed"
POINT_FIELDS = ["date", "rating", "eligible", "score", "striking", "grappling", "wrestling", "results", "statFights",
                "rank", "rankOf", "pool"]
# Time-relative parts of a rating that mean nothing once the fighter has left: the move over the last 12/24/36 months.
DROP_FROM_LAST = ("change",)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def retired_fight_days() -> dict:
    """date -> retired slugs who fought that day, from the departed profiles the statistics build wrote."""
    out = {}
    for p in sorted(DEPARTED.glob("*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        for f in d.get("fights") or []:
            day = str(f.get("date") or "")[:10]
            if day:
                out.setdefault(day, set()).add(d["slug"])
    return out


_build = {}


def history_build():
    """The statistics build, set up to rate from every UFC fight since 2000 (history included) and to skip the files
    a snapshot does not need. Only this process's copy of the module is changed."""
    if not _build:
        sys.path.insert(0, str(ROOT / "scripts"))
        b = load("ufc_build_history", ROOT / "scripts/build-ufc-stats.py")
        b.is_rated = lambda f: not (f.get("resultSource") == "certified-register" and f.get("outcome") != "NC")
        b.unmeasured = lambda f: f
        b.write_departed_profiles = lambda *a, **k: 0
        _build["b"] = b
    return _build["b"]


def snapshot(args):
    """Ratings the day after `day` for the retired fighters who fought on it (runs in a worker process)."""
    day, slugs = args
    b = history_build()
    cut = dt.date.fromisoformat(day) + dt.timedelta(days=1)
    rows = {}
    with tempfile.TemporaryDirectory() as tmp:
        b.build(cut, Path(tmp), None, True, before=cut)
        for s in slugs:
            p = Path(tmp) / "fighters" / f"{s}.json"
            if not p.exists():
                continue
            r = json.loads(p.read_text(encoding="utf-8")).get("ratings")
            if not r or r.get("overallRating") is None:
                continue
            skills = r.get("skills") or {}
            point = [day, round(r["overallRating"], 2), 1 if r.get("eligible") else 0, r.get("overall"),
                     *[(skills.get(k) or {}).get("score", (skills.get(k) or {}).get("roster")) for k in ("striking", "grappling", "wrestling")],
                     (r.get("results") or {}).get("score", (r.get("results") or {}).get("percentile")),
                     (r.get("sample") or {}).get("statFights"), r.get("overallRank"), r.get("rankOf"), r.get("pool")]
            rows[s] = {"point": point, "rating": {k: v for k, v in r.items() if k not in DROP_FROM_LAST}}
    return day, rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--limit", type=int, default=0, help="only the first N event dates (a quick check)")
    a = ap.parse_args()
    sys.path.insert(0, str(ROOT / "scripts"))
    model = load("ufc_ratings", ROOT / "scripts/ufc_ratings.py").MODEL
    days = retired_fight_days()
    order = sorted(days)[: a.limit or None]
    done = {}
    if CHECKPOINT.exists():
        saved = json.loads(CHECKPOINT.read_text(encoding="utf-8"))
        if saved.get("model") == model:
            done = saved.get("days", {})
    todo = [d for d in order if d not in done]
    print(f"{len(order)} event dates, {len(todo)} to build, {a.workers} workers", file=sys.stderr, flush=True)
    CHECKPOINT.parent.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(max_workers=a.workers) as pool:
        for i, (day, rows) in enumerate(pool.map(snapshot, [(d, sorted(days[d])) for d in todo]), 1):
            done[day] = rows
            if i % 20 == 0 or i == len(todo):
                CHECKPOINT.write_text(json.dumps({"model": model, "days": done}), encoding="utf-8")
                print(f"  {i}/{len(todo)} {day}", file=sys.stderr, flush=True)
    fighters = {}
    for day in sorted(done):
        for slug, row in done[day].items():
            f = fighters.setdefault(slug, {"points": [], "last": None})
            f["points"].append(row["point"])
            f["last"] = row["rating"]   # days run in order: the last one kept is after the fighter's last fight
    OUT.write_text(json.dumps({"schema": 1, "model": model, "from": "2000-11-17", "pointFields": POINT_FIELDS,
                               "fighters": dict(sorted(fighters.items()))}, separators=(",", ":")) + "\n", encoding="utf-8")
    rated = sum(1 for f in fighters.values() if any(p[2] for p in f["points"]))
    print(f"{len(fighters)} retired fighters with a rating point, {rated} established at some point -> "
          f"{OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
