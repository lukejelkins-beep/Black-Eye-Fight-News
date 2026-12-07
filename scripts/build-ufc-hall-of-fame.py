#!/usr/bin/env python3
"""UFC Hall of Fame data: the official list plus BEFN Greats (owner, 5 Dec 2026: "Both, two tiers").

    python3 scripts/build-ufc-hall-of-fame.py

Reads the hand-curated official list (data/ufc-hall-of-fame-official.json) and the files the site already builds,
and writes data/ufc-hall-of-fame.json. No network: everything comes from saved data.

Official tier: every UFC Hall of Fame inductee by wing, matched to a BEFN fighter slug by folded name. Inductees who
only fought before UFC 28 (Nov 2000) have no stats file and keep slug null. Fight wing entries are matched to the
saved bout by both fighters and the date.

BEFN Greats tier: a career score for every retired fighter in the stats build (UFC 28 onward). It is a plain sum of
points, so each entry carries its own breakdown and a reader can see why a fighter is in:

    title      10 per undisputed reign, 4 per successful defence, 1 per 100 days held,
               3 per interim-only reign, 5 more for undisputed titles in two or more divisions
    peak       0.3 x the fighter's career-high BEFN score (0-100)
    champWins  3 per UFC win over a fighter who held an undisputed UFC title at any time
    wins       0.5 per UFC win, 0.25 more per finish (KO, TKO or submission)
    bonuses    0.5 per fight-night bonus (2006 onward; Fight of the Night counts for both fighters)

Eligible: departed from the roster, or no UFC fight in the 24 months before the stats date. The top CLASS_SIZE are
the first BEFN class; the next ones are listed as "nextUp" for the owner's review.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OFFICIAL = ROOT / "data/ufc-hall-of-fame-official.json"
OUT = ROOT / "data/ufc-hall-of-fame.json"
STATS = ROOT / "data/ufc-stats"
CHAMPIONS = ROOT / "data/ufc-former-champions.json"
BONUSES = ROOT / "data/ufc-bonus-fights.json"
CAREER_HIGHS = ROOT / "data/ufc-career-highs.json"
FEATURES = ROOT / "data/ufc-hall-of-fame-features.json"
CUTOUT_INDEX = ROOT / "data/cutout-standard-index.json"

CLASS_SIZE = 30
NEXT_UP = 20
INACTIVE_MONTHS = 24
POINTS = {
    "reign": 10.0, "defence": 4.0, "per100Days": 1.0, "interimOnly": 3.0, "multiDivision": 5.0,
    "peakFactor": 0.3, "championWin": 3.0, "win": 0.5, "finish": 0.25, "bonus": 0.5,
}
FINISHES = {"ko", "tko", "ko_tko", "sub"}
TRANSLIT = str.maketrans({"ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "đ": "d", "Đ": "D", "ß": "ss"})


def fold(name: str) -> str:
    s = unicodedata.normalize("NFD", str(name or "").translate(TRANSLIT)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", s.lower())


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def fighter_files(stats: Path) -> dict[str, dict]:
    out = {}
    for sub in ("fighters", "departed"):
        for p in sorted((stats / sub).glob("*.json")):
            d = load(p)
            out[d["slug"]] = d
    return out


def months_before(date: str, months: int) -> str:
    d = dt.date.fromisoformat(date)
    y, m = divmod(d.month - 1 - months, 12)
    return dt.date(d.year + y, m + 1, min(d.day, 28)).isoformat()


def champion_days(reigns: list[dict]) -> int:
    """Calendar days as undisputed champion: two belts held at once (Nunes, Cormier, McGregor) count once, as in
    assets/fight-analysis.js (owner, 7 Dec 2026: "nunes is doubling days as she held both at once")."""
    spans = []
    for r in reigns:
        try:
            a = dt.date.fromisoformat(str(r.get("won"))[:10])
        except ValueError:
            spans.append(None)
            continue
        spans.append((a, a + dt.timedelta(days=int(r.get("days") or 0))))
    total = sum(int(r.get("days") or 0) for r, sp in zip(reigns, spans) if sp is None)
    end = None
    for a, b in sorted(sp for sp in spans if sp):
        if end is None or a >= end:
            total += (b - a).days
            end = b
        elif b > end:
            total += (b - end).days
            end = b
    return total


def title_points(champ: dict | None) -> tuple[float, dict]:
    if not champ:
        return 0.0, {"reigns": 0, "defences": 0, "days": 0, "interimOnly": 0, "divisions": []}
    reigns = champ.get("undisputed") or []
    defences = sum(int(r.get("defences") or 0) for r in reigns)
    days = champion_days(reigns)
    divisions = sorted({r["division"] for r in reigns})
    undisputed_divs = set(divisions)
    interim_only = sum(1 for r in champ.get("interim") or [] if r.get("division") not in undisputed_divs)
    pts = (POINTS["reign"] * len(reigns) + POINTS["defence"] * defences + POINTS["per100Days"] * days / 100
           + POINTS["interimOnly"] * interim_only + (POINTS["multiDivision"] if len(divisions) >= 2 else 0))
    return pts, {"reigns": len(reigns), "defences": defences, "days": days, "interimOnly": interim_only,
                 "divisions": divisions}


def near(a: str, b: str, days: int = 1) -> bool:
    """Same bout date, allowing a day either way (events abroad are saved in UTC or local time)."""
    try:
        return abs((dt.date.fromisoformat(a) - dt.date.fromisoformat(b)).days) <= days
    except (TypeError, ValueError):
        return False


def bonus_counts(bonus_fights: list[dict]) -> dict[str, int]:
    """Fight-night bonuses per folded fighter name, from every bonus bout since 2006."""
    out: dict[str, int] = {}
    for b in bonus_fights:
        fighters = b.get("fighters") or []
        for x in fighters:
            # Fight of the Night pays both corners; Performance, KO and Submission of the Night pay the winner.
            for kind in b.get("bonuses") or []:
                if kind == "fight_of_the_night" or x.get("result") == "W":
                    out[fold(x.get("name"))] = out.get(fold(x.get("name")), 0) + 1
    return out


def career_score(f: dict, champ: dict | None, champion_slugs: set[str], bonus_total: int,
                 peak_fallback: float | None = None) -> dict:
    fights = f.get("fights") or []
    wins = [x for x in fights if x.get("outcome") == "W"]
    finishes = sum(1 for x in wins if x.get("method") in FINISHES)
    champ_wins = sorted({x["opponentSlug"] for x in wins if x.get("opponentSlug") in champion_slugs})
    peak = ((f.get("careerHighs") or {}).get("score") or [None])[0]
    if peak is None:
        peak = peak_fallback
    t_pts, t_info = title_points(champ)
    parts = {
        "title": round(t_pts, 2),
        "peak": round(POINTS["peakFactor"] * (peak or 0), 2),
        "champWins": round(POINTS["championWin"] * len(champ_wins), 2),
        "wins": round(POINTS["win"] * len(wins) + POINTS["finish"] * finishes, 2),
        "bonuses": round(POINTS["bonus"] * bonus_total, 2),
    }
    losses = sum(1 for x in fights if x.get("outcome") == "L")
    return {
        "slug": f["slug"], "name": f["name"], "division": f.get("division"),
        "since": f.get("since"), "lastFight": f.get("lastFight"),
        "score": round(sum(parts.values()), 2), "breakdown": parts,
        "facts": {"ufcRecord": f"{len(wins)}-{losses}", "finishes": finishes, "peakScore": peak,
                  "championWins": champ_wins, "bonuses": bonus_total, **t_info},
    }


def eligible(f: dict, cutoff: str) -> bool:
    return bool(f.get("departed")) or (f.get("lastFight") or "") < cutoff


def build(official: dict, files: dict[str, dict], champions: dict, bonuses: dict[str, int],
          career_highs: dict, as_of: str) -> dict:
    by_fold: dict[str, list[str]] = {}
    for slug, f in files.items():
        by_fold.setdefault(fold(f["name"]), []).append(slug)

    def slug_for(name: str | None):
        hits = by_fold.get(fold(name)) or []
        return hits[0] if len(hits) == 1 else None

    inductees = []
    for i in official["inductees"]:
        row = dict(i)
        if i["wing"] == "fight":
            w, l = slug_for(i["winner"]), slug_for(i["loser"])
            row["winnerSlug"], row["loserSlug"] = w, l
            bout = next((x for x in (files.get(w) or {}).get("fights") or []
                         if x.get("opponentSlug") == l and near(x.get("date"), i["date"])), None)
            row["boutId"] = bout["boutId"] if bout else None
        elif i["wing"] != "contributor":
            row["slug"] = slug_for(i["name"])
        inductees.append(row)
    official_slugs = {r["slug"] for r in inductees if r.get("slug")}

    champion_slugs = set(champions)
    cutoff = months_before(as_of, INACTIVE_MONTHS)
    ranked = []
    for slug, f in files.items():
        if not eligible(f, cutoff):
            continue
        peak = ((career_highs.get(slug) or {}).get("score") or [None])[0]
        entry = career_score(f, champions.get(slug), champion_slugs, bonuses.get(fold(f["name"]), 0), peak)
        entry["official"] = slug in official_slugs
        ranked.append(entry)
    ranked.sort(key=lambda e: (-e["score"], e["name"]))
    for n, e in enumerate(ranked, 1):
        e["rank"] = n
    line = ranked[CLASS_SIZE - 1]["score"] if len(ranked) >= CLASS_SIZE else 0.0

    # On course (owner, 6 Dec 2026: "Own section: On course"): active fighters whose career score already passes the
    # class line. They are not in the class; they join the ranking when they retire.
    on_course = []
    for slug, f in files.items():
        if eligible(f, cutoff):
            continue
        peak = ((career_highs.get(slug) or {}).get("score") or [None])[0]
        entry = career_score(f, champions.get(slug), champion_slugs, bonuses.get(fold(f["name"]), 0), peak)
        if entry["score"] >= line:
            entry["official"] = slug in official_slugs
            entry["champion"] = bool(f.get("champion"))
            on_course.append(entry)
    on_course.sort(key=lambda e: (-e["score"], e["name"]))

    return {
        "schema": 1,
        "asOf": as_of,
        "sources": {"official": str(OFFICIAL.relative_to(ROOT)), "stats": "data/ufc-stats",
                    "titles": str(CHAMPIONS.relative_to(ROOT)), "bonuses": str(BONUSES.relative_to(ROOT))},
        "official": inductees,
        "befnGreats": {
            "status": "first class approved by the owner, 5 Dec 2026",
            "points": POINTS,
            "eligibility": f"Departed, or no UFC fight since {cutoff} ({INACTIVE_MONTHS} months before {as_of}). "
                           "Stats era only: UFC 28 (Nov 2000) onward.",
            "classSize": CLASS_SIZE,
            "class": ranked[:CLASS_SIZE],
            "nextUp": ranked[CLASS_SIZE:CLASS_SIZE + NEXT_UP],
            "rated": len(ranked),
            "line": line,
        },
        "onCourse": on_course,
        "records": records(files, champions, bonuses),
    }


def records(files: dict[str, dict], champions: dict, bonuses: dict[str, int]) -> list[dict]:
    """The record wall (owner, 6 Dec 2026: "have some of the impressive records on display"). Stats era for fight
    counts (UFC 28 on); title reigns from the champions list (all eras); bonuses since 2006."""
    out = []
    reigns = [(r.get("days") or 0, int(r.get("defences") or 0), slug, c["name"], r)
              for slug, c in champions.items() for r in c.get("undisputed") or []]
    if reigns:
        d, _, slug, name, r = max(reigns, key=lambda x: x[0])
        out.append({"id": "longestReign", "label": "Longest title reign", "value": d, "unit": "days",
                    "slug": slug, "name": name, "note": f"{r.get('label', '')}, from {str(r.get('won', ''))[:4]}"})
        _, n, slug, name, r = max(reigns, key=lambda x: (x[1], x[0]))
        out.append({"id": "mostDefences", "label": "Most title defences in one reign", "value": n, "unit": "defences",
                    "slug": slug, "name": name, "note": f"{r.get('label', '')}, from {str(r.get('won', ''))[:4]}"})
        tot = max(((champion_days(c.get("undisputed") or []), slug, c["name"])
                   for slug, c in champions.items()))
        out.append({"id": "mostDaysChampion", "label": "Most days as champion", "value": tot[0], "unit": "days",
                    "slug": tot[1], "name": tot[2], "note": "all undisputed reigns"})

    def top(count, label, rid, unit, note):
        best = max(files.values(), key=lambda f: (count(f), f["name"]))
        out.append({"id": rid, "label": label, "value": count(best), "unit": unit, "slug": best["slug"],
                    "name": best["name"], "note": note})
    wins = lambda f: [x for x in f.get("fights") or [] if x.get("outcome") == "W"]
    top(lambda f: sum(1 for x in wins(f) if x.get("titleFight")), "Most title-fight wins", "mostTitleWins", "wins",
        "UFC title fights since 2000")
    top(lambda f: len(wins(f)), "Most UFC wins", "mostWins", "wins", "since UFC 28 (Nov 2000)")
    top(lambda f: sum(1 for x in wins(f) if x.get("method") in FINISHES), "Most finishes", "mostFinishes",
        "finishes", "knockouts and submissions")
    top(lambda f: bonuses.get(fold(f["name"]), 0), "Most fight-night bonuses", "mostBonuses", "bonuses", "since 2006")
    return out


def features(out: dict, curated: list[dict], root: Path = ROOT) -> list[dict]:
    """The featured legend band (owner, 6 Dec 2026: "The 5 large shots only"). Curated action photos, each tied to a
    fighter in the class or On course and carrying its source and credit (docs/design/IMAGE-GUIDE.md). A photo whose
    file is not in the repo, or whose fighter has left both lists, is dropped rather than shown broken."""
    pool = {e["slug"]: e for e in out["befnGreats"]["class"] + out["onCourse"]}
    kept = []
    for c in curated:
        e = pool.get(c.get("slug"))
        if not e or not (root / c["src"]).is_file():
            continue
        f = e["facts"]
        kept.append({**c, "name": e["name"], "rank": e.get("rank"), "score": e["score"], "onCourse": "rank" not in e,
                     "division": e.get("division"), "ufcRecord": f["ufcRecord"], "reigns": f["reigns"],
                     "defences": f["defences"], "days": f["days"], "championWins": len(f["championWins"])})
    return kept


def photo_slugs(official: list[dict], index: dict) -> None:
    """An inductee who only fought before UFC 28 has no profile (slug null), but may still have a standard cut-out
    filed under the slug of their name (owner's Hall of Fame headshots, 6 Dec 2026). Record it as photoSlug: the
    page shows the face, and the name stays unlinked because there is no profile to link to."""
    have = set(index.get("ufc") or [])
    for r in official:
        r.pop("photoSlug", None)
        if r.get("wing") in ("modern", "pioneer") and not r.get("slug"):
            guess = re.sub(r"[^a-z0-9]+", "-", fold_keep_spaces(r.get("name") or "")).strip("-")
            if guess in have:
                r["photoSlug"] = guess


def fold_keep_spaces(name: str) -> str:
    return unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()


def main() -> None:
    files = fighter_files(STATS)
    as_of = load(STATS / "alltime.json")["asOf"]
    out = build(load(OFFICIAL), files, load(CHAMPIONS)["champions"], bonus_counts(load(BONUSES)["fights"]),
                load(CAREER_HIGHS)["fighters"], as_of)
    out["features"] = features(out, load(FEATURES)["features"])
    photo_slugs(out["official"], load(CUTOUT_INDEX))
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    g = out["befnGreats"]
    print(f"official {len(out['official'])}, rated {g['rated']}, class {len(g['class'])}, on course "
          f"{len(out['onCourse'])}, records {len(out['records'])}, features {len(out['features'])} -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
