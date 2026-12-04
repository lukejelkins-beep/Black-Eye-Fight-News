#!/usr/bin/env python3
"""Fit and score the market-odds blend for the UFC winner model (29 Nov 2026; plan in
docs/ufc-prediction-odds-calibration-trial-20261129.md). Writes the "market" part of data/ufc-prediction-model.json.

Runs only in GitHub Actions (.github/workflows/ufc-market-odds-fit.yml), because its input is the UFCalendar
closing-line history that scripts/ufcalendar-rich-backfill.py keeps in a private Actions cache: the repository is public
and UFCalendar's terms forbid passing the data on as a dataset. Only model outputs are committed: the blend weights and
the walk-forward scores. No odds.

  p(A wins) = logistic(w_market * logit(market p_A) + w_rating * k_pool * rating difference)

Same walk-forward as scripts/ufc-prediction-calibrate.py (quarterly, each quarter predicted from earlier quarters only,
scored from 2024-01-01). The production weights are fitted on every bout with a closing line, both pools together (the
women's pool alone is too small); each pool keeps its own rating slope k.

  UFC_VARIANTS_DIR=<dir> python3 scripts/ufc-rating-variants.py run current
  python3 scripts/ufc-market-odds-fit.py --rows <dir>/current.json --history .cache/ufc-odds-history.json [--write]
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "data/ufc-prediction-model.json"
MAX_AGE_DAYS = 10   # an upcoming card's line older than this is not used (scripts/build-ufc-fight-predictions.py)
MIN_FIT = 200       # fewer matched bouts than this and no weights are written


def research():
    spec = importlib.util.spec_from_file_location("ufc_market_research", ROOT / "scripts/ufc-market-odds-research.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def fold(text):
    text = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", text)


def history_index(history):
    """(date, frozenset of both folded identities) -> (folded corner-a identities, p_a). Closing line, else the
    latest consensus. Dates within a day either side match (results are dated in local time, cards in UTC)."""
    out = {}
    for ev in (history.get("events") or {}).values():
        try:
            day = dt.date.fromisoformat(ev["date"])
        except (KeyError, TypeError, ValueError):
            continue
        for b in ev.get("bouts") or []:
            point = b.get("closing") or b.get("consensus")
            p = (point or {}).get("pA")
            if type(p) not in (int, float) or not 0 < p < 1:
                continue
            ids = [{fold(x.get("slug")), fold(x.get("name"))} - {""} for x in (b.get("a") or {}, b.get("b") or {})]
            if not all(ids):
                continue
            for ia in ids[0]:
                for ib in ids[1]:
                    for shift in (-1, 0, 1):
                        out[(str(day + dt.timedelta(shift)), frozenset((ia, ib)))] = (ids[0], float(p))
    return out


def attach(rows, index):
    """Market p for corner a of each backtest row (None when the bout has no line)."""
    hit = 0
    for r in rows:
        r["pm"] = None
        m = index.get((r["date"], frozenset((fold(r.get("a")), fold(r.get("b"))))))
        if m:
            r["pm"] = m[1] if fold(r["a"]) in m[0] else 1 - m[1]
            hit += 1
    return hit


def blend_weights(R, lm, rz, y, share=None):
    """Free fit (share None): both weights fitted. Fixed share s (owner, 29 Nov 2026: 25%): only the overall sharpness c is
    fitted on c * ((1 - s) * market logit + s * rating term), so the weights are market c(1-s), rating c*s."""
    if share is None:
        return R.fit_blend(lm, rz, y)
    c = R.fit_k((1 - share) * lm + share * rz, y)
    return np.array([c * (1 - share), c * share])


def fit(rows, women, share=None):
    R = research()
    pools = {"men": [r for r in rows if not women.get(r["a"])], "women": [r for r in rows if women.get(r["a"])]}
    report = {}
    # Walk-forward scores per pool and for all bouts, on the closing lines.
    for p, rs in (("men", pools["men"]), ("women", pools["women"]), ("all", rows)):
        report[p] = score(R, rs, share)
    # Production weights: every matched bout, each pool's own k on its rating difference.
    lm, rz, ys = [], [], []
    for p, rs in pools.items():
        d = np.array([r["d"] for r in rs], float); y = np.array([r["y"] for r in rs], float)
        k = R.fit_k(d, y)
        for r, kd in zip(rs, k * d):
            if r.get("pm") is not None:
                q = min(max(r["pm"], 1e-4), 1 - 1e-4)
                lm.append(np.log(q / (1 - q))); rz.append(kd); ys.append(r["y"])
    if len(ys) < MIN_FIT:
        return None, report, len(ys)
    w = blend_weights(R, np.array(lm), np.array(rz), np.array(ys, float), share)
    return {"market": round(float(w[0]), 4), "rating": round(float(w[1]), 4)}, report, len(ys)


def walk_forward(R, rows, share=None):
    """Quarterly walk-forward: each quarter's bouts predicted from earlier quarters only (k and blend weights fitted on
    them, ratings as of the quarter's start). Returns (rows sorted, arrays, predictions by kind, has-a-line mask)."""
    rows, A = R.pool_arrays(rows)
    pm = np.array([np.nan if r.get("pm") is None else r["pm"] for r in rows], float)
    have = ~np.isnan(pm)
    q = np.clip(np.where(have, pm, 0.5), 1e-4, 1 - 1e-4)
    lm = np.log(q / (1 - q))
    P = {k: np.full(len(rows), np.nan) for k in ("rating", "market", "blend")}
    for f in sorted(set(A["fold"])):
        tr, te = A["fold"] < f, A["fold"] == f
        if tr.sum() < 60:
            continue
        k = R.fit_k(A["d"][tr], A["y"][tr])
        P["rating"][te] = R.lg(k * A["d"][te])
        P["market"][te] = pm[te]
        t2 = tr & have
        if t2.sum() < 60:
            continue
        w = blend_weights(R, lm[t2], k * A["d"][t2], A["y"][t2], share)
        tb = te & have
        P["blend"][tb] = R.lg(np.c_[lm[tb], k * A["d"][tb]] @ w)
    return rows, A, P, have


def score(R, rows, share=None):
    """Walk-forward rating / market / blend scores on the bouts that have a closing line."""
    if not rows:
        return {"bouts": 0}
    rows, A, P, have = walk_forward(R, rows, share)
    m = (A["date"] >= R.TEST_FROM) & have & ~np.isnan(P["blend"])
    if m.sum() < 30:
        return {"bouts": int(m.sum())}
    res = R.compare({k: v[m] for k, v in P.items()}, A["y"][m], "rating")
    dates = sorted(A["date"][m].tolist())
    out = {"bouts": int(m.sum()), "from": dates[0], "to": dates[-1]}
    for k in ("rating", "market", "blend"):
        out[k] = {x: res[k][x] for x in ("brier", "accuracy", "gain", "interval")}
    vs = R.compare({"market": P["market"][m], "blend": P["blend"][m]}, A["y"][m], "market")["blend"]
    out["blendVsMarket"] = {x: vs[x] for x in ("gain", "interval")}
    return out


def picks(rows, women, share=None, names=None, since=None):
    """Owner, 4 Dec 2026: "show past predictions with betting included in predictions prior to the fight happening".
    One BEFN pick per past bout from the same walk-forward as the scores (each pool its own k): the blend where the bout
    had a closing line, else the rating alone. Only BEFN's own chance is written, never the market's number.
    names: slug -> {"name", "events": {boutId: event}} for display; since: first date written (default TEST_FROM)."""
    R = research()
    names = names or {}
    out = []
    for pool, rs in (("men", [r for r in rows if not women.get(r["a"])]), ("women", [r for r in rows if women.get(r["a"])])):
        if not rs:
            continue
        rs, A, P, have = walk_forward(R, rs, share)
        for i, r in enumerate(rs):
            blend = have[i] and not np.isnan(P["blend"][i])
            p = P["blend"][i] if blend else P["rating"][i]
            if np.isnan(p) or r["date"] < (since or R.TEST_FROM):
                continue
            na, nb = names.get(r["a"]) or {}, names.get(r["b"]) or {}
            out.append({"id": str(r["id"]), "date": r["date"], "pool": pool,
                        "event": (na.get("events") or {}).get(str(r["id"])) or (nb.get("events") or {}).get(str(r["id"])) or "",
                        "fighters": [{"name": na.get("name") or r["a"], "slug": r["a"]}, {"name": nb.get("name") or r["b"], "slug": r["b"]}],
                        "winProbability": [round(float(p), 4), round(1 - float(p), 4)],
                        "basis": "market+rating" if blend else "rating", "winner": 0 if r["y"] == 1 else 1})
    out.sort(key=lambda x: (x["date"], x["id"]), reverse=True)
    return out


def fighter_names(stats_dir=ROOT / "data/ufc-stats/fighters"):
    """slug -> {"name", "events": {boutId: event title}} from the stats build's fighter files."""
    out = {}
    for f in sorted(Path(stats_dir).glob("*.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            continue
        out[d.get("slug") or f.stem] = {"name": d.get("name") or f.stem,
                                        "events": {str(b.get("boutId")): b.get("event") or "" for b in d.get("fights") or [] if b.get("boutId")}}
    return out


def picks_file(entries, share):
    tally = {}
    for e in entries:
        pick = 0 if e["winProbability"][0] >= e["winProbability"][1] else 1
        for k in ("all", e["basis"]):
            t = tally.setdefault(k, {"fights": 0, "right": 0})
            t["fights"] += 1
            t["right"] += pick == e["winner"]
    return {"schema": 1, "builtAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "ratingShare": share,
            "note": "BEFN's pick for past UFC bouts from data known before each fight: ratings as of the start of the fight's "
                    "quarter, the closing betting line where there was one (basis market+rating) and weights fitted on earlier "
                    "fights only. Worked out afterwards, not saved before the fight (that is data/ufc-prediction-log.json). "
                    "Only BEFN's chance is published, never the market's. Not betting advice.",
            "record": tally, "bouts": entries}


def dump_picks(doc):
    """Compact, one bout per line (the page downloads it; diffs stay readable)."""
    head = {k: v for k, v in doc.items() if k != "bouts"}
    lines = [json.dumps(b, ensure_ascii=False, separators=(",", ":")) for b in doc["bouts"]]
    return json.dumps(head, ensure_ascii=False, separators=(",", ":"))[:-1] + ',"bouts":[\n' + ",\n".join(lines) + "\n]}\n"


def score_shares(rows, women, shares):
    """Owner question (29 Nov 2026): what does keeping a fixed share of the BEFN rating in the pick cost?
    For a share s the pick is logistic(c * ((1 - s) * logit(market) + s * k_pool * rating difference)), with only the overall
    sharpness c fitted on earlier quarters, so s alone sets how much of the pick is the rating. s = 0 is the market
    (sharpened); the free fit is the "fitted" row. Same walk-forward and test window as score()."""
    R = research()
    pools = {"men": [r for r in rows if not women.get(r["a"])], "women": [r for r in rows if women.get(r["a"])]}
    out = {}
    for p, rs in (("men", pools["men"]), ("women", pools["women"]), ("all", rows)):
        if not rs:
            continue
        rs, A = R.pool_arrays(rs)
        pm = np.array([np.nan if r.get("pm") is None else r["pm"] for r in rs], float)
        have = ~np.isnan(pm)
        q = np.clip(np.where(have, pm, 0.5), 1e-4, 1 - 1e-4)
        lm = np.log(q / (1 - q))
        names = ["rating", "fitted"] + [f"share{s:g}" for s in shares]
        P = {k: np.full(len(rs), np.nan) for k in names}
        for f in sorted(set(A["fold"])):
            tr, te = A["fold"] < f, A["fold"] == f
            if tr.sum() < 60:
                continue
            k = R.fit_k(A["d"][tr], A["y"][tr])
            P["rating"][te] = R.lg(k * A["d"][te])
            t2, tb = tr & have, te & have
            if t2.sum() < 60:
                continue
            w = R.fit_blend(lm[t2], k * A["d"][t2], A["y"][t2])
            P["fitted"][tb] = R.lg(np.c_[lm[tb], k * A["d"][tb]] @ w)
            for s in shares:
                x_tr = (1 - s) * lm[t2] + s * k * A["d"][t2]
                c = R.fit_k(x_tr, A["y"][t2])
                P[f"share{s:g}"][tb] = R.lg(c * ((1 - s) * lm[tb] + s * k * A["d"][tb]))
        m = (A["date"] >= R.TEST_FROM) & have & ~np.isnan(P["fitted"])
        if m.sum() < 30:
            continue
        res = R.compare({k: v[m] for k, v in P.items()}, A["y"][m], "fitted")
        out[p] = {"bouts": int(m.sum()), **{k: {x: res[k][x] for x in ("brier", "accuracy", "gain", "interval")} for k in names}}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rating-share", type=float, default=None,
                    help="fix the BEFN rating's share of the pick (owner: 0.25); omit for a free fit")
    ap.add_argument("--shares", help="report only: comma-separated fixed rating shares to score, e.g. 0.1,0.25,0.4")
    ap.add_argument("--rows", required=True, type=Path)
    ap.add_argument("--history", required=True, type=Path)
    ap.add_argument("--write", action="store_true", help="update data/ufc-prediction-model.json")
    ap.add_argument("--picks-out", type=Path, help="also write the past picks file (data/ufc-prediction-history.json)")
    args = ap.parse_args()
    rows = json.loads(args.rows.read_text())
    if not rows or not all("a" in r for r in rows[:5]):
        raise SystemExit("rows lack fighter slugs: re-run scripts/ufc-rating-variants.py run current")
    history = json.loads(args.history.read_text())
    matched = attach(rows, history_index(history))
    women = research().women_slugs()
    if args.shares:
        shares = [float(x) for x in args.shares.split(",") if x.strip()]
        print(json.dumps({"matchedBouts": matched, "shares": score_shares(rows, women, shares)}, indent=1))
        return
    if args.rating_share is not None and not 0 <= args.rating_share < 1:
        raise SystemExit("--rating-share must be from 0 to below 1")
    weights, report, n = fit(rows, women, args.rating_share)
    market = {"schema": 1, "source": "UFCalendar consensus closing line (mean across tracked sportsbooks), margin removed",
              "historyCards": len(history.get("events") or {}), "matchedBouts": matched, "fittedOn": n,
              "maxAgeDays": MAX_AGE_DAYS, "ratingShare": args.rating_share, "weights": weights, "walkForward": report,
              "fittedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")}
    print(json.dumps(market, indent=1))
    if weights is None:
        raise SystemExit(f"only {n} bouts with a closing line (need {MIN_FIT}); weights not written")
    if args.picks_out:
        entries = picks(rows, women, args.rating_share, fighter_names())
        args.picks_out.write_text(dump_picks(picks_file(entries, args.rating_share)), encoding="utf-8")
        print(f"{len(entries)} past picks written to {args.picks_out}", file=sys.stderr)
    if args.write:
        model = json.loads(MODEL.read_text())
        model["market"] = market
        MODEL.write_text(json.dumps(model, indent=1, sort_keys=True, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
