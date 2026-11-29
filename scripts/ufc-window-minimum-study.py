#!/usr/bin/env python3
"""Two fights for the 12-month skill boards? (owner, 29 Nov 2026: "Test 2 fights for the 12 month window").

Offline and read-only; nothing on the site changes. The Analysis page's 12-month Striking, Wrestling, Grappling and
Results boards are rebuilt from the fights inside the window (windowed_ratings in build-ufc-stats.py) and need 3
complete-stat UFC fights in it (ufc_ratings.MIN_STAT_FIGHTS), so few fighters qualify. This asks whether 2 would do.

Point-in-time builds every quarter (each sees only fights before its cut), once with the minimum at 3 and once at 2.
Three questions, on the 12-month window only:

  1. Next fight. With the minimum at 2, does a fighter's 12-month percentile say as much about whether they win their
     next fight when they qualified on only 2 fights as on 3 or more? Walk-forward: the logistic slope for each board
     is fitted on earlier quarters only; fights from 2024 are scored.
  2. Does it hold up? A fighter's 12-month percentile at a cut against their percentile 12 months later (two windows
     that share no fights), as a rank correlation, for fighters who qualified on 2 fights and on 3 or more.
  3. Who is added. Board sizes for men and women at the latest cut, and how many top-10 places go to 2-fight fighters.

  python3 scripts/ufc-window-minimum-study.py        # about 8 minutes; writes /tmp/ufc-window-minimum/report.md
"""
from __future__ import annotations

import datetime as dt
import importlib.util
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path("/tmp/ufc-window-minimum")
BOARDS = ("striking", "wrestling", "grappling", "results")
FIRST = dt.date(2023, 1, 1)


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def board_at(build, cut, minimum, before=True):
    """slug -> {board: fine percentile, n: window fights, pool} for the 12-month rating window as of cut."""
    # Both minimums: a window rating needs MIN_STAT_FIGHTS complete-stat fights and RESULTS_MIN_FIGHTS decided fights
    # in the window (results_in_window), so lowering only the first adds almost no one.
    build.ufc_ratings.MIN_STAT_FIGHTS = build.ufc_ratings.RESULTS_MIN_FIGHTS = minimum
    try:
        with tempfile.TemporaryDirectory() as tmp:
            build.build(cut, Path(tmp), None, True, before=cut if before else None)
            lb = json.loads((Path(tmp) / "leaderboards.json").read_text(encoding="utf-8"))
    finally:
        build.ufc_ratings.MIN_STAT_FIGHTS = build.ufc_ratings.RESULTS_MIN_FIGHTS = 3
    rf, slugs = lb["ratingFields"], [f[0] for f in lb["fighters"]]
    out = {}
    for row in lb["ratingWindows"].get("l12", []):
        r = dict(zip(rf, row))
        out[slugs[r["fighter"]]] = {**{b: r.get(b + "Score", r.get(b)) for b in BOARDS}, "n": r["statFights"], "pool": r["pool"]}
    return out


def spearman(xs, ys):
    def ranks(v):
        order = sorted(range(len(v)), key=lambda i: v[i])
        r = [0.0] * len(v)
        i = 0
        while i < len(v):
            j = i
            while j + 1 < len(v) and v[order[j + 1]] == v[order[i]]:
                j += 1
            for k in range(i, j + 1):
                r[order[k]] = (i + j) / 2
            i = j + 1
        return r
    a, b = ranks(xs), ranks(ys)
    n = len(a)
    ma, mb = sum(a) / n, sum(b) / n
    cov = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    va, vb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b)
    return cov / (va * vb) ** .5 if va and vb else float("nan")


def main():
    sys.path.insert(0, str(ROOT / "scripts"))
    ev = load("ufc_eval", ROOT / "scripts/ufc-rating-evaluate.py")
    build = load("ufc_build", ROOT / "scripts/build-ufc-stats.py")
    end = dt.date.fromisoformat(json.loads((ROOT / "data/ufc-stats/index.json").read_text())["asOf"])
    captured = {}
    real_rb = build.results_bouts
    build.results_bouts = lambda pf: captured.setdefault("b", real_rb(pf))
    with tempfile.TemporaryDirectory() as tmp:
        build.build(end, Path(tmp), None, True)
    build.results_bouts = real_rb
    bouts = sorted(captured["b"], key=lambda b: (b["date"], str(b["boutId"])))
    OUT.mkdir(exist_ok=True)

    cuts = ev.quarter_starts(FIRST, end - dt.timedelta(days=45))
    snaps = {}
    for cut in cuts:
        snaps[cut.isoformat()] = {m: board_at(build, cut, m) for m in (2, 3)}
        print("cut", cut, {m: len(v) for m, v in snaps[cut.isoformat()].items()}, file=sys.stderr, flush=True)
    latest = {m: board_at(build, end, m, before=False) for m in (2, 3)}

    rows = []
    for i, cut in enumerate(cuts):
        stop = cuts[i + 1] if i + 1 < len(cuts) else end + dt.timedelta(days=1)
        two = snaps[cut.isoformat()][2]
        for b in bouts:
            if not (cut.isoformat() <= b["date"] < stop.isoformat()) or b["outcome"] not in ("W", "L"):
                continue
            # Each board fighter in the bout, against whoever they met: does a higher 12-month percentile win more?
            # (Two board fighters rarely meet inside one quarter, so a gap between two board fighters scores too few bouts.)
            for me, them, won in ((b["a"], b["b"], b["outcome"] == "W"), (b["b"], b["a"], b["outcome"] == "L")):
                x = two.get(me)
                if not x:
                    continue
                rows.append({"id": str(b["boutId"]) + me, "fold": i, "date": b["date"], "y": 1 if won else 0,
                             "minN": x["n"], **{k: x[k] - 50 for k in BOARDS if x[k] is not None}})
    (OUT / "bouts.json").write_text(json.dumps(rows))

    pairs = []
    for i, cut in enumerate(cuts):
        later = cuts[i + 4] if i + 4 < len(cuts) else None
        if not later:
            continue
        a, c = snaps[cut.isoformat()][2], snaps[later.isoformat()][2]
        for slug in set(a) & set(c):
            pairs.append({"slug": slug, "cut": cut.isoformat(), "n": a[slug]["n"], **{k: (a[slug][k], c[slug][k]) for k in BOARDS}})
    report(ev, rows, pairs, latest, snaps)


def report(ev, rows, pairs, latest, snaps):
    test = [r for r in rows if r["date"] >= "2024-01-01"]
    lines = ["# Two fights for the 12-month skill boards: study\n",
             f"Quarterly point-in-time builds from {FIRST}; each sees only fights before its cut. Minimum at 2 in every build "
             "below unless it says 3. Results is the 12-month Results board; the others are the skill boards.\n",
             "## 1. Next fight: does a high 12-month percentile win the next fight?\n",
             f"Each fighter on the 12-month board (minimum 2) in their next decided UFC fight in the following quarter, from 2024: "
             f"{len(test)} fighter-fights. Slope fitted on earlier quarters only. Coin flip: Brier 0.2500, accuracy 50%.\n",
             "| Board | Qualified on 3+ fights: fights, accuracy, Brier | Qualified on 2 fights: fights, accuracy, Brier |", "|---|---|---|"]
    for k in BOARDS:
        got = {"3": [], "2": []}
        for f in sorted({r["fold"] for r in rows}):
            train = [r for r in rows if r["fold"] < f and k in r]
            if len(train) < 60:
                continue
            slope = ev.fit_k([r[k] for r in train], [r["y"] for r in train])
            for r in rows:
                if r["fold"] == f and r["date"] >= "2024-01-01" and k in r:
                    got["2" if r["minN"] == 2 else "3"].append((ev.logistic(slope * r[k]), r["y"]))
        cell = []
        for g in ("3", "2"):
            if len(got[g]) < 20:
                cell.append(f"{len(got[g])} bouts, too few")
                continue
            s = ev.score([p for p, _ in got[g]], [y for _, y in got[g]])
            cell.append(f"{s['n']}, {100 * s['acc']:.1f}%, {s['brier']:.4f}")
        lines.append(f"| {k.title()} | {cell[0]} | {cell[1]} |")

    lines += ["\n## 2. Does it hold up 12 months later?\n",
              "Rank correlation between a fighter's 12-month percentile at a cut and their 12-month percentile one year "
              "later (no fights shared), for fighters on both boards. 1 is the same order, 0 is no link.\n",
              "| Board | Qualified on 3+ fights: fighters, correlation | Qualified on 2 fights: fighters, correlation |", "|---|---|---|"]
    for k in BOARDS:
        cell = []
        for keep in (lambda p: p["n"] >= 3, lambda p: p["n"] == 2):
            ps = [p[k] for p in pairs if keep(p) and None not in p[k]]
            cell.append(f"{len(ps)}, {spearman([a for a, _ in ps], [b for _, b in ps]):.2f}" if len(ps) >= 20 else f"{len(ps)}, too few")
        lines.append(f"| {k.title()} | {cell[0]} | {cell[1]} |")

    lines += ["\n## 3. Who is added (latest build)\n", "| Minimum | Men on the 12-month board | Women |", "|---|---:|---:|"]
    for m in (3, 2):
        b = latest[m]
        lines.append(f"| {m} | {sum(1 for v in b.values() if v['pool'] == 'men')} | {sum(1 for v in b.values() if v['pool'] == 'women')} |")
    lines.append("\nTop-10 places (men, all divisions) that go to fighters with only 2 fights in the window, minimum 2:\n")
    for k in BOARDS:
        men = sorted([v for v in latest[2].values() if v["pool"] == "men" and v[k] is not None], key=lambda v: -v[k])[:10]
        lines.append(f"- {k.title()}: {sum(1 for v in men if v['n'] == 2)} of 10")
    avg = [sum(len(s[m]) for s in snaps.values()) / len(snaps) for m in (3, 2)]
    lines.append(f"\nAverage board size over the quarterly builds: {avg[0]:.0f} at 3 fights, {avg[1]:.0f} at 2.")
    (OUT / "report.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
