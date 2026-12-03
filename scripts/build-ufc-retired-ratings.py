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
HIGHS = ROOT / "data/ufc-career-highs.json"
FIGHTERS = ROOT / "data/ufc-stats/fighters"
CHECKPOINT = ROOT / ".cache/ufc-retired-ratings-checkpoint.json"
DEPARTED = ROOT / "data/ufc-stats/departed"
# Checkpoint scope: every fighter (not only retired ones), with skill leaders per snapshot (1 Dec 2026).
SCOPE = "everyone-skills"
POINT_FIELDS = ["date", "rating", "eligible", "score", "striking", "grappling", "wrestling", "results", "statFights",
                "rank", "rankOf", "pool"]
# Time-relative parts of a rating that mean nothing once the fighter has left: the move over the last 12/24/36 months.
DROP_FROM_LAST = ("change",)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def fight_days() -> tuple[dict, set]:
    """date -> slugs who fought that day (every UFC fighter since 2000: active profiles and departed ones), and the
    set of departed (retired) slugs. Career highs are kept for everyone (owner, 1 Dec 2026: career-high boards); the
    full rating after the last fight only for retired fighters, whose profiles show it."""
    out, retired = {}, set()
    for folder, is_retired in ((DEPARTED, True), (FIGHTERS, False)):
        for p in sorted(folder.glob("*.json")):
            d = json.loads(p.read_text(encoding="utf-8"))
            if is_retired:
                retired.add(d["slug"])
            for f in d.get("fights") or []:
                day = str(f.get("date") or "")[:10]
                if day >= "2000-11-17":
                    out.setdefault(day, set()).add(d["slug"])
    return out, retired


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


_build = {}


def history_build():
    """The statistics build, set up to rate from every UFC fight since 2000 (history included) and to skip the files
    a snapshot does not need. Only this process's copy of the module is changed."""
    if not _build:
        sys.path.insert(0, str(ROOT / "scripts"))
        b = load("ufc_build_history", ROOT / "scripts/build-ufc-stats.py")
        # A certified result-only fight that the UFC history matched (its rounds are filled from it, roundsSource) is
        # that history fight, so it counts here like the others (3 Dec 2026: Ronda Rousey's losses to Holly Holm and
        # Amanda Nunes); one the history does not hold stays out.
        b.is_rated = lambda f: not (f.get("resultSource") == "certified-register" and f.get("outcome") != "NC"
                                    and not f.get("roundsSource"))
        b.unmeasured = lambda f: f
        b.write_departed_profiles = lambda *a, **k: 0
        _build["b"] = b
    return _build["b"]


SKILL_KEYS = ("striking", "grappling", "wrestling", "results")


def skill_score(r: dict, key: str):
    part = (r.get("results") if key == "results" else (r.get("skills") or {}).get(key)) or {}
    v = part.get("score", part.get("percentile" if key == "results" else "roster"))
    return v if isinstance(v, (int, float)) else None


def skill_leaders(folder: Path) -> dict:
    """(pool, skill) -> the slugs with the best score among the established (eligible) fighters of that pool in this
    snapshot. Ties all lead. For "fights as BEFN's #1" in each skill (owner, 1 Dec 2026)."""
    best: dict = {}
    for p in folder.glob("*.json"):
        r = json.loads(p.read_text(encoding="utf-8")).get("ratings") or {}
        if not r.get("eligible"):
            continue
        for k in SKILL_KEYS:
            v = skill_score(r, k)
            if v is None:
                continue
            key = (r.get("pool") or "men", k)
            cur = best.get(key)
            if cur is None or v > cur[0]:
                best[key] = (v, {p.stem})
            elif v == cur[0]:
                cur[1].add(p.stem)
    return {k: v[1] for k, v in best.items()}


def snapshot(args):
    """Ratings the day after `day` for the retired fighters who fought on it (runs in a worker process)."""
    day, slugs, retired = args
    b = history_build()
    cut = dt.date.fromisoformat(day) + dt.timedelta(days=1)
    rows = {}
    with tempfile.TemporaryDirectory() as tmp:
        b.build(cut, Path(tmp), None, True, before=cut)
        tops = skill_leaders(Path(tmp) / "fighters")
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
            rows[s] = {"point": point}
            led = [k for k in SKILL_KEYS if s in tops.get((r.get("pool") or "men", k), ())]
            if led:
                rows[s]["top"] = led
            if s in retired:
                rows[s]["rating"] = {k: v for k, v in r.items() if k not in DROP_FROM_LAST}
    return day, rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--limit", type=int, default=0, help="only the first N event dates (a quick check)")
    a = ap.parse_args()
    sys.path.insert(0, str(ROOT / "scripts"))
    ratings_mod = load("ufc_ratings", ROOT / "scripts/ufc_ratings.py")
    model = ratings_mod.MODEL
    days, retired = fight_days()
    order = sorted(days)[: a.limit or None]
    done = {}
    if CHECKPOINT.exists():
        saved = json.loads(CHECKPOINT.read_text(encoding="utf-8"))
        # A checkpoint is reused only for the same model and the same scope (every fighter since 1 Dec 2026; an older
        # retired-only checkpoint lacks the active fighters' points).
        if saved.get("model") == model and saved.get("scope") == SCOPE:
            done = saved.get("days", {})
    todo = [d for d in order if d not in done]
    print(f"{len(order)} event dates, {len(todo)} to build, {a.workers} workers", file=sys.stderr, flush=True)
    CHECKPOINT.parent.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(max_workers=a.workers) as pool:
        for i, (day, rows) in enumerate(pool.map(snapshot, [(d, sorted(days[d]), retired & days[d]) for d in todo]), 1):
            done[day] = rows
            if i % 20 == 0 or i == len(todo):
                CHECKPOINT.write_text(json.dumps({"model": model, "scope": SCOPE, "days": done}), encoding="utf-8")
                print(f"  {i}/{len(todo)} {day}", file=sys.stderr, flush=True)
    fighters, everyone, led = {}, {}, {}
    for day in sorted(done):
        for slug, row in done[day].items():
            everyone.setdefault(slug, []).append(row["point"])
            if row.get("top"):
                led.setdefault(slug, []).append((day, row["top"]))
            if slug in retired:
                f = fighters.setdefault(slug, {"points": [], "last": None})
                f["points"].append(row["point"])
                f["last"] = row.get("rating")   # days run in order: the last one kept is after the last fight
    highs = {s: h for s, pts in sorted(everyone.items()) if (h := career_highs(pts, ratings_mod.win_chance, led.get(s)))}
    HIGHS.write_text(json.dumps({"schema": 1, "model": model, "from": "2000-11-17",
                                 "note": "Best value while rated after any UFC fight since UFC 28, worked out today's way "
                                         "from every UFC fight since 2000; percentiles and ranks against the fighters "
                                         "active at the time. [value, date]; rank is [rank, rated then, date].",
                                 "fighters": highs}, separators=(",", ":")) + "\n", encoding="utf-8")
    OUT.write_text(json.dumps({"schema": 1, "model": model, "from": "2000-11-17", "pointFields": POINT_FIELDS,
                               "fighters": dict(sorted(fighters.items()))}, separators=(",", ":")) + "\n", encoding="utf-8")
    rated = sum(1 for f in fighters.values() if any(p[2] for p in f["points"]))
    print(f"{len(fighters)} retired fighters with a rating point, {rated} established at some point -> "
          f"{OUT.relative_to(ROOT)}; career highs for {len(highs)} fighters -> {HIGHS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
