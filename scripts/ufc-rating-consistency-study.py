#!/usr/bin/env python3
"""Rating consistency study (owner, 28 Nov 2026: "I want a really consistent approach to scoring that is reasonable and
always data driven"). Offline and read-only; nothing on the site changes.

Same protocol as scripts/ufc-rating-evaluate.py: quarterly point-in-time builds from 2023-10-01 (each build sees only
fights before its cut), every decided UFC bout in the following quarter scored, the logistic slope k fitted on earlier
quarters only, tested from 2024-01-01. Three questions:

  1. Window ratings. Do the 12 / 24 / 36-month and last-5 ratings (rebuilt from only the fights in the window) predict
     the next fight as well as the career rating, and how many bouts can they score at all?
  2. Minimum fights. How well does the career rating predict when the less experienced fighter has 1-2, 3-4 or 5+
     measured UFC fights? This is the evidence for one minimum used everywhere.
  3. Rating change. Each fighter's career rating now and 12, 24 and 36 months ago, from the same engine, for a
     "who is rising" board that includes everyone who fought.

  python3 scripts/ufc-rating-consistency-study.py          # about 10 minutes; writes /tmp/ufc-consistency/
"""
from __future__ import annotations

import datetime as dt
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path("/tmp/ufc-consistency")
WINDOWS = ("career", "last5", "l12", "l24", "l36")


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def build_at(build, cut, before=True):
    """Every fighter's career rating, measured fights and pool, plus each window board's score, as of cut."""
    with tempfile.TemporaryDirectory() as tmp:
        build.build(cut, Path(tmp), None, True, before=cut if before else None)
        out = {}
        for p in (Path(tmp) / "fighters").glob("*.json"):
            d = json.loads(p.read_text(encoding="utf-8"))
            r = d.get("ratings") or {}
            if not (r.get("eligible") or r.get("provisional")):
                continue
            out[d["slug"]] = {"name": d["name"], "rating": r.get("overallRating"), "eligible": bool(r.get("eligible")),
                              "statFights": (r.get("sample") or {}).get("statFights", 0), "pool": r.get("pool"),
                              "division": d.get("divisionSlug"), "rank": r.get("overallRank")}
        lb = json.loads((Path(tmp) / "leaderboards.json").read_text(encoding="utf-8"))
        ff = [dict(zip(lb["fighterFields"], x)) for x in lb["fighters"]]
        rf = lb["ratingFields"]
        win = {}
        for w, rows in (lb.get("ratingWindows") or {}).items():
            for row in rows:
                rec = dict(zip(rf, row))
                win.setdefault(w, {})[ff[rec["fighter"]]["slug"]] = rec["overall"]
        win["career"] = {s: v["rating"] for s, v in out.items() if v["eligible"] and v["rating"] is not None}
        return out, win, ff


def main():
    sys.path.insert(0, str(ROOT / "scripts"))
    ev = load("ufc_eval", ROOT / "scripts/ufc-rating-evaluate.py")
    build = load("ufc_build", ROOT / "scripts/build-ufc-stats.py")
    end = dt.date.fromisoformat(json.loads((ROOT / "data/ufc-stats/index.json").read_text())["asOf"])
    captured = {}
    real_rb = build.results_bouts
    build.results_bouts = lambda pf: captured.setdefault("b", real_rb(pf))
    saved = build.ACTIVE_MONTHS
    build.ACTIVE_MONTHS = 10 ** 4
    with tempfile.TemporaryDirectory() as tmp:
        build.build(end, Path(tmp), None, True)
    build.ACTIVE_MONTHS = saved
    build.results_bouts = real_rb
    bouts = sorted(captured["b"], key=lambda b: (b["date"], str(b["boutId"])))
    OUT.mkdir(exist_ok=True)

    cuts = ev.quarter_starts(ev.FIRST_CUT, end - dt.timedelta(days=45))
    rows = []
    for i, cut in enumerate(cuts):
        stop = cuts[i + 1] if i + 1 < len(cuts) else end + dt.timedelta(days=1)
        fighters, win, _ = build_at(build, cut)
        for b in bouts:
            if not (cut.isoformat() <= b["date"] < stop.isoformat()) or b["outcome"] not in ("W", "L"):
                continue
            x, z = fighters.get(b["a"]), fighters.get(b["b"])
            row = {"id": str(b["boutId"]), "fold": i, "date": b["date"], "y": 1 if b["outcome"] == "W" else 0,
                   "minFights": min(x["statFights"], z["statFights"]) if x and z else None,
                   "pool": x["pool"] if x else None}
            if x and z and x["rating"] is not None and z["rating"] is not None:
                row["any"] = x["rating"] - z["rating"]            # provisional ratings included
            for w in WINDOWS:
                a, c = win.get(w, {}).get(b["a"]), win.get(w, {}).get(b["b"])
                if a is not None and c is not None:
                    row[w] = a - c
            rows.append(row)
        print("cut", cut, len(rows), file=sys.stderr, flush=True)
    (OUT / "bouts.json").write_text(json.dumps(rows))

    # Point-in-time ratings now and 12 / 24 / 36 months ago (the change board).
    change = {}
    for label, months in (("now", 0), ("m12", 12), ("m24", 24), ("m36", 36)):
        cut = end if months == 0 else end - dt.timedelta(days=round(months * 30.44))
        fighters, win, _ = build_at(build, cut, before=months != 0)
        change[label] = {"asOf": cut.isoformat(), "fighters": fighters,
                         "windows": {w: win.get(w, {}) for w in WINDOWS if w != "career"} if months == 0 else {}}
        print("snapshot", label, cut, len(fighters), file=sys.stderr, flush=True)
    (OUT / "change.json").write_text(json.dumps(change))
    report(ev, rows)


def report(ev, rows):
    test = [r for r in rows if r["date"] >= "2024-01-01"]

    def walk(key, keep=lambda r: True):
        ps, ys = [], []
        folds = sorted({r["fold"] for r in rows})
        for f in folds:
            train = [r for r in rows if r["fold"] < f and key in r and keep(r)]
            if len(train) < 100:
                continue
            k = ev.fit_k([r[key] for r in train], [r["y"] for r in train])
            for r in rows:
                if r["fold"] == f and r["date"] >= "2024-01-01" and key in r and keep(r):
                    ps.append((r["id"], ev.logistic(k * r[key]), r["y"]))
        return ps

    lines = [f"Test bouts from 2024: {len(test)} decided UFC bouts.\n",
             "## 1. Window ratings against the career rating, on the bouts both can score\n",
             "| Rating | Bouts it can score (of all) | On those bouts: career Brier | window Brier | gain vs career (95% interval) |",
             "|---|---:|---:|---:|---|"]
    career = {i: (p, y) for i, p, y in walk("career")}
    for w in ("last5", "l12", "l24", "l36"):
        mine = {i: (p, y) for i, p, y in walk(w)}
        common = sorted(set(mine) & set(career))
        if len(common) < 30:
            lines.append(f"| {w} | {len(mine)} of {len(test)} | | | too few bouts |")
            continue
        pa, pb, ys = [mine[i][0] for i in common], [career[i][0] for i in common], [mine[i][1] for i in common]
        sa, sb = ev.score(pa, ys), ev.score(pb, ys)
        g = ev.bootstrap(pa, pb, ys)
        lines.append(f"| {w} | {len(mine)} of {len(test)} | {sb['brier']:.4f} | {sa['brier']:.4f} | {g[0]:+.4f} ({g[1]:+.4f} to {g[2]:+.4f}) |")
    s = ev.score([p for p, _ in career.values()], [y for _, y in career.values()])
    lines.append(f"\nCareer rating on every bout it can score: {len(career)} of {len(test)}, accuracy {100 * s['acc']:.1f}%, Brier {s['brier']:.4f}.\n")

    lines += ["## 2. The career rating by the experience of the less experienced fighter\n",
              "Provisional ratings (1-2 measured fights) included, so every band uses the same engine.\n",
              "| Less experienced fighter's measured UFC fights | Bouts | Accuracy | Brier | Coin flip 0.2500 |", "|---|---:|---:|---:|---|"]
    allp = {i: (p, y) for i, p, y in walk("any")}
    for lo, hi, label in ((1, 2, "1-2"), (3, 4, "3-4"), (5, 999, "5 or more")):
        ids = [r["id"] for r in test if r.get("minFights") is not None and lo <= r["minFights"] <= hi and r["id"] in allp]
        if not ids:
            continue
        sc = ev.score([allp[i][0] for i in ids], [allp[i][1] for i in ids])
        lines.append(f"| {label} | {len(ids)} | {100 * sc['acc']:.1f}% | {sc['brier']:.4f} | {'better' if sc['brier'] < .25 else 'no better'} |")
    (OUT / "report.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "report":
        ev = load("ufc_eval", ROOT / "scripts/ufc-rating-evaluate.py")
        report(ev, json.loads((OUT / "bouts.json").read_text()))
    else:
        main()
