"""Oddities boards (owner, 10 Dec 2026: "other cool unusual leaderboards with the stats we have in mma? Like perhaps
shortest average fight time and longest average fight time"): data/ufc-stats/oddities.json.

Worked out from the per-fighter files the stats build has just written (data/ufc-stats/fighters/*.json for the active
roster, departed/*.json for everyone else since UFC 28), so the boards always agree with the profiles. Whole UFC career
only. Rows are keyed by slug, not by position, so a cached leaderboards.json from another build cannot mismatch names;
the page still ignores the file unless its asOf matches.

    python scripts/ufc_oddities.py            # rewrite data/ufc-stats/oddities.json from the files on disk
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
SCHEMA = 1
FINISHES = {"ko", "tko", "ko_tko", "sub"}
RESULTS = {"W", "L", "D"}          # no contests are not counted in fight lengths
MIN_FIGHTS = 5                     # averages and shares need this many UFC fights
MIN_FINISHES = 4                   # "average finish time" needs this many finish wins
MIN_SIG_LANDED = 300               # target shares need this many significant strikes landed
TOP_N = 30                         # places kept per board for all, men and women: the full table shows 30
TOP_N_DIVISION = 10                # and in each single division (its top-10 card)

# id, label, unit, lower is better, basis, minimum (of the row's count), short definition
STATS = (
    ("avgFightShort", "Shortest average fight", "clock", True, "fights", MIN_FIGHTS,
     "Average length of a UFC fight, from the opening bell to the finish or the final horn. No contests are left out."),
    ("avgFightLong", "Longest average fight", "clock", False, "fights", MIN_FIGHTS,
     "The same average, longest first."),
    ("avgFinishTime", "Fastest finisher", "clock", True, "finishes", MIN_FINISHES,
     "Average fight time of a fighter's KO, TKO and submission wins."),
    ("r1Finishes", "First-round finishes", "count", False, "fights", 1,
     "KO, TKO and submission wins inside round 1."),
    ("lateFinishes", "Late finishers", "count", False, "fights", 1,
     "KO, TKO and submission wins in round 3 or later."),
    ("cageTime", "Most time in the Octagon", "time", False, "fights", 1,
     "Total fight time across every UFC fight with a recorded finish time."),
    ("legShare", "Leg-kick merchants", "pct", False, "stat", MIN_FIGHTS,
     "Share of significant strikes landed to the legs."),
    ("bodyShare", "Body snatchers", "pct", False, "stat", MIN_FIGHTS,
     "Share of significant strikes landed to the body."),
    ("groundShare", "Ground and pound", "pct", False, "stat", MIN_FIGHTS,
     "Share of significant strikes landed on the ground."),
    ("bestNight", "Biggest single-night output", "count", False, "stat", 1,
     "Most significant strikes landed in one UFC fight."),
    # The extras (owner, 10 Dec 2026: "All 10 plus the 4 extras"). Main events were left out: the saved fight data
    # flags only about half the main events between 2016 and 2022, so that board would be wrong.
    ("clinchShare", "Clinch fighters", "pct", False, "stat", MIN_FIGHTS,
     "Share of significant strikes landed in the clinch."),
    ("finishedShare", "Never sees the judges", "pct", False, "fights", MIN_FIGHTS,
     "Share of UFC fights that ended inside the distance, won or lost. No contests are left out."),
    ("decisionShare", "Always goes the distance", "pct", False, "fights", MIN_FIGHTS,
     "Share of UFC fights that went to the judges' scorecards. No contests are left out."),
    ("bonusTotal", "Bonus magnets", "count", False, "fights", 1,
     "Fight of the Night and Performance of the Night bonuses (Knockout and Submission of the Night before 2014). "
     "Current roster only: bonus records cover active fighters."),
)
ACTIVE_ONLY = {"bonusTotal"}


def fighter_values(doc: dict) -> dict:
    """{stat id: [value, count] or None} for one fighter file."""
    fights = doc.get("fights") or []
    fields = doc.get("roundFields") or []
    ix = {k: i for i, k in enumerate(fields)}
    timed = [f for f in fights if f.get("outcome") in RESULTS and isinstance(f.get("seconds"), (int, float))
             and f["seconds"] > 0]
    finish_wins = [f for f in timed if f["outcome"] == "W" and f.get("method") in FINISHES]
    all_finish_wins = [f for f in fights if f.get("outcome") == "W" and f.get("method") in FINISHES]
    out: dict = {}
    n = len(timed)
    avg = sum(f["seconds"] for f in timed) / n if n else None
    out["avgFightShort"] = [round(avg, 1), n] if n else None
    out["avgFightLong"] = [round(avg, 1), n] if n else None
    k = len(finish_wins)
    out["avgFinishTime"] = [round(sum(f["seconds"] for f in finish_wins) / k, 1), k] if k else None
    rounds_known = [f for f in all_finish_wins if isinstance(f.get("endRound"), int)]
    out["r1Finishes"] = [sum(1 for f in rounds_known if f["endRound"] == 1), len(fights)]
    out["lateFinishes"] = [sum(1 for f in rounds_known if f["endRound"] >= 3), len(fights)]
    out["cageTime"] = [int(sum(f.get("seconds") or 0 for f in fights if isinstance(f.get("seconds"), (int, float)))),
                       len(fights)]
    # Strike targets and the best night: fights with full round statistics only, as on the Totals boards.
    results = [f for f in fights if f.get("outcome") in RESULTS and f.get("method")]
    m = len(results)
    if m:
        went = sum(1 for f in results if f["method"] in ("dec", "draw"))
        out["decisionShare"] = [round(went / m, 4), m]
        out["finishedShare"] = [round((m - went) / m, 4), m]
    need = ("sigLanded", "headLanded", "bodyLanded", "legLanded", "groundLanded", "clinchLanded")
    if all(x in ix for x in need):
        sums = {x: 0 for x in need}
        stat_fights, best = 0, None
        for f in fights:
            if not f.get("statsComplete") or not f.get("rounds"):
                continue
            stat_fights += 1
            night = 0
            for r in f["rounds"]:
                own = r[2] if len(r) > 2 and isinstance(r[2], list) else None
                if not own:
                    continue
                for x in need:
                    v = own[ix[x]]
                    if isinstance(v, (int, float)):
                        sums[x] += v
                v = own[ix["sigLanded"]]
                night += v if isinstance(v, (int, float)) else 0
            best = night if best is None else max(best, night)
        sig = sums["sigLanded"]
        for sid, key in (("legShare", "legLanded"), ("bodyShare", "bodyLanded"), ("groundShare", "groundLanded"),
                         ("clinchShare", "clinchLanded")):
            out[sid] = [round(sums[key] / sig, 4), stat_fights] if sig >= MIN_SIG_LANDED else None
        out["bestNight"] = [int(best), stat_fights] if best else None
    return out


def read_fighter(out_dir: Path, slug: str) -> dict | None:
    for folder in ("fighters", "departed"):
        p = out_dir / folder / f"{slug}.json"
        if p.exists():
            return json.loads(p.read_text(encoding="utf-8"))
    return None


def photos_for(slugs: set) -> dict:
    """slug -> picture for the board's leader band: the profile action photo (small copy), else the full-body cut-out.
    Both registers carry the source and rights of every picture; fighters with neither get no picture."""
    out = {}
    try:
        act = json.loads((DATA / "ufc-action-photo-register.json").read_text(encoding="utf-8")).get("photos") or {}
    except (OSError, ValueError):
        act = {}
    try:
        fb = json.loads((DATA / "fullbody-cutout-register.json").read_text(encoding="utf-8")).get("cutouts") or {}
    except (OSError, ValueError):
        fb = {}
    root = DATA.parent
    for slug in sorted(slugs):
        a = act.get(slug) or {}
        src = a.get("fileSm") or a.get("file")
        if isinstance(src, str) and src.startswith("assets/img/action/") and (root / src).exists():
            out[slug] = ["a", src]
            continue
        f = fb.get(slug) or {}
        cut = f"assets/img/fullbody-cutouts/{slug}.webp"
        if f.get("ok") and (root / cut).exists():
            out[slug] = ["f", cut]
    return out


def load_bonuses() -> dict:
    """slug -> UFC bonuses won (data/ufc-bonuses.json, from scripts/build-ufc-bonuses.py; active roster only)."""
    try:
        doc = json.loads((DATA / "ufc-bonuses.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {k: v.get("total") for k, v in (doc.get("fighters") or {}).items() if isinstance(v.get("total"), int)}


def pool_rows(out_dir: Path, slugs: list, pool: str = "active", bonuses: dict | None = None) -> list:
    rows = []
    for slug in slugs:
        doc = read_fighter(out_dir, slug)
        if not doc:
            continue
        vals = fighter_values(doc)
        if pool == "active" and bonuses and bonuses.get(slug):
            vals["bonusTotal"] = [bonuses[slug], len(doc.get("fights") or [])]
        row = [slug]
        for sid, _l, _u, _lower, _b, minimum, _d in STATS:
            v = None if pool != "active" and sid in ACTIVE_ONLY else vals.get(sid)
            row.append(v if v and v[1] >= minimum and (v[0] or 0) > 0 else None)
        if any(x is not None for x in row[1:]):
            rows.append(row)
    return rows


def scopes_for(divisions: dict) -> dict:
    """The page's board scopes (all, men, women, each division) as slug tests."""
    div = lambda s: divisions.get(s) or ""
    scopes = {"all": lambda s: True, "men": lambda s: not div(s).startswith("womens-"),
              "women": lambda s: div(s).startswith("womens-")}
    for d in sorted({v for v in divisions.values() if v}):
        scopes[d] = (lambda dd: lambda s: divisions.get(s) == dd)(d)
    return scopes


def trim(rows: list, divisions: dict) -> tuple[dict, set, dict]:
    """Keeps a value only where it makes the top TOP_N of its board in some scope (ties at the cut kept), so the file
    stays small; returns the trimmed rows, every scope's leaders (for the pictures) and each board's qualifier counts
    per scope (the "All N" on a card)."""
    keep, leaders, counts = set(), set(), {}
    scopes = scopes_for(divisions)
    for i, st in enumerate(STATS, start=1):
        lower = st[3]
        vals = [(r[i][0], r[0]) for r in rows if r[i] is not None]
        counts[st[0]] = {}
        for name, test in scopes.items():
            got = sorted((v for v in vals if test(v[1])), key=lambda t: t[0], reverse=not lower)
            if not got:
                continue
            counts[st[0]][name] = len(got)
            # The leader, and anyone level with them (the page breaks ties on fights, then name).
            leaders.update(s for v, s in got if v == got[0][0])
            top_n = TOP_N if name in ("all", "men", "women") else TOP_N_DIVISION
            cut = got[min(top_n, len(got)) - 1][0]
            keep.update((i, s) for v, s in got if (v <= cut if lower else v >= cut))
    # {"fighters": [slug, ...], "boards": {stat id: [[fighter position, value, count], ...]}}
    slugs = sorted({s for _i, s in keep})
    pos = {s: n for n, s in enumerate(slugs)}
    boards = {st[0]: [[pos[r[0]], *r[i]] for r in rows if (i, r[0]) in keep] for i, st in enumerate(STATS, start=1)}
    return {"fighters": slugs, "boards": boards}, leaders, counts


def build_oddities(out_dir: Path) -> dict:
    lb = json.loads((out_dir / "leaderboards.json").read_text(encoding="utf-8"))
    at = json.loads((out_dir / "alltime.json").read_text(encoding="utf-8"))
    active = [f[0] for f in lb["fighters"]]
    everyone = [f[0] for f in at["fighters"]]
    divisions = {f[0]: f[2] for f in at["fighters"]}
    divisions.update({f[0]: f[2] for f in lb["fighters"]})
    pools, counts, leaders = {}, {}, set()
    bonuses = load_bonuses()
    for name, slugs in (("active", active), ("alltime", everyone)):
        pools[name], lead, counts[name] = trim(pool_rows(out_dir, slugs, name, bonuses), divisions)
        leaders |= lead
    return {
        "schema": SCHEMA, "asOf": lb["asOf"],
        "stats": [{"id": i, "label": l, "unit": u, "lower": lo, "basis": b, "minimum": m, "about": d,
                   **({"activeOnly": True} if i in ACTIVE_ONLY else {})} for i, l, u, lo, b, m, d in STATS],
        # Per pool: fighter slugs, and per board [fighter position, value, count] for each place kept (see trim).
        # Times in seconds, shares 0-1; the count is UFC fights (finish wins for avgFinishTime).
        "rows": pools,
        # Per pool, board and scope ("all", "men", "women" or a division slug): how many fighters qualify.
        "counts": counts,
        # Leader band pictures: slug -> ["a" action photo | "f" full-body cut-out, path].
        "photos": photos_for(leaders),
    }


def write_oddities(out_dir: Path) -> None:
    doc = build_oddities(out_dir)
    (out_dir / "oddities.json").write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    write_oddities(Path(sys.argv[1]) if len(sys.argv) > 1 else DATA / "ufc-stats")
