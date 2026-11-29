#!/usr/bin/env python3
"""UFC winner model: top-band calibration and market-odds trial (29 Nov 2026, research only, nothing on the site).

Owner: "do everything we can to improve the predictions and the Brier score", free data first. Results and decisions:
docs/ufc-prediction-odds-calibration-trial-20261129.md.

Same walk-forward as scripts/ufc-prediction-calibrate.py: per rating pool, each quarter is predicted with parameters
fitted only on earlier quarters; scored from 2024-01-01; gains are Brier gains against the production rating with a 95%
paired bootstrap interval. Every calibration variant is an odd function of the rating difference, so corner order does
not matter.

Inputs (neither is committed):
  rows  quarterly point-in-time ratings: UFC_VARIANTS_DIR=<dir> python3 scripts/ufc-rating-variants.py run current
  odds  mdabbert's Ultimate UFC Dataset, ufc-master.csv (CC BY 4.0, Kaggle mdabbert/ultimate-ufc-dataset; GitHub mirror
        shortlikeafox/ultimate_ufc_dataset). One American moneyline per fighter from BestFightOdds, book and time not
        stated. Research use only: the CSV is never committed or published (AGENTS.md, copied provider datasets).

  python3 scripts/ufc-market-odds-research.py --rows <dir>/current.json [--odds ufc-master.csv]
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
import unicodedata
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
TEST_FROM = "2024-01-01"


def lg(z):
    return 1 / (1 + np.exp(-np.clip(z, -30, 30)))


def nll(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))


def fit_k(d, y, g=None):
    """Newton fit of p = logistic(k * d * g), the production winner form when g = 1."""
    x = d * (1 if g is None else g)
    k = 0.0
    for _ in range(60):
        p = lg(k * x)
        h = -np.sum(p * (1 - p) * x * x)
        if not h:
            break
        step = np.sum((y - p) * x) / h
        k -= step
        if abs(step) < 1e-12:
            break
    return k


def pav(pf, hit):
    """Isotonic fit of P(favourite wins) on the favourite's probability (pool-adjacent violators)."""
    o = np.argsort(pf)
    blocks = []
    for x, y in zip(pf[o], hit[o].astype(float)):
        blocks.append([y, 1.0, x, x])
        while len(blocks) > 1 and blocks[-2][0] / blocks[-2][1] > blocks[-1][0] / blocks[-1][1]:
            a = blocks.pop()
            blocks[-1][0] += a[0]; blocks[-1][1] += a[1]; blocks[-1][3] = a[3]
    xs = np.array([(b[2] + b[3]) / 2 for b in blocks])
    vs = np.array([b[0] / b[1] for b in blocks])
    return lambda q: np.interp(q, xs, vs)


# --- calibration variants: (train, test) -> test probabilities --------------------------------------------------------
def v_production(tr, te):
    return lg(fit_k(tr["d"], tr["y"]) * te["d"])


def v_cubic(tr, te):
    """Flatten (or steepen) large rating gaps: z = k d (1 + c (d/100)^2), c chosen on the training quarters."""
    best = None
    for c in np.linspace(-0.6, 0.3, 19):
        g = 1 + c * (tr["d"] / 100) ** 2
        k = fit_k(tr["d"], tr["y"], g)
        loss = nll(lg(k * tr["d"] * g), tr["y"])
        if best is None or loss < best[0]:
            best = (loss, k, c)
    _, k, c = best
    return lg(k * te["d"] * (1 + c * (te["d"] / 100) ** 2))


def v_experience(tr, te):
    """Shrink toward 50% when the less experienced fighter has few UFC fights: z = k d n / (n + m)."""
    def g(t, m):
        return t["n"] / (t["n"] + m) if m else np.ones_like(t["d"])
    best = None
    for m in (0, 0.5, 1, 2, 3, 5, 8):
        k = fit_k(tr["d"], tr["y"], g(tr, m))
        loss = nll(lg(k * tr["d"] * g(tr, m)), tr["y"])
        if best is None or loss < best[0]:
            best = (loss, k, m)
    _, k, m = best
    return lg(k * te["d"] * g(te, m))


def v_cap(tr, te):
    """Cap the logit; the cap is chosen on the training quarters (30 = no cap)."""
    k = fit_k(tr["d"], tr["y"])
    cap = min((nll(lg(np.clip(k * tr["d"], -c, c)), tr["y"]), c) for c in (0.8, 1.0, 1.2, 1.4, 1.6, 2.0, 30))[1]
    return lg(np.clip(k * te["d"], -cap, cap))


def v_isotonic(tr, te):
    k = fit_k(tr["d"], tr["y"])
    p = lg(k * tr["d"])
    f = pav(np.maximum(p, 1 - p), (p >= .5) == (tr["y"] == 1))
    q = lg(k * te["d"])
    adj = np.clip(f(np.maximum(q, 1 - q)), 0.5, 0.97)
    return np.where(q >= .5, adj, 1 - adj)


CALIBRATION = {"production": v_production, "cubic": v_cubic, "experience_shrink": v_experience,
               "logit_cap": v_cap, "isotonic": v_isotonic}


# --- odds ---------------------------------------------------------------------------------------------------------
def slug(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def implied(american):
    o = float(american)
    return 100 / (o + 100) if o > 0 else -o / (-o + 100)


def load_odds(path):
    """(date, {slug a, slug b}) -> (red slug, de-vigged red probability); dates within a day either side match."""
    out = {}
    with open(path, newline="") as fh:
        for x in csv.DictReader(fh):
            try:
                pr, pb = implied(x["R_odds"]), implied(x["B_odds"])
                day = dt.date.fromisoformat(x["date"])
            except (ValueError, KeyError):
                continue
            red, blue = slug(x["R_fighter"]), slug(x["B_fighter"])
            for shift in (-1, 0, 1):
                out[(str(day + dt.timedelta(shift)), frozenset((red, blue)))] = (red, pr / (pr + pb))
    return out


def fit_blend(lm, rz, y, ridge=1.0):
    """Logistic on [market logit, rating logit], ridge toward market only (weights 1, 0); damped Newton."""
    X = np.c_[lm, rz]
    w = np.array([1.0, 0.0])
    for _ in range(100):
        p = lg(X @ w)
        g = X.T @ (y - p) - ridge * (w - [1.0, 0.0])
        H = -(X.T * (p * (1 - p))) @ X - ridge * np.eye(2)
        step = np.linalg.solve(H, g)
        step *= min(1.0, 1.0 / max(1e-9, np.abs(step).max()))
        w -= step
        if np.abs(step).max() < 1e-10:
            break
    return w


# --- scoring --------------------------------------------------------------------------------------------------------
def compare(preds, y, base, seed=7):
    rng = np.random.default_rng(seed)
    out = {}
    b0 = (preds[base] - y) ** 2
    for name, p in preds.items():
        b = (p - y) ** 2
        diff = b0 - b
        boots = [diff[rng.integers(0, len(diff), len(diff))].mean() for _ in range(2000)]
        fav = np.maximum(p, 1 - p)
        hit = (p >= .5) == (y == 1)
        top = fav >= .8
        out[name] = {"bouts": int(len(y)), "brier": round(float(b.mean()), 4), "accuracy": round(float(hit.mean()), 3),
                     "gain": round(float(diff.mean()), 4),
                     "interval": [round(float(np.percentile(boots, 2.5)), 4), round(float(np.percentile(boots, 97.5)), 4)],
                     "top80": {"bouts": int(top.sum()),
                               "predicted": round(float(fav[top].mean()), 3) if top.any() else None,
                               "won": round(float(hit[top].mean()), 3) if top.any() else None}}
    return out


def pool_arrays(rows):
    rows = sorted(rows, key=lambda r: (r["date"], r["id"]))
    A = {"d": np.array([r["d"] for r in rows], float), "y": np.array([r["y"] for r in rows], float),
         "fold": np.array([r["fold"] for r in rows]), "date": np.array([r["date"] for r in rows]),
         "n": np.array([min(r.get("na") or 0, r.get("nb") or 0) for r in rows], float)}
    return rows, A


def calibration_trial(rows):
    rows, A = pool_arrays(rows)
    P = {v: np.full(len(rows), np.nan) for v in CALIBRATION}
    for f in sorted(set(A["fold"])):
        tr, te = A["fold"] < f, A["fold"] == f
        if tr.sum() < 60:
            continue
        T = {k: v[tr] for k, v in A.items()}
        E = {k: v[te] for k, v in A.items()}
        for name, fn in CALIBRATION.items():
            P[name][te] = fn(T, E)
    m = (A["date"] >= TEST_FROM) & ~np.isnan(P["production"])
    return compare({k: v[m] for k, v in P.items()}, A["y"][m], "production")


def market_trial(rows, odds):
    rows, A = pool_arrays(rows)
    pm = np.full(len(rows), np.nan)
    for i, r in enumerate(rows):
        hit = odds.get((r["date"], frozenset((r.get("a"), r.get("b")))))
        if hit:
            pm[i] = hit[1] if hit[0] == r["a"] else 1 - hit[1]
    have = ~np.isnan(pm)
    q = np.clip(pm, 1e-4, 1 - 1e-4)
    lm = np.log(q / (1 - q))
    P = {k: np.full(len(rows), np.nan) for k in ("rating", "market", "blend")}
    weight = None
    for f in sorted(set(A["fold"])):
        tr, te = A["fold"] < f, A["fold"] == f
        if tr.sum() < 60:
            continue
        k = fit_k(A["d"][tr], A["y"][tr])
        P["rating"][te] = lg(k * A["d"][te])
        P["market"][te] = pm[te]
        t2 = tr & have
        if t2.sum() < 60:
            continue
        w = fit_blend(lm[t2], k * A["d"][t2], A["y"][t2])
        tb = te & have
        P["blend"][tb] = lg(np.c_[lm[tb], k * A["d"][tb]] @ w)
        weight = w
    window = (A["date"] >= TEST_FROM) & (A["date"] <= max(d for d, _ in odds))
    m = window & have & ~np.isnan(P["blend"])
    res = compare({k: v[m] for k, v in P.items()}, A["y"][m], "rating")
    res["blend_vs_market"] = compare({"market": P["market"][m], "blend": P["blend"][m]}, A["y"][m], "market")["blend"]
    res["matchedShare"] = round(float(have[window].mean()), 3) if window.any() else None
    res["lastWeights"] = {"market": round(float(weight[0]), 3), "rating": round(float(weight[1]), 3)} if weight is not None else None
    return res


def women_slugs():
    out = {}
    for f in (ROOT / "data/ufc-stats/fighters").glob("*.json"):
        d = json.loads(f.read_text())
        out[d.get("slug", f.stem)] = str(d.get("divisionSlug") or "").startswith("womens-")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rows", required=True, type=Path)
    ap.add_argument("--odds", type=Path)
    args = ap.parse_args()
    rows = json.loads(args.rows.read_text())
    if not all("a" in r and "na" in r for r in rows[:5]):
        raise SystemExit("rows lack fighter slugs or fight counts: re-run scripts/ufc-rating-variants.py run current")
    women = women_slugs()
    pools = {"men": [r for r in rows if not women.get(r["a"])], "women": [r for r in rows if women.get(r["a"])]}
    pools["all"] = rows
    report = {"calibration": {p: calibration_trial(r) for p, r in pools.items() if p != "all"}}
    if args.odds:
        odds = load_odds(args.odds)
        report["market"] = {p: market_trial(r, odds) for p, r in pools.items()}
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
