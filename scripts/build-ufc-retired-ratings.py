#!/usr/bin/env python3
"""Replay UFC scores after each fight date from UFC 28 using the saved archive.

Produces the common profile timeline, career highs and the last full rating for departed fighters.
Run a full replay so corrected older bouts cannot leave stale points after their date.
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
HIGHS = ROOT / "data/ufc-career-highs.json"
TIMELINE = ROOT / "data/ufc-stats/rating-timeline.json"
POINT_FIELDS = ["date", "rating", "eligible", "score", "striking", "grappling", "wrestling", "results", "statFights",
                "rank", "rankOf", "pool"]
# Time-relative parts of a rating that mean nothing once the fighter has left: the move over the last 12/24/36 months.
DROP_FROM_LAST = ("change",)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def fight_days(fights: list) -> dict:
    """Event dates and both identified corners, independent of which profiles exist today."""
    days = {}
    for fight in fights:
        slugs = {fight[c]["slug"] for c in ("a", "b") if fight[c].get("slug")}
        days.setdefault(fight["date"], set()).update(slugs)
    return days


def career_highs(points: list, win_chance, tops: list | None = None) -> dict | None:
    """Best value while rated (eligible), with its date: BEFN score (0-100), striking, grappling, wrestling and results
    percentiles, and the best rank with the pool size then. The same rules as the retired profiles' career highs
    (scripts/build-ufc-stats.py, retired_rating_parts)."""
    pts = [dict(zip(POINT_FIELDS, p)) for p in points if p[2]]
    if not pts:
        return None
    out = {}
    for key in ("score", "striking", "grappling", "wrestling", "results"):
        vals = [(win_chance(p["rating"], p.get("pool") or "men") if key == "score" else p.get(key), p["date"]) for p in pts]
        vals = [v for v in vals if isinstance(v[0], (int, float))]
        if vals:
            best = max(vals, key=lambda v: (v[0], v[1]))
            out[key] = [round(best[0], 2), best[1]]
    # Settled skill peaks: each skill's best, counting only fights after which it rested on at least
    # SETTLED_STAT_FIGHTS complete-stat UFC fights. A skill is first rated at 3, and a 3-5 fight start can sit at the
    # top of the roster on a few good nights (McGregor's wrestling 97.9 after 4 fights and 96.5 after 5, before Mendes
    # took him down; owner, 9 Dec 2026: "McGregor wrestling 97?????"). Six keeps the long-career greats' peaks
    # (Khabib, GSP, Jones, Makhachev unchanged). A fighter who never got there keeps the value from their
    # best-evidenced point (most stat fights, latest). For "Who wins?" Peak mode; the plain highs above are unchanged.
    settled = {}
    for key in ("striking", "grappling", "wrestling"):
        vals = [p for p in pts if isinstance(p.get(key), (int, float))]
        if not vals:
            continue
        enough = [p for p in vals if (p.get("statFights") or 0) >= SETTLED_STAT_FIGHTS]
        best = (max(enough, key=lambda p: (p[key], p["date"])) if enough
                else max(vals, key=lambda p: (p.get("statFights") or 0, p["date"])))
        settled[key] = [round(best[key], 2), best["date"]]
    if settled:
        out["settled"] = settled
    ranks = [(p["rank"], p["rankOf"], p["date"]) for p in pts if isinstance(p.get("rank"), int)]
    if ranks:
        out["rank"] = list(min(ranks, key=lambda r: (r[0], r[2])))
    # Time at the top: how many of their UFC fights left them ranked #1 among all rated fighters of their pool
    # (women or men), and the first and last such night. For the record book's "most fights as #1".
    top = [p["date"] for p in pts if p.get("rank") == 1]
    if top:
        out["rankOne"] = [len(top), top[0], top[-1]]
    # The same in each skill: UFC fights after which they had the best striking (etc.) score of all established
    # fighters of their pool. tops: (date, [skills led]) per rated fight. Peak percentiles tie at 99.9; these spread.
    eligible_days = {p["date"] for p in pts}
    for k in SKILL_KEYS:
        led = [d for d, ks in (tops or []) if k in ks and d in eligible_days]
        if led:
            out[k + "One"] = [len(led), led[0], led[-1]]
    # The rating after their last rated fight (score), for the drop from the peak to the end of a career.
    last = pts[-1]
    out["final"] = [round(win_chance(last["rating"], last.get("pool") or "men"), 2), last["date"]]
    out["pool"] = last.get("pool") or "men"
    return out


def prepare_replay(as_of=None):
    sys.path.insert(0, str(ROOT / "scripts"))
    build = load("ufc_build_history", ROOT / "scripts/build-ufc-stats.py")
    fights, skipped = build.prepare_fights(historical=True)
    as_of = as_of or build.latest_event_date()
    return build, [f for f in fights if build.HISTORY_START <= str(f.get("date") or "") <= as_of.isoformat()], skipped


_replay = {}


def init_worker(as_of):
    build, fights, _ = prepare_replay(as_of)
    _replay.update(build=build, fights=fights)


SKILL_KEYS = ("striking", "grappling", "wrestling", "results")
SETTLED_STAT_FIGHTS = 6     # stat fights behind a skill before its best counts as a settled peak


def skill_score(r: dict, key: str):
    part = (r.get("results") if key == "results" else (r.get("skills") or {}).get(key)) or {}
    v = part.get("score", part.get("percentile" if key == "results" else "roster"))
    return v if isinstance(v, (int, float)) else None


def skill_leaders(ratings: dict) -> dict:
    """(pool, skill) -> the slugs with the best score among the established (eligible) fighters of that pool in this
    snapshot. Ties all lead. For "fights as BEFN's #1" in each skill (owner, 1 Dec 2026)."""
    best: dict = {}
    for slug, r in ratings.items():
        if not r.get("eligible"):
            continue
        for k in SKILL_KEYS:
            v = skill_score(r, k)
            if v is None:
                continue
            key = (r.get("pool") or "men", k)
            cur = best.get(key)
            if cur is None or v > cur[0]:
                best[key] = (v, {slug})
            elif v == cur[0]:
                cur[1].add(slug)
    return {k: v[1] for k, v in best.items()}


def snapshot(args):
    """Scores as of just after the event, keeping only participants of that event."""
    day, slugs, departed_last = args
    cut = dt.date.fromisoformat(day) + dt.timedelta(days=1)
    ratings = _replay["build"].build(cut, None, before=cut, historical_fights=_replay["fights"])
    tops = skill_leaders(ratings)
    eligible = {s for s in slugs if ratings.get(s, {}).get("eligible")}
    rows = {}
    for s in slugs:
        r = ratings.get(s)
        if r is None or r["overallRating"] is None:
            continue
        point = [day, r["overallRating"], int(r["eligible"]), r["overall"],
                 *[skill_score(r, k) for k in SKILL_KEYS], r["sample"]["statFights"],
                 r["overallRank"], r["rankOf"], r["pool"]]
        rows[s] = {"point": point}
        led = [k for k in SKILL_KEYS if s in tops.get((r["pool"], k), ())]
        if led:
            rows[s]["top"] = led
        if s in departed_last:
            rows[s]["rating"] = {k: v for k, v in r.items() if k not in DROP_FROM_LAST}
    return day, rows, eligible


def validate_coverage(expected, timeline):
    saved = {(slug, point[0]) for slug, points in timeline.items() for point in points if point[3]}
    missing = sorted(expected - saved)
    extra = sorted(saved - expected)
    if missing or extra:
        raise ValueError(f"Eligible score mismatch: {len(missing)} missing {missing}, "
                         f"{len(extra)} unexpected {extra}")
    return len(saved)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--as-of", type=dt.date.fromisoformat, help="latest included bout date")
    a = ap.parse_args()
    b, fights, skipped = prepare_replay(a.as_of)
    as_of = a.as_of or b.latest_event_date()
    days = fight_days(fights)
    if not days or min(days) != b.HISTORY_START:
        raise SystemExit(f"Missing the first archive event, {b.HISTORY_START}")
    last = {s: day for day in sorted(days) for s in days[day]}
    active_cutoff = as_of - dt.timedelta(days=int(b.ACTIVE_MONTHS * 30.44))
    retired = {s for s, day in last.items() if day < active_cutoff.isoformat()}
    args = [(day, sorted(slugs), {s for s in slugs & retired if last[s] == day})
            for day, slugs in sorted(days.items())]
    print(f"{len(args)} event dates, {len(last)} fighters, {a.workers} workers; "
          f"archive: {skipped['historyAmbiguous']} ambiguous, {skipped['historyUnresolved']} unresolved",
          file=sys.stderr, flush=True)

    everyone, led, final, expected = {}, {}, {}, set()
    with ProcessPoolExecutor(max_workers=a.workers, initializer=init_worker, initargs=(as_of,)) as pool:
        for i, (day, rows, eligible) in enumerate(pool.map(snapshot, args), 1):
            expected.update((s, day) for s in eligible)
            for s, row in rows.items():
                everyone.setdefault(s, []).append(row["point"])
                if row.get("top"):
                    led.setdefault(s, []).append((day, row["top"]))
                if "rating" in row:
                    final[s] = row["rating"]
            if i % 25 == 0 or i == len(args):
                print(f"  {i}/{len(args)} {day}", file=sys.stderr, flush=True)

    everyone = dict(sorted(everyone.items()))
    timeline = {s: [[p[0], p[1], p[8], p[2], p[11]] for p in pts] for s, pts in everyone.items()}
    count = validate_coverage(expected, timeline)
    highs = {s: h for s, pts in everyone.items() if (h := career_highs(pts, b.ufc_ratings.win_chance, led.get(s)))}
    fighters = {s: {"points": pts, "last": final.get(s)} for s, pts in everyone.items() if s in retired}
    metadata = {"schema": 1, "model": b.ufc_ratings.MODEL, "from": b.HISTORY_START}
    outputs = (
        (TIMELINE, {**metadata, "asOf": as_of.isoformat(), "basis": "ufc-archive", "fighters": timeline}),
        (HIGHS, {**metadata, "note": "Best value while rated after any UFC fight since UFC 28. "
                  "Percentiles and ranks use the fighters active at the time. [value, date]; "
                  "rank is [rank, rated then, date].", "fighters": highs}),
        (OUT, {**metadata, "pointFields": POINT_FIELDS, "fighters": fighters}),
    )
    with tempfile.TemporaryDirectory(dir=OUT.parent) as stage:
        for path, doc in outputs:
            (Path(stage) / path.name).write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
        for path, _ in outputs:
            (Path(stage) / path.name).replace(path)
    print(f"{count} eligible scores across {len(highs)} fighters; 0 missing eligible points; "
          f"{len(timeline)} fighters with stored points, {len(fighters)} departed")


if __name__ == "__main__":
    main()
