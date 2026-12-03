#!/usr/bin/env python3
"""Research: should the UFC fights BEFN holds only as certified results or from the UFC history feed the BEFN rating?

Today two kinds of UFC fight are shown on profiles but never rated (scripts/build-ufc-stats.py is_rated, unmeasured):
  - certified result-only wins, losses and draws the main archive lacks (resultSource "certified-register"), e.g.
    Holly Holm v Ronda Rousey, UFC 193;
  - fights added from the UFC history since UFC 28 (resultSource "ufcstats-history"), and rounds filled from it
    into archived fights that had none (roundsSource).
Owner, 3 Dec 2026: "Yes run the test".

Offline and read-only: no provider call, no data file written. Two variants:
  live  as today;
  full  every one of those fights rated (results part and, where it has rounds, the skills).
1. Results part: the Elo expected score for each decided archived bout, predicted only from earlier bouts, scored on
   the SAME bouts in both variants (the ones live rates), on 2016-2023 (where the constants were fitted) and 2024 on.
2. Full rating: both variants built as of today; every rated fighter's BEFN score, rank and pool size compared.
Usage: python3 scripts/ufc-full-history-rating-study.py [report.md]
"""
from __future__ import annotations

import datetime as dt
import importlib.util
import json
import math
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_build():
    sys.path.insert(0, str(ROOT / "scripts"))
    spec = importlib.util.spec_from_file_location("ufc_stats_build", ROOT / "scripts/build-ufc-stats.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def run(build, full: bool, active_all: bool):
    """(results bouts, {slug: fighter file}) for one variant."""
    real = (build.is_rated, build.unmeasured, build.results_bouts, build.ACTIVE_MONTHS)
    captured = {}
    if full:
        build.is_rated = lambda f: True
        build.unmeasured = lambda f: f
    build.results_bouts = lambda pf: captured.setdefault("b", real[2](pf))
    if active_all:
        build.ACTIVE_MONTHS = 10 ** 4
    end = dt.date.fromisoformat(json.loads((ROOT / "data/ufc-stats/index.json").read_text())["asOf"])
    files = {}
    try:
        with tempfile.TemporaryDirectory() as tmp:
            build.build(end, Path(tmp), None, True)
            if not active_all:
                for p in (Path(tmp) / "fighters").glob("*.json"):
                    d = json.loads(p.read_text(encoding="utf-8"))
                    files[d["slug"]] = d
    finally:
        build.is_rated, build.unmeasured, build.results_bouts, build.ACTIVE_MONTHS = real
    return captured["b"], files


def score(rows):
    if not rows:
        return None
    eps = 1e-9
    n = len(rows)
    return {"n": n, "acc": sum((p > .5) == (y == 1) for p, y in rows) / n,
            "brier": sum((p - y) ** 2 for p, y in rows) / n,
            "ll": -sum(y * math.log(max(p, eps)) + (1 - y) * math.log(max(1 - p, eps)) for p, y in rows) / n}


def evaluate(r, bouts, keep_ids, prior):
    _, pre = r.results_walk(bouts, r.RESULTS, prior)
    out = {}
    for name, lo, hi in (("2016-2023", "2016-01-01", "2024-01-01"), ("2024+", "2024-01-01", "9999")):
        rows, few = [], []
        for b, ra, rb, na, nb in pre:
            if b["boutId"] not in keep_ids or b["outcome"] not in ("W", "L") or not (lo <= b["date"] < hi):
                continue
            row = (1 / (1 + 10 ** ((rb - ra) / 400)), 1 if b["outcome"] == "W" else 0)
            rows.append(row)
            if min(na, nb) < 3:
                few.append(row)
        out[name] = (score(rows), score(few))
    return out


def cell(s):
    return f"{s['ll']:.4f} / {100 * s['acc']:.1f}% (n={s['n']})"


def main():
    build = load_build()
    r = build.ufc_ratings
    prior = build.pre_ufc_priors()
    live_b, _ = run(build, False, True)
    full_b, _ = run(build, True, True)
    keep = {b["boutId"] for b in live_b if b["outcome"] in ("W", "L")}
    ev = {"live": evaluate(r, live_b, keep, prior), "full": evaluate(r, full_b, keep, prior)}
    added = len(full_b) - len(live_b)

    out = ["# Rating the certified and UFC-history fights: study", "",
           f"Bouts in the results rating: live {len(live_b)}, full {len(full_b)} (+{added}). "
           "Scored on the same bouts in both variants (the ones live rates); lower log loss is better.", "",
           "## Results part: predicting each fight from earlier fights only", "",
           "| Variant | 2016-2023 log loss / accuracy | 2024+ log loss / accuracy | 2016-2023 either fighter under 3 UFC fights | 2024+ either under 3 |",
           "|---|---|---|---|---|"]
    for k in ("live", "full"):
        a, b = ev[k]["2016-2023"], ev[k]["2024+"]
        out.append(f"| {k} | {cell(a[0])} | {cell(b[0])} | {cell(a[1])} | {cell(b[1])} |")

    _, live_f = run(build, False, False)
    _, full_f = run(build, True, False)

    def view(files):
        o = {}
        for s, d in files.items():
            rt = d.get("ratings") or {}
            if rt.get("eligible"):
                o[s] = {"name": d["name"], "score": rt.get("overallScore"), "rank": rt.get("overallRank"),
                        "of": rt.get("rankOf"), "pool": rt.get("pool"),
                        "fights": (rt.get("results") or {}).get("fights"), "statFights": (rt.get("sample") or {}).get("statFights")}
        return o
    L, F = view(live_f), view(full_f)
    both = sorted(set(L) & set(F))
    moves = sorted(((F[s]["score"] - L[s]["score"], s) for s in both if L[s]["score"] is not None and F[s]["score"] is not None))
    absm = sorted(abs(m) for m, _ in moves)
    med = absm[len(absm) // 2] if absm else 0
    out += ["", "## Full rating as of today (active roster)", "",
            f"Rated fighters: live {len(L)}, full {len(F)}; newly rated {len(set(F) - set(L))}, no longer rated {len(set(L) - set(F))}. "
            f"Score change on the {len(both)} rated in both: median {med:.1f} points, "
            f"{sum(1 for x in absm if x >= 5)} move 5+ points, {sum(1 for x in absm if x >= 10)} move 10+.", "",
            "| Fighter | Live score (rank) | Full score (rank) | Rated fights live → full |", "|---|---|---|---|"]

    def row(s):
        a, b = L.get(s), F.get(s)
        fa = f"{a['score']:.1f} (#{a['rank']} of {a['of']})" if a else "not rated"
        fb = f"{b['score']:.1f} (#{b['rank']} of {b['of']})" if b else "not rated"
        return f"| {(a or b)['name']} | {fa} | {fb} | {(a or {}).get('fights', '–')} → {(b or {}).get('fights', '–')} |"
    for s in ["holly-holm"] + [s for _, s in moves[-10:][::-1]] + [s for _, s in moves[:10]]:
        if s in L or s in F:
            out.append(row(s))
    newly = sorted(set(F) - set(L), key=lambda s: -(F[s]["score"] or 0))[:10]
    if newly:
        out += ["", "Newly rated (top 10 by score): " + ", ".join(f"{F[s]['name']} {F[s]['score']:.1f}" for s in newly)]
    text = "\n".join(out) + "\n"
    print(text)
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
