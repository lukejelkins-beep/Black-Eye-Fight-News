#!/usr/bin/env python3
"""Build BEFN UFC fighter statistics from saved round-by-round evidence.

Pure calculation over files already in data/; never calls a provider.

Inputs
  data/ufc-research-archive.json       per-round stats for each archived UFC fight
  data/ufcalendar-rich-progress.json   official results (winner, method, round, time)
  data/results.json                    the free results importer's own cards, used
                                       only for fights after the last one the
                                       (retired) paid collector recorded
  data/ufc-free-round-stats.json       per-round statistics from the free UFCStats
                                       export for those same later fights
  data/ufcalendar-judging-research.json judges' scorecards for decisions
  data/ko-tko-classifications.json     KO or TKO for each UFC bout the provider lumps as ko_tko
                                       (checked one by one against the Wikipedia event page)
  data/ufc-divisions.json              official division rosters, ranks, champions
  data/ufc-bout-weight-classes.json    division of each fighter's latest labelled bout (free UFCStats)
  data/ufc-fighter-v3.json + data/ufc-*-profiles.json  fallback divisions

Outputs (data/ufc-stats/)
  index.json            one compact row per active fighter, for leaderboards
  fighters/<slug>.json  full per-fighter file: every archived UFC fight with
                        rounds and scorecards, plus aggregates per window

Rules
  * A fight contributes statistics only if its official result is known and
    every round up to the finishing round was captured with valid numbers.
    Results (wins, methods) still count even when round stats are missing.
  * The paid collector that writes ufcalendar-rich-progress.json is switched
    off, so cards that finish from now on arrive through data/results.json,
    with their measured rounds from data/ufc-free-round-stats.json, instead. Such a fight is used only when both names resolve to exactly one
    native fighter id the collector already holds, and only for dates after the
    last fight the collector recorded, so no published number changes.
  * Rates use cage time from the official finishing round and clock.
  * Zero is evidence; missing is None. Nothing is estimated.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import re
import unicodedata
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ufc_ratings  # noqa: E402  (same folder; the build script name has hyphens)
import ufc_snapshot_scores as sc  # noqa: E402  (shared division_slug; single source of truth)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SCHEMA = 1
ROUND_SECONDS = 300
ACTIVE_MONTHS = 36
HALF_LIFE_DAYS = 548  # ~18 months: weight of a fight halves every 18 months
WINDOWS = ("last5", "l12", "l36", "career", "weighted")

# Per-round counting fields, in both corners. Attempt fields may be missing
# on older fights; they are then treated as unavailable, never as zero.
# What the rates and ratings are built from. A career rate is void as soon as
# one measured round lacks its field, so a source must carry all of these.
RATED_COUNTS = ("sigLanded", "sigAttempted", "totalLanded", "knockdowns", "takedowns",
                "takedownAttempts", "subAttempts", "reversals", "controlSec")

COUNTS = (
    "sigLanded", "sigAttempted", "totalLanded", "totalAttempted",
    "headLanded", "headAttempted", "bodyLanded", "bodyAttempted",
    "legLanded", "legAttempted", "distanceLanded", "distanceAttempted",
    "clinchLanded", "clinchAttempted", "groundLanded", "groundAttempted",
    "knockdowns", "takedowns", "takedownAttempts", "subAttempts",
    "reversals", "controlSec", "distanceTimeSec", "clinchTimeSec", "groundTimeSec",
)
PAIRS = (  # landed must never exceed attempted
    ("sigLanded", "sigAttempted"), ("totalLanded", "totalAttempted"),
    ("headLanded", "headAttempted"), ("bodyLanded", "bodyAttempted"),
    ("legLanded", "legAttempted"), ("distanceLanded", "distanceAttempted"),
    ("clinchLanded", "clinchAttempted"), ("groundLanded", "groundAttempted"),
    ("takedowns", "takedownAttempts"),
)
METHODS = {
    "ko_tko": "ko_tko", "submission": "sub", "technical_submission": "sub",
    "decision_unanimous": "dec", "decision_split": "dec",
    "decision_majority": "dec", "decision": "dec",
    "draw": "draw", "no_contest": "nc", "dq": "dq",
}
# A stoppage by strikes is "ko" (knocked out) or "tko" (stopped by the referee, doctor or corner) where the bout is in
# data/ko-tko-classifications.json; otherwise it stays "ko_tko" (the provider's lumped code, shown as "KO/TKO"): a
# bout the research left unresolved, a fight newer than the research, or a UFCStats-only result. Never guessed.
STRIKE_FINISHES = ufc_ratings.STRIKE_FINISHES
_KO_TKO_SPLIT: dict | None = None


def ko_tko_split(path: Path | None = None) -> dict[str, str]:
    """boutId -> "ko" / "tko" from the KO/TKO research file; an unresolved bout is left out (stays "ko_tko")."""
    global _KO_TKO_SPLIT
    if path is None and _KO_TKO_SPLIT is not None:
        return _KO_TKO_SPLIT
    try:
        rows = json.loads((path or DATA / "ko-tko-classifications.json").read_text(encoding="utf-8"))["rows"]
    except (OSError, ValueError, KeyError):
        rows = []
    out = {str(r["boutId"]): {"KO": "ko", "TKO": "tko"}[r["classification"]]
           for r in rows if r.get("classification") in ("KO", "TKO")}
    if path is None:
        _KO_TKO_SPLIT = out
    return out


def split_strike_method(method: str | None, bout_id) -> str | None:
    """The lumped ko_tko code made KO or TKO where the bout has been classified."""
    if method != "ko_tko":
        return method
    return ko_tko_split().get(str(bout_id), "ko_tko")


FEEDER_EVENT = re.compile(r"contender\s+series|\bdwcs\b|road\s+to\s+ufc", re.I)


def is_feeder_event(title) -> bool:
    """Dana White's Contender Series and Road to UFC are not UFC roster fights.

    Same rule as isFeederUfcEvent in scripts/ufc-official-event-scope.mjs. The
    title needs no "UFC" word, so The Ultimate Fighter finales still count.
    """
    return bool(FEEDER_EVENT.search(str(title or "")))


def attested_showcase_ids() -> set[str]:
    """Native bout ids the evidence register independently proves were official UFC showcases."""
    try:
        register = load("ufc-independent-full-career-verification.json")
    except FileNotFoundError:
        return set()
    out = set()
    for entry in (register.get("fighters") or {}).values():
        for item in entry.get("officialShowcaseBouts") or []:
            if (item.get("independentlyOfficial") is True and item.get("nativeBoutId")
                    and str(item.get("officialUfcSourceUrl", "")).startswith("https://www.ufc.com/news/")):
                out.add(str(item["nativeBoutId"]))
    return out


def out_of_scope(bout: dict, showcases: set[str]) -> bool:
    return is_feeder_event(bout.get("event")) and str(bout.get("id")) not in showcases


def result_method(text) -> str | None:
    """The provider's method code for the free text on a results.json row."""
    low = re.sub(r"\s+", " ", str(text or "")).strip().lower()
    if not low:
        return None
    if "no contest" in low:
        return "no_contest"
    if "draw" in low:
        return "draw"
    if "disqualification" in low or re.match(r"dq\b", low):
        return "dq"
    if "submission" in low:
        return "submission"
    if "decision" in low:
        return "decision"
    if re.search(r"\bko\b|\btko\b", low):
        return "ko_tko"
    return None  # unreadable wording is never guessed at


def norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text or ""))
    return re.sub(r"[^a-z0-9]", "", text.encode("ascii", "ignore").decode().lower())


def load(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def apply_display_names(fights: list) -> int:
    """Spell a fighter as UFC.com does where the archive's name differs (data/ufc-display-names.json).

    The slug never changes. The name is replaced on the fighter's own side of every fight, which is also how an
    opponent is named in other fighters' rows and how names.json is keyed, so one spelling is used everywhere.
    """
    try:
        table = load("ufc-display-names.json").get("names") or {}
    except (OSError, ValueError):
        return 0
    changed = 0
    for fight in fights:
        for corner in ("a", "b"):
            entry = table.get(fight[corner].get("slug") or "")
            if entry and entry.get("name") and fight[corner].get("name") != entry["name"]:
                fight[corner]["name"] = entry["name"]
                changed += 1
    return changed


def results_rows() -> list:
    """The site's own result rows, or nothing if the file is absent or unreadable."""
    try:
        rows = load("results.json").get("results")
    except (OSError, ValueError):
        return []
    return rows if isinstance(rows, list) else []


def parse_date(value) -> dt.date | None:
    try:
        return dt.date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def clock_seconds(text) -> int | None:
    m = re.fullmatch(r"\s*(\d{1,2}):([0-5]\d)\s*", str(text or ""))
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def round_lengths(result: dict) -> list[int] | None:
    """Seconds fought in each round from the official finishing round and clock."""
    rnd, clock = result.get("round"), clock_seconds(result.get("time"))
    if not isinstance(rnd, int) or not 1 <= rnd <= 5 or clock is None:
        return None
    if not 0 < clock <= ROUND_SECONDS:
        return None
    return [ROUND_SECONDS] * (rnd - 1) + [clock]


def clean_side(side: dict | None) -> dict | None:
    """Validated per-round counts for one corner, or None if unusable."""
    if not isinstance(side, dict):
        return None
    out = {}
    for key in COUNTS:
        value = side.get(key)
        out[key] = value if isinstance(value, int) and value >= 0 else None
    if out["sigLanded"] is None:
        return None
    for landed, attempted in PAIRS:
        if out[landed] is not None and out[attempted] is not None and out[landed] > out[attempted]:
            return None
    return out


def build_fight(archive_fight: dict, bout: dict, scorecard: dict | None) -> dict | None:
    """Join one archived fight with its official result, in progress corner order."""
    result = bout.get("result") or {}
    method = split_strike_method(METHODS.get(result.get("method") or ""), bout.get("id"))
    if bout.get("status") != "completed" and method not in ("nc", "draw"):
        return None
    a, b = bout["a"], bout["b"]
    swap = norm(archive_fight["fighterA"]) == norm(b["name"])
    if not swap and norm(archive_fight["fighterA"]) != norm(a["name"]):
        return None  # corners cannot be aligned with confidence
    lengths = round_lengths(result)
    rounds = []
    stats_ok = lengths is not None
    by_number = {r.get("round"): r for r in archive_fight.get("rounds") or []}
    for i in range(len(lengths or [])):
        row = by_number.get(i + 1) or {}
        first, second = (row.get("b"), row.get("a")) if swap else (row.get("a"), row.get("b"))
        sa, sb = clean_side(first), clean_side(second)
        if sa is None or sb is None:
            stats_ok = False
            break
        for side in (sa, sb):
            if side["controlSec"] is not None and side["controlSec"] > lengths[i]:
                stats_ok = False
        rounds.append({"round": i + 1, "seconds": lengths[i], "a": sa, "b": sb})
    winner = result.get("winnerId")
    fight = {
        "boutId": str(bout["id"]),
        "date": bout.get("eventDate"),
        "event": bout.get("event"),
        "titleFight": bool(bout.get("titleFight")),
        "mainEvent": bool(bout.get("main")),
        "a": {"slug": a.get("slug"), "name": a.get("name"), "id": str(a.get("id"))},
        "b": {"slug": b.get("slug"), "name": b.get("name"), "id": str(b.get("id"))},
        "winner": "a" if winner == a.get("id") else "b" if winner == b.get("id") else None,
        "method": method,
        "methodDetail": result.get("finishDetail") or None,
        "endRound": result.get("round"),
        "endTime": result.get("time"),
        "seconds": sum(lengths) if lengths else None,
        "rounds": rounds if stats_ok else [],
        "statsComplete": stats_ok,
        "scorecards": None,
    }
    if scorecard and isinstance(scorecard.get("judges"), list):
        judges = []
        for j in scorecard["judges"]:
            if not j.get("scoresKnown"):
                continue
            rows = [r for r in j.get("rounds") or [] if isinstance(r, list) and len(r) == 3]
            judges.append({"judge": j.get("judge"),
                           "rounds": [[int(r[0]), int(r[1]), int(r[2])] for r in rows],
                           "total": [j.get("totalA"), j.get("totalB")]})
        if judges:
            fight["scorecards"] = {"decision": scorecard.get("decision"), "judges": judges}
    if fight["winner"] is None and method not in ("draw", "nc"):
        return None  # a completed fight must name its winner
    return fight


def pair_key(a, b) -> tuple:
    return tuple(sorted((norm(a), norm(b))))


def fighter_index(bouts: dict) -> dict:
    """Name -> the collector's own slug and native id, only where it is unambiguous."""
    seen: dict[str, set] = {}
    for bout in bouts.values():
        for corner in ("a", "b"):
            side = bout.get(corner) or {}
            name, slug, native = side.get("name"), side.get("slug"), side.get("id")
            if name and slug and native is not None:
                seen.setdefault(norm(name), set()).add((slug, str(native), name))
    return {key: dict(zip(("slug", "id", "name"), next(iter(found))))
            for key, found in seen.items() if len(found) == 1}


def bout_from_result(row: dict, people: dict) -> dict | None:
    """One completed results.json row in the shape of a collector bout record."""
    method = result_method(row.get("method"))
    fighters = row.get("fighters") or []
    if method is None or len(fighters) != 2:
        return None
    sides = [people.get(norm(f.get("name"))) for f in fighters]
    if not all(sides) or sides[0]["slug"] == sides[1]["slug"]:
        return None  # an unknown or ambiguous name is never promoted to a fighter
    winner = row.get("winner")
    return {
        "id": str(row.get("id")), "org": "ufc", "status": "completed",
        "eventDate": row.get("date"), "event": row.get("event"),
        "titleFight": False,  # a results row carries no title flag, so it is not inferred
        "main": row.get("order") == 0,
        "a": {"slug": sides[0]["slug"], "name": sides[0]["name"], "id": sides[0]["id"]},
        "b": {"slug": sides[1]["slug"], "name": sides[1]["name"], "id": sides[1]["id"]},
        "result": {"method": method, "round": row.get("round"), "time": row.get("time"),
                   "winnerId": sides[winner]["id"] if winner in (0, 1) else None,
                   "finishDetail": None},
    }


def fully_measured(record: dict | None, end_round) -> bool:
    """Every field the ratings use, for both corners, in every round fought."""
    if not record or not isinstance(end_round, int):
        return False
    rounds = {r.get("round"): r for r in record.get("rounds") or []}
    return all(isinstance(((rounds.get(number) or {}).get(corner) or {}).get(field), int)
               for number in range(1, end_round + 1) for corner in ("a", "b") for field in RATED_COUNTS)


def free_rounds() -> dict:
    """Per-round statistics for fights the archive does not hold, keyed date|pair."""
    try:
        return load("ufc-free-round-stats.json").get("fights") or {}
    except (OSError, ValueError):
        return {}


def results_only_fights(rows, bouts: dict, archive: dict, after: dt.date | None, skipped: dict,
                       showcases: set[str] = frozenset()) -> list[dict]:
    """Fights the retired paid collector never recorded, taken from data/results.json.

    Only cards after the last fight the collector recorded are read, so nothing
    already published changes, and a bout is used only when both names resolve to
    exactly one native fighter id the collector already holds. Measured rounds come
    from the archive when it fully measures the same fight, otherwise from the
    free UFCStats export; a fight with neither counts as a result with no rounds.
    """
    people = fighter_index(bouts)
    captured = {}
    for record in archive.values():
        day = parse_date(record.get("date"))
        if day and str(record.get("promotion", "")).upper() == "UFC":
            captured.setdefault((day, pair_key(record.get("fighterA"), record.get("fighterB"))), record)
    free = free_rounds()
    out, seen = [], set()
    for row in rows:
        day = parse_date(row.get("date"))
        if (row.get("status") != "completed" or row.get("sport") != "MMA"
                or not str(row.get("eventId", "")).startswith("ufc")
                or not day or (after is not None and day <= after)):
            continue
        if is_feeder_event(row.get("event")):
            skipped["feederSeries"] += 1
            continue
        bout = bout_from_result(row, people)
        if bout is None:
            skipped["unresolved"] += 1
            continue
        key = (day, pair_key(bout["a"]["name"], bout["b"]["name"]))
        if key in seen:
            continue
        measured = free.get(day.isoformat() + "|" + "|".join(key[1]))
        end_round = bout["result"]["round"]
        record = next((r for r in (captured.get(key), measured) if fully_measured(r, end_round)), None)
        fight = build_fight(record or {"fighterA": bout["a"]["name"],
                                       "fighterB": bout["b"]["name"], "rounds": []}, bout, None)
        if fight is None:
            skipped["unresolved"] += 1
            continue
        fight["resultSource"] = "results"
        seen.add(key)
        out.append(fight)
    return out


def side_view(fight: dict, corner: str) -> dict:
    """The fight from one fighter's perspective: own, opp and outcome."""
    other = "b" if corner == "a" else "a"
    outcome = ("NC" if fight["method"] == "nc" else "D" if fight["method"] == "draw" or fight["winner"] is None
               else "W" if fight["winner"] == corner else "L")
    return {
        "boutId": fight["boutId"], "date": fight["date"], "event": fight["event"],
        "opponent": fight[other]["name"], "opponentSlug": fight[other]["slug"],
        "outcome": outcome, "method": fight["method"], "methodDetail": fight["methodDetail"],
        "endRound": fight["endRound"], "endTime": fight["endTime"], "seconds": fight["seconds"],
        "titleFight": fight["titleFight"], "mainEvent": fight["mainEvent"],
        "statsComplete": fight["statsComplete"],
        "resultSource": fight.get("resultSource"),  # absent unless the free results file supplied it
        "roundsSource": fight.get("roundsSource"),  # "ufcstats" when the rounds came from the UFC history file
        "rounds": [{"round": r["round"], "seconds": r["seconds"], "own": r[corner], "opp": r[other]}
                   for r in fight["rounds"]],
        "scorecards": None if not fight["scorecards"] else {
            "decision": fight["scorecards"]["decision"],
            "judges": [{"judge": j["judge"],
                        "rounds": [[r[0], r[1], r[2]] if corner == "a" else [r[0], r[2], r[1]] for r in j["rounds"]],
                        "total": j["total"] if corner == "a" else j["total"][::-1]}
                       for j in fight["scorecards"]["judges"]],
        },
    }


# Leaderboard metrics kept in the compact index (full rates stay in profiles).
INDEX_RATES = ("slpm", "sapm", "diffPm", "strAcc", "strDef", "kd15", "kdAbs15", "td15", "tdAcc",
               "tdDef", "sub15", "ctrlShare", "ctrlAgainstShare", "paceRetention")


def compact_fight(fight: dict) -> dict:
    """Serialise one fight with round stats as arrays in COUNTS order."""
    out = {k: v for k, v in fight.items() if k != "rounds" and v not in (None, False)}
    out["outcome"] = fight["outcome"]
    out["rounds"] = [[r["round"], r["seconds"], [r["own"][k] for k in COUNTS], [r["opp"][k] for k in COUNTS]]
                     for r in fight["rounds"]]
    return out


def public_window(window: dict) -> dict:
    """A window without raw totals (rates already carry the information)."""
    return {k: v for k, v in window.items() if k != "totals"}


def _add(total: dict, key: str, value, weight: float) -> None:
    if value is None:
        total.setdefault("_missing", set()).add(key)
    else:
        total[key] = total.get(key, 0) + value * weight


def aggregate(fights: list[dict], weights: list[float] | None = None) -> dict:
    """Totals and rates over a set of fights (each from the fighter's perspective)."""
    weights = weights or [1.0] * len(fights)
    out = {"fights": len(fights), "W": 0, "L": 0, "D": 0, "NC": 0,
           "winsBy": {"ko": 0, "tko": 0, "ko_tko": 0, "sub": 0, "dec": 0, "dq": 0},
           "lossesBy": {"ko": 0, "tko": 0, "ko_tko": 0, "sub": 0, "dec": 0, "dq": 0},
           "titleFights": 0}
    own, opp, seconds, stat_fights = {}, {}, 0.0, 0
    pace = {"r1": [0.0, 0.0], "later": [0.0, 0.0]}  # [sig attempts, minutes]
    rounds_scored = rounds_won = rounds_10_8 = 0
    unsound = set()  # "target" / "position": a round whose parts do not add up to the strikes landed
    # strike = every KO, TKO and still-lumped KO/TKO together (what the ratings use); ko / tko = the split ones only
    w_fights = 0.0
    w_wins = {"strike": 0.0, "ko": 0.0, "tko": 0.0, "sub": 0.0}
    w_losses = {"strike": 0.0, "ko": 0.0, "tko": 0.0, "sub": 0.0}
    for fight, w in zip(fights, weights):
        if fight["outcome"] != "NC":
            w_fights += w
            tally = w_wins if fight["outcome"] == "W" else w_losses if fight["outcome"] == "L" else None
            if tally is not None:
                if fight["method"] in STRIKE_FINISHES:
                    tally["strike"] += w
                if fight["method"] in ("ko", "tko", "sub"):
                    tally[fight["method"]] += w
        out[fight["outcome"]] += 1
        out["titleFights"] += 1 if fight["titleFight"] else 0
        if fight["outcome"] == "W" and fight["method"] in out["winsBy"]:
            out["winsBy"][fight["method"]] += 1
        if fight["outcome"] == "L" and fight["method"] in out["lossesBy"]:
            out["lossesBy"][fight["method"]] += 1
        if fight["statsComplete"] and fight["rounds"]:
            stat_fights += 1
            for r in fight["rounds"]:
                for name, parts in (("target", ("head", "body", "leg")), ("position", ("distance", "clinch", "ground"))):
                    landed_parts = [r["own"].get(k + "Landed") for k in parts]
                    total = r["own"].get("sigLanded")
                    if (None in landed_parts and total is not None) or total is None or \
                            (None not in landed_parts and sum(landed_parts) != total):
                        unsound.add(name)
                seconds += r["seconds"] * w
                for key in COUNTS:
                    _add(own, key, r["own"][key], w)
                    _add(opp, key, r["opp"][key], w)
                bucket = pace["r1"] if r["round"] == 1 else pace["later"]
                if r["own"]["sigAttempted"] is not None:
                    bucket[0] += r["own"]["sigAttempted"]
                    bucket[1] += r["seconds"] / 60
        for judge in (fight["scorecards"] or {}).get("judges", []):
            for _, mine, theirs in judge["rounds"]:
                rounds_scored += 1
                rounds_won += 1 if mine > theirs else 0
                rounds_10_8 += 1 if mine - theirs >= 2 else 0
    decided = out["W"] + out["L"]
    finishes = sum(out["winsBy"][m] for m in STRIKE_FINISHES) + out["winsBy"]["sub"]
    out["statFights"] = stat_fights
    out["cageSeconds"] = round(seconds, 1)
    out["finishRate"] = round(finishes / out["W"], 4) if out["W"] else None
    out["winRate"] = round(out["W"] / decided, 4) if decided else None
    out["finishedLosses"] = sum(out["lossesBy"][m] for m in STRIKE_FINISHES) + out["lossesBy"]["sub"]
    # Recency-weighted finish shares (equal to plain shares when unweighted). koWinShare / koLossShare keep counting
    # every KO and TKO together, as the ratings always have (owner, 29 Nov 2026: "Keep KO+TKO"); the KO-only and
    # TKO-only shares sit beside them and feed no rating.
    def share(value):
        return round(value / w_fights, 4) if w_fights else None
    out["koWinShare"] = share(w_wins["strike"])
    out["subWinShare"] = share(w_wins["sub"])
    out["subLossShare"] = share(w_losses["sub"])
    out["koLossShare"] = share(w_losses["strike"])
    out["knockoutWinShare"], out["tkoWinShare"] = share(w_wins["ko"]), share(w_wins["tko"])
    out["knockoutLossShare"], out["tkoLossShare"] = share(w_losses["ko"]), share(w_losses["tko"])
    out["effectiveFights"] = round(sum(w for f, w in zip(fights, weights) if f["statsComplete"] and f["rounds"]), 3)

    def known(side, key):
        return key not in side.get("_missing", set()) and key in side

    def per(side, key, scale):
        return round(side[key] * scale / seconds, 3) if seconds and known(side, key) else None

    def ratio(a_side, a_key, b_side, b_key, invert=False, minimum=10):
        if not (known(a_side, a_key) and known(b_side, b_key)) or b_side[b_key] < minimum:
            return None
        value = a_side[a_key] / b_side[b_key]
        return round(1 - value if invert else value, 3)

    rates = {}
    if seconds:
        minutes = seconds / 60
        rates = {
            "slpm": per(own, "sigLanded", 60), "sapm": per(opp, "sigLanded", 60),
            "sigAttPm": per(own, "sigAttempted", 60),
            "strAcc": ratio(own, "sigLanded", own, "sigAttempted"),
            "strDef": ratio(opp, "sigLanded", opp, "sigAttempted", invert=True),
            "totalPm": per(own, "totalLanded", 60),
            "kd15": per(own, "knockdowns", 900), "kdAbs15": per(opp, "knockdowns", 900),
            "td15": per(own, "takedowns", 900), "tdAtt15": per(own, "takedownAttempts", 900),
            "tdAbs15": per(opp, "takedowns", 900),   # taken down per 15 min (wrestling defence, 2026-11-24)
            "tdAcc": ratio(own, "takedowns", own, "takedownAttempts", minimum=3),
            "tdDef": ratio(opp, "takedowns", opp, "takedownAttempts", invert=True, minimum=3),
            "sub15": per(own, "subAttempts", 900), "subAbs15": per(opp, "subAttempts", 900),
            "rev15": per(own, "reversals", 900),
            "ctrlShare": round(own["controlSec"] / seconds, 3) if known(own, "controlSec") else None,
            "ctrlAgainstShare": round(opp["controlSec"] / seconds, 3) if known(opp, "controlSec") else None,
            "diffPm": (round((own["sigLanded"] - opp["sigLanded"]) / minutes, 3)
                       if known(own, "sigLanded") and known(opp, "sigLanded") else None),
        }
        landed = [own.get(k + "Landed") if known(own, k + "Landed") else None for k in ("head", "body", "leg")]
        # Head, body and legs (and distance, clinch and ground) must add up to the strikes landed in every round
        # of the window. Some archived rounds do not, so their shares would be false: leave them out, never repair.
        if None not in landed and sum(landed) and "target" not in unsound:
            rates["target"] = {k: round(v / sum(landed), 3) for k, v in zip(("head", "body", "leg"), landed)}
        spots = [own.get(k + "Landed") if known(own, k + "Landed") else None for k in ("distance", "clinch", "ground")]
        if None not in spots and sum(spots) and "position" not in unsound:
            rates["position"] = {k: round(v / sum(spots), 3) for k, v in zip(("distance", "clinch", "ground"), spots)}
        r1, later = pace["r1"], pace["later"]
        if r1[1] >= 10 and later[1] >= 10 and r1[0]:
            # Output in later rounds relative to round one: 1.0 holds pace, <1 fades.
            rates["paceRetention"] = round((later[0] / later[1]) / (r1[0] / r1[1]), 3)
    out["rates"] = rates
    out["judging"] = ({"roundsScored": rounds_scored, "roundsWon": rounds_won,
                       "roundWinRate": round(rounds_won / rounds_scored, 4), "rounds10_8": rounds_10_8}
                      if rounds_scored else None)
    out["totals"] = {"own": {k: round(v, 2) for k, v in own.items() if k != "_missing"},
                     "opp": {k: round(v, 2) for k, v in opp.items() if k != "_missing"}}
    return out


def windows_for(history: list[dict], as_of: dt.date) -> dict:
    """history is newest-first, UFC only, from the fighter's perspective."""
    def within(months):
        cutoff = as_of - dt.timedelta(days=int(months * 30.44))
        return [f for f in history if (parse_date(f["date"]) or as_of) >= cutoff]
    return {
        "last5": aggregate(history[:5]),
        "last10": aggregate(history[:10]),   # R3 period view; a no-contest holds its chronological slot
        "l12": aggregate(within(12)),
        "l36": aggregate(within(36)),
        "career": aggregate(history),
        "weighted": weighted_window(history, as_of),
    }


def weighted_window(history: list[dict], as_of: dt.date) -> dict:
    ages = [(as_of - (parse_date(f["date"]) or as_of)).days for f in history]
    weights = [round(math.pow(0.5, max(age, 0) / HALF_LIFE_DAYS), 6) for age in ages]
    return aggregate(history, weights)


def official_divisions(path: Path | None = None) -> dict[str, dict]:
    """fighter slug -> {division, label, rank, champion} from data/ufc-divisions.json.

    A division is *dormant* when the snapshot holds no champion and no ranked fighters for it: the UFC
    keeps the roster page but runs no rankings there (women's featherweight, 2026-11 snapshot). Its
    roster is then a historical list, not where those fighters compete, so:
      * a fighter whose primary division is dormant is moved to another of their official divisions
        that is live (they are unranked in a dormant division by definition, so no rank is lost), and
      * with no live official division they are marked `dormant` and the caller falls back to the
        division of their latest labelled bout.
    If nothing parses as live the snapshot is trusted as it stands, so a parsing change cannot empty
    every division."""
    path = path or DATA / "ufc-divisions.json"
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    fighters = payload.get("fighters") or {}
    divisions = payload.get("divisions") or {}
    live = {slug for slug, d in divisions.items()
            if isinstance(d, dict) and (d.get("champion") or d.get("ranked"))}
    if not live:
        return fighters
    labels = {slug: d.get("label") for slug, d in divisions.items() if isinstance(d, dict)}
    out = {}
    for slug, entry in fighters.items():
        if not isinstance(entry, dict):
            continue
        primary = entry.get("division")
        if not primary or primary in live:
            out[slug] = entry
            continue
        instead = next((d for d in (entry.get("divisions") or []) if d in live), None)
        out[slug] = ({**entry, "division": instead, "label": labels.get(instead) or entry.get("label"),
                      "rank": None, "champion": False, "dormantDivision": primary}
                     if instead else {**entry, "dormant": True})
    return out


def weight_class_divisions(path: Path | None = None) -> dict[str, dict]:
    """fighter slug -> {division, ...} from data/ufc-bout-weight-classes.json (latest labelled bout)."""
    path = path or DATA / "ufc-bout-weight-classes.json"
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("fighters") or {}
    except (OSError, ValueError):
        return {}


def next_booked_divisions(as_of: dt.date, path: Path | None = None) -> dict[str, str]:
    """fighter slug -> division label of their next booked UFC bout on or after as_of (data/upcoming-cards.json).
    Only a named division counts: a catch weight or a bout with no division says nothing about where they compete."""
    path = path or DATA / "upcoming-cards.json"
    try:
        events = json.loads(path.read_text(encoding="utf-8")).get("events") or []
    except (OSError, ValueError):
        return {}
    out: dict[str, str] = {}
    for event in sorted((e for e in events if isinstance(e, dict)), key=lambda e: str(e.get("date") or "")):
        if event.get("sport") != "mma" or not re.match(r"ufc", str(event.get("promotion") or ""), re.I):
            continue
        if (parse_date(event.get("date")) or dt.date.min) < as_of:
            continue
        for bout in event.get("bouts") or []:
            label = (bout or {}).get("division")
            for name in (bout or {}).get("fighters") or []:
                slug = slugify(name)
                if slug and slug not in out:
                    out[slug] = label if label in KNOWN_DIVISION_LABELS else ""
    return {slug: label for slug, label in out.items() if label}


def division_slug(label: str | None) -> str | None:
    """'Women's Strawweight' -> 'womens-strawweight', matching the official division slugs.
    Moved to scripts/ufc_snapshot_scores.py (22 Nov) so the card scores build reads the same slugging; this name
    stays as a thin alias so nothing else in this file has to change."""
    return sc.division_slug(label)


def resolve_division(slug: str, name: str, official: dict, weight: dict, reviewed: dict,
                     booked: dict | None = None) -> dict:
    """Division for profiles, ratings and leaderboards, most authoritative first:
    1. the official UFC division roster (data/ufc-divisions.json), unless that division is dormant, or the fighter
       has moved: their latest labelled bout AND their next booked UFC bout are both in another division (owner,
       5 Dec 2026: Pereira read Light Heavyweight #4 while fighting at heavyweight). One fight up or down with
       nothing booked there (Holloway at welterweight, Zhang at flyweight) is not a move. A moved fighter gets
       source "moved", and the caller keeps their official ranking apart, labelled with its own division,
    2. the division of the fighter's latest labelled UFC bout (free UFCStats export),
    3. a reviewed profile's division (label only).
    One resolved division per fighter is the single source of truth: the card attribute scores read it
    back from the files written here, so no second rule can disagree with this one.
    Nothing is guessed: catch weights and unknown wording are never divisions upstream."""
    listed = official.get(slug) or {}
    latest = (weight.get(slug) or {}).get("division")
    if listed.get("division") and not listed.get("dormant"):
        moved = (latest and division_slug(latest) and division_slug(latest) != listed["division"]
                 and not listed.get("champion") and (booked or {}).get(slug) == latest)
        if moved:
            return {"label": latest, "slug": division_slug(latest), "source": "moved"}
        return {"label": listed.get("label"), "slug": listed["division"], "source": "official-roster"}
    if latest:
        return {"label": latest, "slug": division_slug(latest), "source": "latest-bout"}
    if listed.get("division"):   # dormant, and no labelled bout to fall back to
        return {"label": listed.get("label"), "slug": listed["division"], "source": "official-roster"}
    label = reviewed.get(norm(name))
    return {"label": label, "slug": division_slug(label) if label else None, "source": "reviewed" if label else None}


def known_divisions() -> dict[str, str]:
    """normalised name -> division label from reviewed profiles and the V3 snapshot (fallback)."""
    out = {}
    for path in sorted(DATA.glob("ufc-*-profiles.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        fighters = payload.get("fighters") or {}
        for key, f in (fighters.items() if isinstance(fighters, dict) else enumerate(fighters)):
            if isinstance(f, dict) and f.get("division") and f.get("name"):
                out[norm(f["name"])] = f["division"]
    try:
        for f in load("ufc-fighter-v3.json").get("fighters", {}).values():
            if f.get("division") and f.get("name"):
                out.setdefault(norm(f["name"]), f["division"])
    except (OSError, ValueError):
        pass
    return out


REPAIRS = DATA / "ufc-round-breakdown-repairs.json"
REPAIR_FIELDS = ("headLanded", "headAttempted", "bodyLanded", "bodyAttempted", "legLanded", "legAttempted",
                 "distanceLanded", "distanceAttempted", "clinchLanded", "clinchAttempted",
                 "groundLanded", "groundAttempted")


def load_repairs(path: Path | None = None) -> dict:
    """slug -> boutId -> round -> the twelve breakdown figures (see scripts/build-ufc-round-breakdown-repairs.py)."""
    try:
        return json.loads((path or REPAIRS).read_text(encoding="utf-8")).get("repairs") or {}
    except (OSError, ValueError):
        return {}


def apply_breakdown_repairs(fights: list, repairs: dict) -> int:
    """Replace a round's head/body/leg and distance/clinch/ground figures with the saved UFCStats ones, for the fighter
    they were saved for. The repair file only holds rounds whose archived parts did not add up and whose strikes
    landed and attempted agree with UFCStats, so nothing else in the round is touched. Returns rounds repaired."""
    done = 0
    for fight in fights:
        for corner in ("a", "b"):
            saved = (repairs.get(fight[corner]["slug"] or "") or {}).get(str(fight["boutId"]))
            if not saved:
                continue
            for r in fight["rounds"]:
                vals = saved.get(str(r["round"]))
                if vals and len(vals) == len(REPAIR_FIELDS):
                    r[corner] = {**r[corner], **dict(zip(REPAIR_FIELDS, vals))}
                    done += 1
    return done


CERTIFIED_CAREERS = DATA / "ufc-v4-certified-careers.json"
REGISTER = DATA / "ufc-independent-full-career-verification.json"


def certified_no_contests(fights: list, skipped: dict) -> list:
    """Official no-contests from the independent career register that the archive could not carry.

    The archive/collector path drops a bout with no recorded result (skipped["noResult"]), but a certified career
    (Stage 3) lists these as official no-contests with a UFCStats fight link. For FIGHTERS IN THE CERTIFIED LANE ONLY,
    a register no-contest that is not already among the fights (same opponent, date within a day) is added as a
    result-only NC: no rounds, no statistics, no winner, never rated. Nothing is estimated. Both fighters of a pair
    get the same record when both are certified. Returns the new fights.
    """
    try:
        listed = json.loads(CERTIFIED_CAREERS.read_text(encoding="utf-8"))
        register = json.loads(REGISTER.read_text(encoding="utf-8")).get("fighters") or {}
    except (OSError, ValueError):
        return []
    certified = (set(listed.get("certified") or {}) | set((listed.get("extension") or {}).get("certified") or {})
                 | set((listed.get("rolling") or {}).get("certified") or {}))
    by_name = {norm(e.get("fighterName")): slug for slug, e in register.items() if slug in certified}

    def have(slug_name: str, opponent: str, day: dt.date) -> bool:
        for f in fights:
            if f["method"] != "nc":
                continue
            names = {norm(f["a"]["name"]): f["b"]["name"], norm(f["b"]["name"]): f["a"]["name"]}
            d = parse_date(f["date"])
            if names.get(norm(slug_name)) is not None and norm(names[norm(slug_name)]) == norm(opponent) \
                    and d and abs((d - day).days) <= 1:
                return True
        return False

    out, seen = [], set()
    for slug in sorted(certified):
        entry = register.get(slug) or {}
        for bout in entry.get("bouts") or []:
            if bout.get("result") != "no_contest" or not bout.get("date"):
                continue
            day = parse_date(bout["date"])
            if day is None or have(entry["fighterName"], bout["opponent"], day):
                continue
            # A UFCStats fight link where the register has one; otherwise (a gap bout certified from the fighter's
            # official UFC.com page) a key from the date and the two names, the same for both fighters.
            fid = (str(bout["fightUrl"]).rstrip("/").rsplit("/", 1)[-1] if bout.get("fightUrl") else
                   bout["date"] + "-" + "-".join(sorted((norm(entry["fighterName"]), norm(bout["opponent"])))))
            if fid in seen:
                continue
            other = by_name.get(norm(bout["opponent"]))
            # The same no-contest can come from both fighters' entries under different keys (one with a UFCStats
            # link, one without): one fight per pair and day.
            pair = {slug, other or norm(bout["opponent"])}
            if any({o["a"]["slug"] or norm(o["a"]["name"]), o["b"]["slug"] or norm(o["b"]["name"])} == pair
                   and abs((parse_date(o["date"]) - day).days) <= 1 for o in out):
                continue
            seen.add(fid)
            out.append({
                "boutId": "ufcstats-" + fid, "date": bout["date"], "event": None, "titleFight": False, "mainEvent": False,
                "a": {"slug": slug, "name": entry["fighterName"], "id": None},
                "b": {"slug": other, "name": (register.get(other) or {}).get("fighterName") or bout["opponent"], "id": None},
                "winner": None, "method": "nc", "methodDetail": None, "endRound": None, "endTime": None, "seconds": None,
                "rounds": [], "statsComplete": False, "scorecards": None, "resultSource": "certified-register",
            })
    skipped["certifiedNoContest"] = len(out)
    return out



def source_method(text) -> str | None:
    """UFCStats method text (as the register keeps it in sourceMethod) -> the build's method code; unknown -> None."""
    t = str(text or "").lower()
    return ("ko_tko" if t.startswith("ko") or "tko" in t else "sub" if t.startswith("sub") else
            "dec" if t.startswith("decision") else "dq" if t.startswith("dq") or "disqualif" in t else None)


def certified_result_only_bouts(fights: list, skipped: dict) -> list:
    """Wins, losses and draws of a certified career that the archive does not hold (result only, never rated).

    For FIGHTERS IN THE CERTIFIED LISTS ONLY (data/ufc-v4-certified-careers.json: the 783 lane and the owner-approved
    extension cohort), a register bout that is not among the fights (same opponent, date within a day) is added with
    its official result and, where the register keeps the UFCStats method, its method. No rounds, no statistics, no
    round or time: nothing is estimated. These fights count in the record and career totals but are left out of every
    rating input (see build), so no published rating moves. A Road to UFC final (roadToUfcFinal) is carried the same
    way. No-contests stay with certified_no_contests. Both fighters of a pair get one fight when both are certified.
    """
    try:
        listed = json.loads(CERTIFIED_CAREERS.read_text(encoding="utf-8"))
        register = json.loads(REGISTER.read_text(encoding="utf-8")).get("fighters") or {}
    except (OSError, ValueError):
        return []
    certified = (set(listed.get("certified") or {}) | set((listed.get("extension") or {}).get("certified") or {})
                 | set((listed.get("rolling") or {}).get("certified") or {}))
    by_name = {norm(e.get("fighterName")): slug for slug, e in register.items() if slug in certified}
    # A certified slug may be filed under another slug in the stats build (statsAliases: stats slug -> certified slug).
    stats_slugs = {}
    for stats_slug, cert_slug in (listed.get("statsAliases") or {}).items():
        stats_slugs.setdefault(cert_slug, set()).add(stats_slug)

    def have(slug: str, bout: dict) -> bool:
        """A UFC fighter has at most one fight a day, so the fighter's own slug and the date (within a day) identify
        the bout; names are not compared (the register and the archive spell some names differently)."""
        own = {slug} | stats_slugs.get(slug, set())
        days = [d for d in (parse_date(bout.get("date")), parse_date(bout.get("independentEventSourceDate"))) if d]
        for f in fights:
            d = parse_date(f["date"])
            if d and (f["a"]["slug"] in own or f["b"]["slug"] in own) and any(abs((d - x).days) <= 1 for x in days):
                return True
        return False

    out, seen = [], set()
    for slug in sorted(certified):
        entry = register.get(slug) or {}
        for bout in entry.get("bouts") or []:
            result = bout.get("result")
            if result not in ("win", "loss", "draw") or not parse_date(bout.get("date")) or have(slug, bout):
                continue
            pair = sorted((norm(entry["fighterName"]), norm(bout["opponent"])))
            fid = (str(bout["fightUrl"]).rstrip("/").rsplit("/", 1)[-1] if bout.get("fightUrl") else
                   bout["date"] + "-" + "-".join(pair))
            if fid in seen:
                continue
            seen.add(fid)
            other = by_name.get(norm(bout["opponent"]))
            if other and have(other, bout):   # the opponent's file already holds this fight under another spelling
                other = None
            method = "draw" if result == "draw" else source_method(bout.get("sourceMethod"))
            out.append({
                "boutId": ("ufcstats-" if bout.get("fightUrl") else "certified-") + fid, "date": bout["date"],
                "event": None, "titleFight": False, "mainEvent": False,
                "a": {"slug": slug, "name": entry["fighterName"], "id": None},
                "b": {"slug": other, "name": (register.get(other) or {}).get("fighterName") or bout["opponent"], "id": None},
                "winner": None if result == "draw" else "a" if result == "win" else "b",
                "method": method, "methodDetail": None, "endRound": None, "endTime": None, "seconds": None,
                "rounds": [], "statsComplete": False, "scorecards": None, "resultSource": "certified-register",
            })
    skipped["certifiedResultOnly"] = len(out)
    return out


# UFC history since UFC 28 (owner, 30 Nov 2026: "Start from 2000, numbers can change, go ahead"), from
# data/ufc-history-fights.json (scripts/build-ufc-history-fights.py, the free UFCStats export). It fills the rounds of
# fights already here that have none, and adds the fights this build does not hold at all (mostly between fighters who
# have left the UFC). Archive-only bouts feed historical scores. Live ratings use the existing inputs and accept
# imported rounds only when both fighters match.
HISTORY = DATA / "ufc-history-fights.json"
HISTORY_START = "2000-11-17"
HISTORY_SOURCE = "ufcstats-history"
HISTORY_DATE_SLACK = 7   # days either side within which the same two fighters' fight is one fight (see apply_history)


# UFCStats spelling or ring name -> the saved record's spelling, reviewed against event and opponent.
# UFC documents José Souza / José Henrique on its Macau scorecards, and Tina Black on /athlete/valesca-machado.
HISTORY_NAME_ALIASES = {
    "Aleksei Kunchenko": "Alexey Kunchenko",
    "Alexandr Romanov": "Alexander Romanov",
    "Alatengheili": "Heili Alateng",
    "Ariane da Silva": "Ariane Lipski da Silva",
    "Cam Nelson": "Cameron Nelson",
    "Jose Delgado": "Jose Miguel Delgado",
    "Jose Souza": "Jose Henrique",
    "Josefine Knutsson": "Josefine Lindgren Knutsson",
    "Kai Kamaka": "Kai Kamaka III",
    "Marcus Buchecha": "Marcus Almeida",
    "Patricio Freire": "Patricio Pitbull",
    "Philip De Fries": "Phil De Fries",
    "Rafael Cerquiera": "Rafael Cerqueira",
    "Sean King III": "Sean King",
    "Tina Black": "Valesca Machado",
    "Tommy Gantt": "Thomas Gantt",
}


# The export has two fighters named Michael McDonald. These UFCStats bout IDs are the
# nine bouts of the bantamweight listed at https://www.ufc.com/athlete/michael-mcdonald.
MCDONALD_BANTAMWEIGHT_BOUTS = frozenset({
    "c67473192bda50d8", "556952a9520d0ae0", "52f77a9f9eb66ab7", "33a93002fef6c89d",
    "3dbf17b9946d26db", "8e41d022b55277ae", "00566b4d89565373", "a19d619f1b9bee7b",
    "08c6b88ac22717ed",
})


def name_keys(name) -> set:
    """A name's folded form and its sorted word tokens ("Jiri Prochazka" and "Prochazka Jiri" share a key)."""
    text = unicodedata.normalize("NFKD", re.sub(r"([a-z])([A-Z])", r"\1 \2", str(name or "")))
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    words = sorted(w for w in re.split(r"[^a-z0-9]+", text) if w)
    return {k for k in (norm(name), ":".join(words)) if k}


def five_minute_rounds(fmt) -> bool:
    """True for a format of five-minute rounds ("3 Rnd (5-5-5)", "3 Rnd + OT (5-5-5-5)")."""
    found = re.search(r"\(([\d-]+)\)", str(fmt or ""))
    return bool(found) and all(x == "5" for x in found.group(1).split("-"))


def slugify(name: str) -> str:
    text = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def history_rounds(record: dict, fields: list, swap: bool, end_round, end_time) -> list | None:
    """The export's rounds for one fight in build shape (corner a first after swap), or None if unusable."""
    lengths = round_lengths({"round": end_round, "time": end_time})
    rows = record.get("rounds") or []
    if lengths is None or len(rows) != len(lengths) or not five_minute_rounds(record.get("format")):
        return None
    out = []
    for i, (number, a, b) in enumerate(rows):
        sides = [clean_side(dict(zip(fields, x))) for x in ((b, a) if swap else (a, b))]
        if number != i + 1 or None in sides or any(x["controlSec"] is not None and x["controlSec"] > lengths[i] for x in sides):
            return None
        out.append({"round": number, "seconds": lengths[i], "a": sides[0], "b": sides[1]})
    return out


def apply_history(fights: list, skipped: dict, history: dict | None = None,
                  *, historical: bool = False) -> list:
    """Fill fights here that lack rounds and return the history fights this build does not hold (see HISTORY)."""
    if history is None:
        try:
            history = json.loads(HISTORY.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return []
    fields, shared = history.get("fields") or [], set(history.get("sharedNames") or [])
    by_day, slugs_by_key, slugs = {}, {}, set()
    for f in fights:
        by_day.setdefault(str(f["date"])[:10], []).append(f)
        for c in ("a", "b"):
            if f[c].get("slug"):
                slugs.add(f[c]["slug"])
                for k in name_keys(f[c]["name"]):
                    slugs_by_key.setdefault(k, set()).add(f[c]["slug"])
    count = {"historyFilled": 0, "historyAdded": 0, "historyKnownSides": 0, "historyUnresolved": 0,
             "historyAmbiguous": 0, "historyLinkedSides": 0}
    created = {}   # name key -> slug made here, so one departed fighter keeps one slug across fights
    aliases = {frozenset(name_keys(source)): name_keys(saved) for source, saved in HISTORY_NAME_ALIASES.items()}

    def history_name_keys(name):
        keys = name_keys(name)
        return keys | aliases.get(frozenset(keys), set())

    def matches(name, side):
        return bool(history_name_keys(name) & name_keys(side.get("name")))

    def resolve(name, fight_id):
        if name == "Michael McDonald":
            if fight_id not in MCDONALD_BANTAMWEIGHT_BOUTS:
                return None, False
            slug = "michael-mcdonald"
            slugs.add(slug)
            return slug, True
        keys = history_name_keys(name)
        found = set().union(*(slugs_by_key.get(k, set()) for k in keys))
        if len(found) == 1:
            return next(iter(found)), False
        if found or norm(name) in shared:
            return None, False   # two fighters answer to this name: never guessed
        made = next((created[k] for k in keys if k in created), None)
        if not made:
            made = slugify(name)
            if not made or made in slugs:
                made = (made or "fighter") + "-ufcstats"
            slugs.add(made)
            for k in keys:
                created[k] = made
        return made, True

    added = []
    for key, h in sorted((history.get("fights") or {}).items()):
        day = parse_date(h.get("date"))
        if not day or h["date"] < HISTORY_START or is_feeder_event(h.get("event")):
            continue
        # Card dates can differ across feeds. A nearby one-corner match is an unresolved identity,
        # unless both corners identify the same bout.
        near, partial = [], False
        for offset in range(-HISTORY_DATE_SLACK, HISTORY_DATE_SLACK + 1):
            for f in by_day.get((day + dt.timedelta(days=offset)).isoformat(), []):
                both = (matches(h["a"], f["a"]) and matches(h["b"], f["b"])) or (matches(h["a"], f["b"]) and matches(h["b"], f["a"]))
                if both:
                    near.append(f)
                elif abs(offset) <= 1 and any(matches(h[n], f[c]) for n in ("a", "b") for c in ("a", "b")):
                    partial = True
        if len(near) > 1 or (not near and partial):
            count["historyAmbiguous"] += 1
            continue
        if near:
            f = near[0]
            # A certified result-only fight names an opponent the archive never held (Holly Holm v Ronda Rousey, UFC 193;
            # owner, 3 Dec 2026: "Rouseys data looks incorrect"): give that side the slug the history uses for the same
            # name, so the fight reaches the opponent's own profile and record.
            swap0 = matches(h["a"], f["b"]) or matches(h["b"], f["a"])
            for c, name in (("a", h["b"] if swap0 else h["a"]), ("b", h["a"] if swap0 else h["b"])):
                keys = history_name_keys(name) if historical else name_keys(name)
                if not f[c].get("slug") and keys & name_keys(f[c]["name"]):
                    made, _new = resolve(name, h.get("fightId"))
                    if made:
                        f[c]["slug"] = made
                        for k in name_keys(f[c]["name"]):
                            slugs_by_key.setdefault(k, set()).add(made)
                        count["historyLinkedSides"] = count.get("historyLinkedSides", 0) + 1
            if f["statsComplete"] or not h.get("rounds") or (f.get("endRound") not in (None, h.get("round"))):
                continue
            swap = matches(h["a"], f["b"]) or matches(h["b"], f["a"])
            rounds = history_rounds(h, fields, swap, f.get("endRound") or h.get("round"), f.get("endTime") or h.get("time"))
            if rounds is None:
                continue
            if f.get("endRound") is None:
                f["endRound"], f["endTime"] = h.get("round"), h.get("time")
            f["seconds"] = sum(r["seconds"] for r in rounds)
            f["method"] = f.get("method") or h.get("method")
            f["rounds"], f["statsComplete"], f["roundsSource"] = rounds, True, "ufcstats"
            count["historyFilled"] += 1
            continue
        sid = h.get("fightId")
        (sa, new_a), (sb, new_b) = resolve(h["a"], sid), resolve(h["b"], sid)
        if not sa or not sb or sa == sb or h.get("winner") is None:
            count["historyUnresolved"] += 1
            continue
        rounds = history_rounds(h, fields, False, h.get("round"), h.get("time")) if h.get("rounds") else None
        lengths = round_lengths({"round": h.get("round"), "time": h.get("time")})
        fight = {
            "boutId": "ufcstats-" + (h.get("fightId") or key), "date": h["date"], "event": h.get("event"),
            "titleFight": bool(h.get("title")), "mainEvent": bool(h.get("main")),
            "a": {"slug": sa, "name": h["a"], "id": None}, "b": {"slug": sb, "name": h["b"], "id": None},
            "winner": h["winner"] if h["winner"] in ("a", "b") else None,
            "method": h.get("method"), "methodDetail": None, "endRound": h.get("round"), "endTime": h.get("time"),
            "seconds": sum(lengths) if lengths and five_minute_rounds(h.get("format")) else None,
            "rounds": rounds or [], "statsComplete": bool(rounds), "scorecards": None,
            "resultSource": HISTORY_SOURCE, "weightClass": h.get("weightClass"),
        }
        for c, made in (("a", new_a), ("b", new_b)):
            if not made:
                count["historyKnownSides"] += 1
            for k in name_keys(fight[c]["name"]):
                slugs_by_key.setdefault(k, set()).add(fight[c]["slug"])
        by_day.setdefault(h["date"], []).append(fight)
        added.append(fight)
        count["historyAdded"] += 1
    skipped.update(count)
    return added


ROUND_OVERRIDES = DATA / "ufc-round-overrides.json"


def apply_round_overrides(fights: list, skipped: dict, doc: dict | None = None) -> int:
    """Use UFCStats' rounds for the few fights whose archived rounds are known to be wrong (data/ufc-round-overrides.json,
    each entry reviewed with its reason; owner, 1 Dec 2026: "Prefer UFCStats"). The archive file is the collector's and
    is never edited. A fight is matched by date and both fighters' names; its rounds are replaced only when the override
    measures every round fought, in five-minute rounds. Unlike history-filled rounds these feed the ratings: they
    correct numbers the ratings already read."""
    if doc is None:
        try:
            doc = json.loads(ROUND_OVERRIDES.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return 0
    fields, done = doc.get("fields") or [], 0
    for o in (doc.get("fights") or {}).values():
        for f in fights:
            if str(f["date"])[:10] != o["date"]:
                continue
            names = (name_keys(f["a"]["name"]), name_keys(f["b"]["name"]))
            ka, kb = name_keys(o["fighterA"]), name_keys(o["fighterB"])
            if names[0] & ka and names[1] & kb:
                swap = False
            elif names[0] & kb and names[1] & ka:
                swap = True
            else:
                continue
            rounds = history_rounds(o, fields, swap, f.get("endRound") or o.get("round"), f.get("endTime") or o.get("time"))
            if rounds:
                f["rounds"], f["statsComplete"], f["roundsOverride"] = rounds, True, "ufcstats"
                done += 1
    skipped["roundOverrides"] = done
    return done


def is_rated(fight: dict, *, archive: bool = False) -> bool:
    """Historical replay counts archive bouts. Both paths require verified rounds for certified results."""
    if fight.get("resultSource") == HISTORY_SOURCE:
        return archive
    return not (fight.get("resultSource") == "certified-register" and fight.get("outcome") != "NC"
                and not fight.get("roundsSource"))


def unmeasured(fight: dict) -> dict:
    """A fight as the ratings see it. Rounds the UFC history filled in are UFCStats' own round statistics, so since
    4 Dec 2026 the ratings read them like any other measured fight (they used to be taken back out)."""
    return fight


def pre_ufc_priors() -> dict:
    """Starting ratings from each fighter's pre-UFC record: overall record (data/ufc-overall-records.json, all
    promotions) minus the UFC record. That difference does not change when a new UFC fight is added, so reading the
    committed file here (it is built from this build's output) causes no churn. Fighters without one start at 1500."""
    path = DATA / "ufc-overall-records.json"
    if not path.exists():
        return {}
    records = {}
    for slug, r in (json.loads(path.read_text(encoding="utf-8")).get("records") or {}).items():
        u = r.get("ufc") or {}
        w, l = r.get("W", 0) - u.get("W", 0), r.get("L", 0) - u.get("L", 0)
        if w >= 0 and l >= 0:
            records[slug] = (w, l)
    return ufc_ratings.pre_ufc_priors(records)


def results_bouts(per_fighter: dict, *, historical: bool = False) -> list[dict]:
    """Every archived UFC bout once, from one corner, for the results rating. Uses all fighters, including those
    who have left the UFC, so a win over a since-retired fighter still counts."""
    out, seen = [], set()
    for slug, entry in per_fighter.items():
        for f in entry["history"]:
            if f["boutId"] in seen or not f.get("opponentSlug") or not f.get("date"):
                continue
            if not is_rated(f, archive=historical):
                continue
            seen.add(f["boutId"])
            out.append({"boutId": f["boutId"], "date": f["date"], "a": slug, "b": f["opponentSlug"],
                        "outcome": f["outcome"], "method": f["method"], "methodDetail": f.get("methodDetail"),
                        "titleFight": bool(f.get("titleFight"))})
    return out


def bout_weight_labels(path: Path | None = None) -> dict[str, str]:
    """boutId -> weight-class label from data/ufc-bout-weight-classes.json."""
    path = path or DATA / "ufc-bout-weight-classes.json"
    try:
        return {str(k): v for k, v in (json.loads(path.read_text(encoding="utf-8")).get("bouts") or {}).items()}
    except (OSError, ValueError):
        return {}


def rating_pools(computed: dict, labels: dict[str, str]) -> dict[str, str]:
    """slug -> "women" or "men" for the rating pools (scripts/ufc_ratings.py). A fighter is a woman when their resolved
    division is a women's one, or, with no division, when any of their bouts is labelled a women's weight class, or, with
    no labelled bout either, when most of their opponents are women (women only fight women in the UFC). Nothing else is
    guessed: a fighter with no evidence stays in the men's pool, as before."""
    def own(slug, c):
        if str(c.get("divisionSlug") or "").startswith("womens-"):
            return "women"
        if c.get("divisionSlug"):
            return "men"
        known = [labels[str(f["boutId"])] for f in c["history"] if str(f["boutId"]) in labels]
        if any(str(x).startswith("Women") for x in known):
            return "women"
        return "men" if known else None
    pools = {slug: own(slug, c) for slug, c in computed.items()}
    for slug, c in computed.items():
        if pools[slug] is None:
            seen = [pools.get(f.get("opponentSlug")) for f in c["history"]]
            seen = [x for x in seen if x]
            pools[slug] = "women" if seen and seen.count("women") * 2 > len(seen) else "men"
    return pools


def prepare_fights(repairs: bool = True, history: bool = True, *, historical: bool = False) -> tuple[list, dict]:
    archive = load("ufc-research-archive.json")["fights"]
    bouts = load("ufcalendar-rich-progress.json")["bouts"]
    judging = load("ufcalendar-judging-research.json").get("decisions", {})
    showcases = attested_showcase_ids()
    fights, skipped = [], {"noResult": 0, "unaligned": 0, "unresolved": 0, "feederSeries": 0}
    for record in archive.values():
        if str(record.get("promotion", "")).upper() != "UFC":
            continue
        bout = bouts.get(str((record.get("sources") or {}).get("ufcalendar", {}).get("id")))
        if not bout or bout.get("org") != "ufc":
            skipped["noResult"] += 1
            continue
        if out_of_scope(bout, showcases):
            skipped["feederSeries"] += 1
            continue
        fight = build_fight(record, bout, judging.get(str(bout["id"])))
        if fight is None:
            skipped["unaligned"] += 1
            continue
        fights.append(fight)
    collected_to = max((d for d in (parse_date(f["date"]) for f in fights) if d), default=None)
    fights += results_only_fights(results_rows(), bouts, archive, collected_to, skipped, showcases)
    fights += certified_no_contests(fights, skipped)
    fights += certified_result_only_bouts(fights, skipped)
    apply_round_overrides(fights, skipped)
    if history:
        fights += apply_history(fights, skipped, historical=True) if historical else apply_history(fights, skipped)
    skipped["breakdownRoundsRepaired"] = apply_breakdown_repairs(fights, load_repairs()) if repairs else 0
    apply_display_names(fights)
    return fights, skipped


def build(as_of: dt.date, out_dir: Path | None, parity_out: Path | None = None, repairs: bool = True,
          before: dt.date | None = None, history: bool = True, *, historical_fights: list | None = None) -> dict:
    historical = historical_fights is not None
    fights, skipped = (historical_fights, {}) if historical else prepare_fights(repairs, history)
    divisions = known_divisions()
    official = official_divisions()
    weight = weight_class_divisions()
    weight_labels = bout_weight_labels()
    # Where a fighter is booked next: only for today's build, not a historical or research rebuild.
    booked = next_booked_divisions(as_of) if before is None and not historical else {}
    if before is not None:   # research only (R4 calibration): the stats as they stood on this day, fights from it on left out
        fights = [f for f in fights if (parse_date(f["date"]) or before) < before]

    per_fighter: dict[str, dict] = {}
    for fight in fights:
        for corner in ("a", "b"):
            slug = fight[corner]["slug"]
            if not slug:
                continue
            entry = per_fighter.setdefault(slug, {"name": fight[corner]["name"], "history": []})
            entry["history"].append(side_view(fight, corner))

    active_cutoff = as_of - dt.timedelta(days=int(ACTIVE_MONTHS * 30.44))
    # Pass 1: windows for every active fighter. Pass 2: rate the whole roster.
    computed = {}
    for slug, entry in sorted(per_fighter.items()):
        history = sorted(entry["history"], key=lambda f: (f["date"] or "", f["boutId"]), reverse=True)
        last = parse_date(history[0]["date"]) if history else None
        if not last or last < active_cutoff:
            continue
        listed = official.get(slug) or {}
        division = resolve_division(slug, entry["name"], official, weight, divisions, booked)
        ranking = None
        if division["source"] == "moved":
            # Unranked in the division they fight in now: no "UFC #4" beside heavyweights. The official ranking
            # stays on the profile under its own division ("Ranked #4 · UFC light heavyweight ranking").
            if listed.get("rank"):
                ranking = {"rank": listed["rank"], "division": listed.get("label")}
            listed = {}
        computed[slug] = {"entry": entry, "history": history, "windows": windows_for(history, as_of),
                          "listed": listed, "officialRanking": ranking, "division": division["label"],
                          "divisionSlug": division["slug"], "divisionSource": division["source"]}
    # A certified result-only win/loss/draw feeds the rating once its measured rounds are linked.
    rate_inputs = {}
    born_path = DATA / "ufc-fighter-born.json"   # birth dates for the rating's age adjustment (scripts/ufc_ratings.py)
    born_file = json.loads(born_path.read_text(encoding="utf-8")) if born_path.exists() else {}
    born, heights = born_file.get("fighters") or {}, born_file.get("heightInches") or {}
    pools = rating_pools(computed, weight_labels)
    for slug, c in computed.items():
        if historical:
            h = [f for f in c["history"] if is_rated(f, archive=True)]
            w = weighted_window(h, as_of)
        else:
            h = [unmeasured(f) for f in c["history"] if is_rated(f)]
            same = len(h) == len(c["history"]) and not any(f.get("roundsSource") for f in c["history"])
            w = c["windows"]["weighted"] if same else weighted_window(h, as_of)
        rate_inputs[slug] = {"window": w, "history": h, "divisionSlug": c["divisionSlug"], "born": born.get(slug),
                             "height": heights.get(slug), "pool": pools[slug]}
    bouts = results_bouts(per_fighter, historical=True) if historical else results_bouts(per_fighter)
    priors = pre_ufc_priors()
    ratings = ufc_ratings.rate_roster(rate_inputs, bouts, as_of.isoformat(), priors)
    ufc_ratings.division_standing(ratings, {slug: x["divisionSlug"] for slug, x in rate_inputs.items()})
    if historical:
        return ratings

    out_dir.mkdir(parents=True, exist_ok=True)
    fighter_dir = out_dir / "fighters"
    fighter_dir.mkdir(exist_ok=True)
    for old in fighter_dir.glob("*.json"):
        old.unlink()

    rating_windows = windowed_ratings(rate_inputs, bouts, priors, as_of)
    changes = rating_changes(ratings, as_of)

    if parity_out:  # inputs + Python raw composites for tests/ufc-ratings-parity.cjs
        rows = []
        for slug, c in computed.items():
            w = rate_inputs[slug]["window"]
            if w.get("statFights", 0) >= ufc_ratings.MIN_STAT_FIGHTS and w.get("rates"):
                rows.append({"slug": slug, "statFights": w["statFights"], "rates": w["rates"],
                             "window": {"koWinShare": w.get("koWinShare"), "subWinShare": w.get("subWinShare"),
                                        "subLossShare": w.get("subLossShare"), "koLossShare": w.get("koLossShare")},
                             # defence too: no longer a rated skill, but the fight-card tiles still use it
                             "raw": {k: ufc_ratings.raw_skill(w["rates"], w, k)
                                     for k in (*ufc_ratings.SKILLS, "defence")}})
        parity_out.write_text(json.dumps(rows), encoding="utf-8")

    index_rows = {}
    for slug, c in computed.items():
        entry, history, windows, listed, division = c["entry"], c["history"], c["windows"], c["listed"], c["division"]
        rating = ratings.get(slug)
        if rating is not None:
            rating = {**rating, "change": {k: (v["fighters"].get(slug) or [None])[0] for k, v in changes.items()}}
        profile = {"schema": SCHEMA, "asOf": as_of.isoformat(), "slug": slug, "name": entry["name"],
                   "division": division, "divisionSlug": c["divisionSlug"], "divisionSource": c["divisionSource"],
                   "officialRank": listed.get("rank"), "champion": bool(listed.get("champion")),
                   **({"officialRanking": c["officialRanking"]} if c.get("officialRanking") else {}),
                   "lastFight": history[0]["date"], "roundFields": list(COUNTS),
                   "ratings": rating,
                   "ratingHistory": rating_timeline(slug, (rating or {}).get("pool"), history,
                                                    (as_of.isoformat(), (rating or {}).get("overall") if (rating or {}).get("eligible") else None)),
                   "windows": {k: public_window(v) for k, v in windows.items()},
                   "fights": [compact_fight(f) for f in history]}
        (fighter_dir / f"{slug}.json").write_text(json.dumps(profile, separators=(",", ":")), encoding="utf-8")
        index_rows[slug] = {
            "name": entry["name"], "division": division, "divisionSlug": c["divisionSlug"],
            "officialRank": listed.get("rank"), "champion": bool(listed.get("champion")),
            "lastFight": history[0]["date"],
            "ufc": [windows["career"]["W"], windows["career"]["L"], windows["career"]["D"], windows["career"]["NC"]],
            "fights": {k: windows[k]["fights"] for k in WINDOWS if k != "weighted"},
            "statFights": {k: windows[k]["statFights"] for k in WINDOWS if k != "weighted"},
            "cageSeconds": {k: windows[k]["cageSeconds"] for k in WINDOWS if k != "weighted"},
            # Arrays in INDEX_RATES order (see "rateFields"); null = not measured.
            "rates": {k: [windows[k]["rates"].get(m) for m in INDEX_RATES] for k in WINDOWS},
            "finishRate": windows["career"]["finishRate"],
            "roundWinRate": (windows["career"]["judging"] or {}).get("roundWinRate"),
            # [overall, striking, grappling, wrestling, form]: overall is the BEFN score out of 100 (50 = median
            # established fighter), the three skills are roster percentiles, form is out of 100; then the same three
            # skills as division percentiles.
            "rating": None if not rating else [None] * (1 + len(ufc_ratings.SKILLS)) + [rating["form"]["score"]] if rating.get("provisional") else
                      [rating["overall"]] + [rating["skills"][k]["roster"] for k in ufc_ratings.SKILLS] + [rating["form"]["score"]],
            "divisionRating": None if not rating else [None] * len(ufc_ratings.SKILLS) if rating.get("provisional") else
                              [rating["skills"][k]["division"] for k in ufc_ratings.SKILLS],
        }

    index = {
        "schema": SCHEMA, "asOf": as_of.isoformat(),
        "windows": {"last5": "Last 5 UFC fights", "l12": "Last 12 months", "l36": "Last 36 months",
                    "career": "UFC career", "weighted": "Career, recent fights weighted (18-month half-life)"},
        "source": {"fights": len(fights), "fightsWithRoundStats": sum(1 for f in fights if f["statsComplete"]),
                   "fightsWithScorecards": sum(1 for f in fights if f["scorecards"]), "skipped": skipped},
        "activeMonths": ACTIVE_MONTHS, "rateFields": list(INDEX_RATES),
        "ratingFields": ["overall", *ufc_ratings.SKILLS, "form"],
        "ratingRules": {"window": "weighted", "minStatFights": ufc_ratings.MIN_STAT_FIGHTS,
                        "minDivisionPeers": ufc_ratings.MIN_DIVISION_PEERS, "scale": "percentile",
                        "overallScale": "score-100", "overallCentre": 50, "scoreDivisor": ufc_ratings.SCORE_DIVISOR,
                        "model": ufc_ratings.MODEL},
        "divisionCoverage": {"withDivision": sum(1 for r in index_rows.values() if r["divisionSlug"]),
                             "officialRoster": sum(1 for c in computed.values() if c["divisionSource"] == "official-roster"),
                             "latestBout": sum(1 for c in computed.values() if c["divisionSource"] == "latest-bout"),
                             "reviewed": sum(1 for c in computed.values() if c["divisionSource"] == "reviewed")},
        "fighters": index_rows,
    }
    (out_dir / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    # Small name -> slug map so a profile can load its one fighter file.
    names = {}
    for slug, row in index_rows.items():
        names.setdefault(norm(row["name"]), slug)
    rated = sum(1 for row in index_rows.values()  # skill slots only, not form (Defence left the skills on 2026-11-24)
                if row["rating"] and any(v is not None for v in row["rating"][1:1 + len(ufc_ratings.SKILLS)]))
    rated_by_pool = {pool: sum(1 for slug, row in index_rows.items()
                               if row["rating"] and any(v is not None for v in row["rating"][1:1 + len(ufc_ratings.SKILLS)])
                               and (ratings.get(slug) or {}).get("pool") == pool) for pool in ufc_ratings.POOLS}
    (out_dir / "names.json").write_text(json.dumps({"schema": SCHEMA, "asOf": as_of.isoformat(), "rated": rated,
                                                    "ratedByPool": rated_by_pool, "names": names},
                                                   separators=(",", ":"), sort_keys=True), encoding="utf-8")
    (out_dir / "divisions.json").write_text(json.dumps(division_averages(index_rows, as_of), separators=(",", ":")),
                                            encoding="utf-8")
    leaderboards = build_leaderboards(computed, ratings, as_of, rating_windows, changes)
    (out_dir / "leaderboards.json").write_text(json.dumps(leaderboards, separators=(",", ":"), ensure_ascii=False),
                                               encoding="utf-8")
    totals = build_totals(computed, leaderboards, as_of)
    write_departed_profiles(out_dir, per_fighter, computed, fights, weight_labels, as_of)
    totals["countryGoat"] = build_country_goat(out_dir, per_fighter, computed, ratings, fights, weight_labels)
    (out_dir / "totals.json").write_text(json.dumps(totals, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    alltime = build_alltime(per_fighter, computed, fights, weight_labels, as_of)
    (out_dir / "alltime.json").write_text(json.dumps(alltime, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (out_dir / "records.json").write_text(json.dumps(build_profile_records(alltime), separators=(",", ":"),
                                                     ensure_ascii=False), encoding="utf-8")
    write_former_search_index(out_dir, as_of)
    # Oddities boards (owner, 10 Dec 2026), from the fighter files written above.
    from ufc_oddities import write_oddities
    write_oddities(out_dir)
    return index


def write_former_search_index(out_dir: Path, as_of: dt.date) -> None:
    """data/ufc-stats/former-search.json: each departed fighter's career-high BEFN score and the year they reached it,
    read from careerHighs.score in their departed/<slug>.json, so the Fighters hub search (assets/fighters-hub.js) shows
    "peak <year>" like the all-time board without loading 1,600+ profile files (owner, 2 Dec 2026: "the BEFN rating
    should be their peak career rating" for retired fighters). A fighter never rated (under 3 UFC fights) is left out."""
    out = {}
    for p in sorted((out_dir / "departed").glob("*.json")):
        high = (json.loads(p.read_text(encoding="utf-8")).get("careerHighs") or {}).get("score")
        if high and high[0] is not None and high[1]:
            out[p.stem] = [high[0], int(str(high[1])[:4])]
    (out_dir / "former-search.json").write_text(json.dumps(
        {"schema": SCHEMA, "asOf": as_of.isoformat(), "fields": ["peak", "peakYear"], "fighters": out},
        separators=(",", ":"), sort_keys=True), encoding="utf-8")


# Leaderboards: one row per qualifying fighter per window, values in BOARD_STATS order.
BOARD_MIN_FIGHTS = 3          # complete-stat UFC fights in the window
BOARD_MIN_SECONDS = 15 * 60   # and at least 15 minutes of cage time, so a few quick finishes cannot top a rate board
BOARD_STATS = (
    # id, label, group, unit, lower is better, source
    ("slpm", "Significant strikes landed per minute", "Striking", "rate", False, "rate"),
    ("diffPm", "Strike differential per minute", "Striking", "signed", False, "rate"),
    ("strAcc", "Significant strike accuracy", "Striking", "pct", False, "rate"),
    ("kd15", "Knockdowns per 15 minutes", "Striking", "rate", False, "rate"),
    ("td15", "Takedowns per 15 minutes", "Grappling", "rate", False, "rate"),
    ("tdAcc", "Takedown accuracy", "Grappling", "pct", False, "rate"),
    ("sub15", "Submission attempts per 15 minutes", "Grappling", "rate", False, "rate"),
    ("ctrlShare", "Control time (share of fight time)", "Grappling", "pct", False, "rate"),
    ("sapm", "Significant strikes absorbed per minute", "Defence", "rate", True, "rate"),
    ("strDef", "Significant strike defence", "Defence", "pct", False, "rate"),
    ("tdDef", "Takedown defence", "Defence", "pct", False, "rate"),
    ("kdAbs15", "Knockdowns absorbed per 15 minutes", "Defence", "rate", True, "rate"),
    ("ctrlAgainstShare", "Time controlled by opponents", "Defence", "pct", True, "rate"),
    ("finishRate", "Wins by KO/TKO or submission", "Finishing", "pct", False, "window"),
    ("roundWinRate", "Rounds won on the judges' cards", "Finishing", "pct", False, "judging"),
    ("paceRetention", "Output after round 1 vs round 1", "Pace", "pct", False, "rate"),
)
BOARD_WINDOWS = ("last5", "l12", "l24", "l36", "career")
# Totals boards (owner, 30 Nov 2026: "career totals as well"): plain counts per window, no minimum, since a total
# already rewards volume. Results count every UFC fight; strikes, knockdowns, takedowns and time count only fights with
# full round statistics, so a fighter whose early fights were never measured shows fewer (the row says how many).
TOTAL_STATS = (
    # id, label, group, unit, basis ("fights": every fight; "stat": fights with full statistics)
    ("winsTotal", "UFC wins", "Results", "count", "fights"),
    ("koWinsTotal", "KO/TKO wins", "Results", "count", "fights"),
    ("subWinsTotal", "Submission wins", "Results", "count", "fights"),
    ("sigLandedTotal", "Significant strikes landed", "Striking", "count", "stat"),
    ("sigAbsorbedTotal", "Significant strikes absorbed", "Striking", "count", "stat"),
    ("knockdownsTotal", "Knockdowns scored", "Striking", "count", "stat"),
    ("takedownsTotal", "Takedowns landed", "Grappling", "count", "stat"),
    ("controlTotal", "Control time", "Grappling", "time", "stat"),
    # Losing records (owner, 4 Dec 2026: "negative records as well like most times knocked out or submitted, most
    # losses, consecutive losses"). Kept after the others so every existing column keeps its place; the boards show
    # them as their own "Losing records" group.
    ("lossesTotal", "UFC losses", "Losing records", "count", "fights"),
    ("koLossesTotal", "Times stopped by KO/TKO", "Losing records", "count", "fights"),
    ("subLossesTotal", "Times submitted", "Losing records", "count", "fights"),
    ("lossStreakTotal", "Most losses in a row", "Losing records", "count", "fights"),
    ("knockedDownTotal", "Times knocked down", "Losing records", "count", "stat"),
    # Owner, 4 Dec 2026 (evening): times taken down, fights with full statistics only.
    ("takenDownTotal", "Times taken down", "Losing records", "count", "stat"),
    # Owner, 5 Dec 2026 ("Keep Losing records only"): time controlled by opponents was a Grappling total; it moves here
    # so it shows once, beside the other losing records. Columns are read by id, so the move changes no other board.
    ("controlledTotal", "Time controlled by opponents", "Losing records", "time", "stat"),
)
FACT_STOPPED_MIN = 15   # "never stopped" needs this many UFC fights
FACT_NO_DECISION_MIN = 8  # "never needed the judges" needs this many wins
FACT_COMPLETE_MIN = 8   # "top 10 on most boards" needs this many measured fights, so a 3-fight start cannot lead it


def loss_streak(fights: list[dict]) -> int:
    """Longest run of losses in a row (owner, 4 Dec 2026: "negative records ... consecutive losses"), oldest fight first.
    A no contest is not a result, so it neither extends nor ends a run; a win or a draw ends it."""
    run = longest = 0
    for fight in sorted(fights, key=lambda f: (str(f.get("date") or ""), str(f.get("boutId") or ""))):
        if fight["outcome"] == "L":
            run += 1
            longest = max(longest, run)
        elif fight["outcome"] != "NC":
            run = 0
    return longest


def window_totals(w: dict, fights: list[dict] | None = None) -> list:
    """The TOTAL_STATS values of one aggregate() window, in order (whole numbers; time in seconds). fights: the window's
    own fights, for the losing-run count."""
    own, opp = w["totals"]["own"], w["totals"]["opp"]
    strike = sum(w["winsBy"][m] for m in STRIKE_FINISHES)
    vals = {"winsTotal": w["W"], "koWinsTotal": strike, "subWinsTotal": w["winsBy"]["sub"],
            "sigLandedTotal": own.get("sigLanded", 0), "sigAbsorbedTotal": opp.get("sigLanded", 0),
            "knockdownsTotal": own.get("knockdowns", 0), "takedownsTotal": own.get("takedowns", 0),
            "controlTotal": own.get("controlSec", 0), "controlledTotal": opp.get("controlSec", 0),
            "lossesTotal": w["L"], "koLossesTotal": sum(w["lossesBy"][m] for m in STRIKE_FINISHES),
            "subLossesTotal": w["lossesBy"]["sub"], "lossStreakTotal": loss_streak(fights or []),
            "knockedDownTotal": opp.get("knockdowns", 0), "takenDownTotal": opp.get("takedowns", 0)}
    return [int(round(vals[t[0]])) for t in TOTAL_STATS]


def clock(seconds: int) -> str:
    """Seconds as "2h 27m" (or "47m" under an hour)."""
    h, m = divmod(int(round(seconds / 60)), 60)
    return f"{h}h {m:02d}m" if h else f"{m}m"


def board_top_tens(rows: list, min_fights: int) -> dict:
    """fighter position -> stat boards (BOARD_STATS ids) where they place top 10 among rows with min_fights+.
    Ranks are tie-aware; a board where ties put more than 12 fighters in the top 10 (for example the many fighters
    never knocked down) is skipped, because a place there says little. Returns {places, boards used}."""
    rows = [r for r in rows if r[1] >= min_fights]
    places, used = {}, []
    for i, (stat, *_rest) in enumerate(BOARD_STATS):
        lower = BOARD_STATS[i][4]
        vals = [(r[2 + i], r[0]) for r in rows if r[2 + i] is not None]
        vals.sort(key=lambda t: t[0], reverse=not lower)
        if len(vals) < 10:
            continue
        cut = vals[9][0]
        top = [f for v, f in vals if (v <= cut if lower else v >= cut)]
        if len(top) > 12:
            continue
        used.append(stat)
        for f in top:
            places.setdefault(f, []).append(stat)
    return {"places": places, "boards": used}


def build_facts(fighters: list, totals: dict, board_rows: dict, as_of: dt.date, pool: str = "active") -> list:
    """Record-book lines worked out from the totals, so they stay true as the data changes. Each fact is
    {id, big, label, text, fighters}; text names fighters as {0}, {1} (indexes into the fact's fighters list) for the
    page to turn into links. A fact whose condition no longer holds is left out, never reworded by hand.
    pool "active" speaks of the fighters active in the last three years, "alltime" of every UFC fighter since UFC 28."""
    who = "active UFC fighter" if pool == "active" else "UFC fighter since 2000"
    others = "other active " if pool == "active" else "other "
    ids = [t[0] for t in TOTAL_STATS]
    career = {r[0]: r for r in totals.get("career", [])}

    def col(key):
        return 3 + ids.index(key)

    def leaders(key, window="career"):
        rows = [r for r in totals.get(window, []) if r[col(key)] > 0]
        return sorted(rows, key=lambda r: (-r[col(key)], fighters[r[0]][1]))

    facts = []

    def lead_fact(fid, key, label, fmt=lambda v: f"{v:,}"):
        top = leaders(key)
        if len(top) < 2:
            return None
        a, b = top[0], top[1]
        va, vb = a[col(key)], b[col(key)]
        if va == vb:
            text = "{0} and {1} share the most of any " + who + "."
        elif va >= 1.5 * vb:
            text = "{0}: " + f"{va / vb:.1f}".rstrip("0").rstrip(".") + " times the next best, {1} (" + fmt(vb) + ")."
        else:
            text = "{0} leads every " + who + ". Next: {1}, " + fmt(vb) + "."
        return {"id": fid, "big": fmt(va), "label": label, "text": text, "fighters": [a[0], b[0]]}

    for fact in (lead_fact("sigLanded", "sigLandedTotal", "significant strikes landed"),
                 lead_fact("takedowns", "takedownsTotal", "takedowns"),
                 lead_fact("control", "controlTotal", "in control of opponents", clock),
                 lead_fact("subWins", "subWinsTotal", "submission wins")):
        if fact:
            facts.append(fact)
    # Most KO/TKO wins, and whether the same fighter has also been stopped by strikes the most.
    ko = leaders("koWinsTotal")
    if len(ko) >= 2:
        a = ko[0]
        text = "{0} has the most knockout wins of any " + who + "."
        stopped = sorted(career.values(), key=lambda r: -r[-1])   # last column: KO/TKO losses (see totals rows)
        if stopped and stopped[0][0] == a[0] and stopped[0][-1] > 0 and (len(stopped) < 2 or stopped[1][-1] < stopped[0][-1]):
            text = "{0} has the most knockout wins of any " + who + ", and the most KO/TKO losses (" + str(stopped[0][-1]) + ")."
        facts.append({"id": "koWins", "big": str(a[col("koWinsTotal")]), "label": "KO/TKO wins", "text": text,
                      "fighters": [a[0]]})
    # Never stopped: the most UFC fights without a KO, TKO or submission loss.
    clean = [r for r in career.values() if r[1] >= FACT_STOPPED_MIN and r[-2] == 0]
    if clean:
        clean.sort(key=lambda r: (-r[1], fighters[r[0]][1]))
        a, n_others = clean[0], len(clean) - 1
        text = "{0} has never been stopped in the UFC." + (
            f" {n_others} {others}{'fighter' if n_others == 1 else 'fighters'} with {FACT_STOPPED_MIN}+ fights can say the same." if n_others else
            f" No {others}fighter with {FACT_STOPPED_MIN}+ fights can say that.")
        facts.append({"id": "neverStopped", "big": str(a[1]), "label": "UFC fights, never stopped", "text": text,
                      "fighters": [a[0]]})
    # Every win a finish.
    finishers = [r for r in career.values() if r[col("winsTotal")] >= FACT_NO_DECISION_MIN and r[-3] == 0]
    if finishers:
        finishers.sort(key=lambda r: (-r[col("winsTotal")], fighters[r[0]][1]))
        a = finishers[0]
        facts.append({"id": "noDecisions", "big": str(a[col("winsTotal")]), "label": "UFC wins, none on the cards",
                      "text": "{0} has never won a UFC fight on the judges' cards: every win is a finish.", "fighters": [a[0]]})
    # Top 10 on the most statistics boards (career, established fighters only).
    tens = board_top_tens(board_rows.get("career", []), FACT_COMPLETE_MIN)
    if tens["places"]:
        best = sorted(tens["places"].items(), key=lambda kv: (-len(kv[1]), fighters[kv[0]][1]))
        f, boards = best[0]
        if len(boards) >= 3 and (len(best) < 2 or len(best[1][1]) < len(boards)):
            facts.append({"id": "allRounder", "big": f"{len(boards)} of {len(tens['boards'])}",
                          "label": "top-10 stat boards",
                          "text": "{0} makes the career top 10 on more statistics boards than anyone with " + str(FACT_COMPLETE_MIN) + "+ measured fights.",
                          "fighters": [f]})
    # Busiest: most UFC fights in the last 36 months.
    busy = sorted(totals.get("l36", []), key=lambda r: (-r[1], fighters[r[0]][1]))
    if len(busy) >= 2 and busy[0][1] > busy[1][1]:
        facts.append({"id": "busiest", "big": str(busy[0][1]), "label": "UFC fights in 3 years",
                      "text": "{0} has fought more often than anyone since " + (as_of - dt.timedelta(days=int(36 * 30.44))).strftime("%B %Y").replace(" 0", " ") + ".",
                      "fighters": [busy[0][0]]})
    return facts
# Windows the BEFN rating can be rebuilt for (owner, 28 Nov 2026): the same blend of results and skills, from only the
# fights in the window. Career is the headline rating and is not repeated here. last5 is the fighter's own last five.
RATING_WINDOWS = {"last5": None, "l12": 12, "l24": 24, "l36": 36}


def window_fights(history: list[dict], as_of: dt.date, key: str) -> list[dict]:
    """Newest-first fights of one board window (same cut-off rule as windows_for)."""
    if key == "last5":
        return history[:5]
    if key == "career":
        return history
    cutoff = as_of - dt.timedelta(days=int(RATING_WINDOWS[key] * 30.44))
    return [f for f in history if (parse_date(f["date"]) or as_of) >= cutoff]


def windowed_ratings(rate_inputs: dict, bouts: list[dict], priors: dict, as_of: dt.date) -> dict:
    """window key -> slug -> rating, each worked out from only that window's rated fights. The skills part reads the
    window's own totals (no recency weights); the results part is ufc_ratings.results_in_window; age and height
    adjustments and the pool centring are as for the career rating, so 50 is the median fighter of that window."""
    _state, pre = ufc_ratings.results_walk(bouts, None, priors)
    out = {}
    for key in RATING_WINDOWS:
        inputs, ids = {}, {}
        for slug, f in rate_inputs.items():
            fights = window_fights(f["history"], as_of, key)
            ids[slug] = {x["boutId"] for x in fights}
            window = aggregate(fights)
            if (window.get("cageSeconds") or 0) < BOARD_MIN_SECONDS:
                # Under the boards' cage-time minimum: not rated in this window at all, so no one is ranked and then
                # dropped (which would leave gaps in the ranks) and the percentiles use the same fighters as the boards.
                window, ids[slug] = aggregate([]), set()
            inputs[slug] = {**f, "window": window}
        results = ufc_ratings.results_in_window(pre, ids, as_of.isoformat())
        out[key] = {"ratings": ufc_ratings.rate_roster(inputs, None, as_of.isoformat(), None, results=results)}
    return out


RATING_HISTORY = DATA / "ufc-stats" / "rating-history.json"
RATING_TIMELINE = DATA / "ufc-stats" / "rating-timeline.json"
_timeline = {}


def rating_timeline(slug: str, pool: str | None, fights: list | None = None, now: tuple | None = None) -> dict | None:
    """The fighter's BEFN score after each UFC fight and their peak, for the profile chart (owner, 29 Nov 2026).
    data/ufc-stats/rating-timeline.json (scripts/build-ufc-rating-timeline.py) holds the headline rating after every
    fight; here it becomes the 0-100 score the site shows. Points before the fighter was rated (fewer than 3 measured
    fights) are kept but flagged, and never count as the peak. None when the file has no points for them."""
    if "f" not in _timeline:
        try:
            doc = json.loads(RATING_TIMELINE.read_text(encoding="utf-8"))
            _timeline["f"] = doc.get("fighters") or {}
            _timeline["basis"] = doc.get("basis")
        except (OSError, ValueError):
            _timeline["f"] = {}
    pts = _timeline["f"].get(slug)
    if not pts:
        return None
    # Each point also carries that night's fight, for the chart's result dots and title markers:
    # [date, score, rated, outcome, title fight (1/0), opponent].
    by_date = {}
    for f in fights or []:
        by_date.setdefault(str(f.get("date") or "")[:10], f)
    out = []
    for d, r, _n, rated, *snapshot_pool in pts:
        f = by_date.get(d) or {}
        point_pool = (snapshot_pool or [pool])[0] or "men"
        out.append([d, ufc_ratings.win_chance(r, point_pool), rated, f.get("outcome"), 1 if f.get("titleFight") else 0,
                    f.get("opponent")])
    # The score keeps moving between fights (age, and the rest of the pool), so the line ends at today's score, the one
    # the profile shows: now = (stats date, current score), a point with no fight (no result dot on the chart).
    basis = _timeline.get("basis")
    if not basis and now and now[1] is not None and now[0] > out[-1][0]:
        out.append([now[0], now[1], 1, None, 0, None])
    rated = [p for p in out if p[2]]
    peak = max(rated, key=lambda p: (p[1], p[0])) if rated else None
    return {"points": out, "peak": [peak[0], peak[1]] if peak else None,
            **({"basis": basis} if basis else {})}


CHANGE_WINDOWS = {"l12": 12, "l24": 24, "l36": 36}


def rating_changes(ratings: dict, as_of: dt.date) -> dict:
    """Rule 4 of the scoring rule book (owner, 28 Nov 2026): a time window shows how far each fighter's one tested
    rating moved, not a second rating built from the window. data/ufc-stats/rating-history.json holds point-in-time
    career ratings (scripts/build-ufc-rating-history.py). For each window: slug -> [change in win chance, points;
    measured fights since]. Only fighters rated both then and now who have fought since; none if no snapshot is close."""
    try:
        hist = json.loads(RATING_HISTORY.read_text(encoding="utf-8")).get("snapshots") or {}
    except (OSError, ValueError):
        return {}
    out = {}
    for key, months in CHANGE_WINDOWS.items():
        target = as_of - dt.timedelta(days=round(months * 30.44))
        best = min(hist, key=lambda d: abs((dt.date.fromisoformat(d) - target).days), default=None)
        if not best or abs((dt.date.fromisoformat(best) - target).days) > 45:
            continue
        then, rows = hist[best], {}
        for slug, r in ratings.items():
            old = then.get(slug)
            if not (r and r.get("eligible") and old and r.get("overallRating") is not None and old[0] is not None):
                continue
            since = r["sample"]["statFights"] - old[1]
            if since <= 0:
                continue
            pool = r.get("pool") or "men"
            delta = ufc_ratings.win_chance(r["overallRating"], pool, 4) - ufc_ratings.win_chance(old[0], pool, 4)
            rows[slug] = [round(delta, 1), since]
        out[key] = {"from": best, "fighters": rows}
    return out


# Percentage boards need volume behind the percentage, not only fights (owner, 1 Dec 2026: the takedown defence top 10
# was all 100% from three-fight careers; owner chose a minimum of attempts). Board-only: the ratings keep their own
# minimums in aggregate(). Minimums are for a whole career and scale down for the shorter windows, so those boards
# are not emptied.
BOARD_MIN_ATTEMPTS = {
    "tdAcc": ("own", "takedownAttempts", 20),   # takedowns tried
    "tdDef": ("opp", "takedownAttempts", 20),   # opponents' takedown attempts faced
    "strAcc": ("own", "sigAttempted", 300),     # significant strikes thrown
    "strDef": ("opp", "sigAttempted", 300),     # significant strikes thrown at them
}
BOARD_MIN_WINS = 6             # finish share: UFC wins
BOARD_MIN_JUDGED_ROUNDS = 27   # rounds won on the cards: judge-rounds (3 judges each), three judged 3-round fights
BOARD_WINDOW_SCALE = {"career": 1.0, "l36": 0.75, "l24": 0.6, "last5": 0.5, "l12": 0.35}


def board_minimum(base: int, window_key: str, floor: int) -> int:
    return max(floor, round(base * BOARD_WINDOW_SCALE.get(window_key, 1.0)))


def board_value(window: dict, source: str, stat: str, window_key: str = "career"):
    if source == "rate":
        value = (window.get("rates") or {}).get(stat)
        need = BOARD_MIN_ATTEMPTS.get(stat)
        if need and ((window.get("totals") or {}).get(need[0]) or {}).get(need[1], 0) < \
                board_minimum(need[2], window_key, 3 if need[1] == "takedownAttempts" else 10):
            value = None
    elif source == "window":
        value = window.get(stat) if (window.get("W") or 0) >= board_minimum(BOARD_MIN_WINS, window_key, 3) else None
    else:
        judging = window.get("judging") or {}
        value = judging.get(stat) if (judging.get("roundsScored") or 0) >= board_minimum(BOARD_MIN_JUDGED_ROUNDS, window_key, 18) else None
    return round(value, 3) if isinstance(value, (int, float)) else None


def rating_row(position: int, r: dict) -> list:
    """One rating row, in the order of ratingFields."""
    return [position, r["overall"], *[r["skills"][k]["roster"] for k in ufc_ratings.SKILLS],
            r["form"]["score"], (r.get("results") or {}).get("percentile"), r["sample"]["statFights"],
            r.get("overallRank"), r.get("pool"),
            *[r["skills"][k].get("score") for k in ufc_ratings.SKILLS], (r.get("results") or {}).get("score")]


def ufc_record(history: list) -> list:
    """[W, L, D, NC] over the fighter's UFC fights in the data, shown beside the name on the boards (owner, 1 Dec 2026:
    the record, with draws and no contests only when there are any, in place of the fight count)."""
    out = [0, 0, 0, 0]
    for f in history:
        i = {"W": 0, "L": 1, "D": 2, "NC": 3}.get(f.get("outcome"))
        if i is not None:
            out[i] += 1
    return out


def build_leaderboards(computed: dict, ratings: dict, as_of: dt.date, rating_windows: dict | None = None,
                       changes: dict | None = None) -> dict:
    """Compact leaderboard file: fighters once, then per-window rows of values (null = not measured)."""
    slugs = sorted(computed)
    position = {slug: i for i, slug in enumerate(slugs)}
    fighters = []
    for slug in slugs:
        c = computed[slug]
        fighters.append([slug, c["entry"]["name"], c["divisionSlug"], c["listed"].get("rank"),
                         bool(c["listed"].get("champion")), True, None, ufc_record(c["history"])])
    windows = {}
    for key in BOARD_WINDOWS:
        rows = []
        for slug in slugs:
            w = computed[slug]["windows"].get(key) or aggregate(window_fights(computed[slug]["history"], as_of, key))
            if (w.get("statFights") or 0) < BOARD_MIN_FIGHTS or (w.get("cageSeconds") or 0) < BOARD_MIN_SECONDS:
                continue
            values = [board_value(w, source, stat, key) for stat, *_rest, source in BOARD_STATS]
            if any(v is not None for v in values):
                rows.append([position[slug], w["statFights"], *values])
        windows[key] = rows
    rated = []
    for slug in slugs:
        r = ratings.get(slug)
        if r and r.get("eligible"):
            rated.append(rating_row(position[slug], r))
    # The same rating rows as `ratings`, rebuilt for each window (windowed_ratings already applies the boards' minimum of
    # complete-stat fights and cage time inside the window).
    rated_windows = {}
    for key, built in (rating_windows or {}).items():
        rows = []
        for slug in slugs:
            r = built["ratings"].get(slug)
            if r and r.get("eligible"):
                rows.append(rating_row(position[slug], r))
        rated_windows[key] = rows
    labels = {}
    for c in computed.values():
        if c["divisionSlug"] and c["division"]:
            labels[c["divisionSlug"]] = c["division"]
    return {
        "schema": SCHEMA, "asOf": as_of.isoformat(),
        "minFights": BOARD_MIN_FIGHTS, "minCageSeconds": BOARD_MIN_SECONDS,
        "windows": {"last5": "Last 5 fights", "l12": "Last 12 months", "l24": "Last 24 months", "l36": "Last 36 months",
                    "career": "UFC career"},
        "stats": [{"id": i, "label": l, "group": g, "unit": u, "lowerIsBetter": lb} for i, l, g, u, lb, _ in BOARD_STATS],
        "divisions": dict(sorted(labels.items())),
        # active and lastYear match the All-time file's fields once shaped (assets/fighter-insights.js shapeAll).
        "fighterFields": ["slug", "name", "divisionSlug", "officialRank", "champion", "active", "lastYear", "record"],
        "fighters": fighters,
        "rowFields": ["fighter", "statFights", *[b[0] for b in BOARD_STATS]],
        "rows": windows,
        # The *Score columns are the same percentiles to 2 decimal places, for display (appended so older readers still work).
        "ratingFields": ["fighter", "overall", *ufc_ratings.SKILLS, "form", "results", "statFights", "overallRank", "pool",
                         *[k + "Score" for k in ufc_ratings.SKILLS], "resultsScore"],
        "ratings": rated,
        # Same fields as ratings, one list per window; the career list above is the headline BEFN rating.
        "ratingWindows": rated_windows,
        # Rule 4: per window, [fighter, change in win chance (points), measured fights since] for everyone rated then and
        # now who fought in the window; "from" is the snapshot date it is measured against.
        "ratingChangeFields": ["fighter", "change", "fightsSince"],
        "ratingChange": {k: {"from": v["from"], "rows": [[position[s], *v["fighters"][s]] for s in slugs if s in v["fighters"]]}
                         for k, v in (changes or {}).items()},
        "winChance": {"centre": ufc_ratings.HEADLINE_CENTRE, "k": ufc_ratings.WIN_K},
    }


def build_totals(computed: dict, leaderboards: dict, as_of: dt.date) -> dict:
    """data/ufc-stats/totals.json: the Totals boards and the Record book, kept out of leaderboards.json (which profiles,
    fight snapshots and the Fighters hub also load) so only the Analysis boards pay for them. Fighter positions are
    the same as in leaderboards.json, which the page loads first."""
    slugs = [f[0] for f in leaderboards["fighters"]]
    full = {}
    for key in BOARD_WINDOWS:
        rows = []
        for i, slug in enumerate(slugs):
            c = computed[slug]
            in_window = window_fights(c["history"], as_of, key)
            w = c["windows"].get(key) or aggregate(in_window)
            fights = w["W"] + w["L"] + w["D"] + w["NC"]
            if not fights:
                continue
            # Three extra columns for the facts only (decision wins, KO/TKO/submission losses, KO/TKO losses).
            rows.append([i, fights, w["statFights"], *window_totals(w, in_window), w["winsBy"]["dec"],
                         w["finishedLosses"], sum(w["lossesBy"][m] for m in STRIKE_FINISHES)])
        full[key] = rows
    return {
        "schema": SCHEMA, "asOf": as_of.isoformat(), "fighterCount": len(slugs),
        # Per window, [fighter, UFC fights, fights with full stats, *values in stats order]; time in seconds.
        # "fights" totals count every UFC fight, "stat" totals only fights with full round statistics.
        "stats": [{"id": i, "label": l, "group": g, "unit": u, "basis": b} for i, l, g, u, b in TOTAL_STATS],
        "rowFields": ["fighter", "fights", "statFights", *[t[0] for t in TOTAL_STATS]],
        "rows": {k: [r[:3 + len(TOTAL_STATS)] for r in rows] for k, rows in full.items()},
        # Record book: {0}, {1} in text are the fact's fighters (indexes into leaderboards.json fighters).
        "facts": build_facts(leaderboards["fighters"], full, leaderboards["rows"], as_of),
    }


def history_division(label) -> str | None:
    """A UFCStats weight class as a division label: TUF tournament prefixes dropped; catch and open weights are none."""
    label = re.sub(r"^Ultimate Fighter \d+\s*", "", str(label or "")).strip()
    return label if label in KNOWN_DIVISION_LABELS else None


KNOWN_DIVISION_LABELS = {"Flyweight", "Bantamweight", "Featherweight", "Lightweight", "Welterweight", "Middleweight",
                         "Light Heavyweight", "Heavyweight", "Women's Strawweight", "Women's Flyweight",
                         "Women's Bantamweight", "Women's Featherweight"}


def latest_labelled_divisions(fights: list, weight_labels: dict) -> dict:
    """slug -> the division label of the fighter's latest UFC fight that names one (history weight class, or the
    free weight-class file for archived bouts). Used for fighters who have left the UFC, who are on no roster."""
    latest = {}
    for f in sorted(fights, key=lambda x: str(x["date"])):
        label = history_division(f.get("weightClass") or weight_labels.get(str(f["boutId"])))
        if label:
            for c in ("a", "b"):
                if f[c].get("slug"):
                    latest[f[c]["slug"]] = label
    return latest


def departed_histories(per_fighter: dict, computed: dict) -> dict:
    """slug -> newest-first UFC fights since UFC 28, for every fighter outside the active roster."""
    out = {}
    for slug, entry in per_fighter.items():
        if slug in computed:
            continue
        history = [f for f in entry["history"] if str(f.get("date") or "") >= HISTORY_START]
        if history:
            out[slug] = sorted(history, key=lambda f: (f["date"] or "", f["boutId"]), reverse=True)
    return out


CAREER_HIGHS_FILE = DATA / "ufc-career-highs.json"
# Career-high boards in the All-time view (owner, 1 Dec 2026): the best value each fighter reached while rated, after any
# UFC fight since UFC 28 (scripts/build-ufc-retired-ratings.py writes data/ufc-career-highs.json). id, label, unit, key,
# basis. Peak skill percentiles are left out: every fighter who was ever the best in the roster at something reaches
# 99.9, so 130-150 fighters tied at the top of each of those boards. Counts of UFC fights after which a fighter was
# #1 (overall, or in a skill) take their place (bracket: the fighter's UFC fights). A count missing from an older
# highs file leaves that board empty, and an empty board is not shown.
HIGH_STATS = (
    ("scoreHigh", "Peak BEFN score", "chance", "score", "high"),
    ("numberOneFights", "Fights as BEFN's #1", "count", "rankOne", "top"),
    # The same in each skill (owner, 1 Dec 2026, in place of peak skill percentiles): UFC fights after which the fighter
    # had the best score of all established fighters of their pool in that skill.
    ("strikingOneFights", "Fights as the #1 striker", "count", "strikingOne", "top"),
    ("grapplingOneFights", "Fights as the #1 grappler", "count", "grapplingOne", "top"),
    ("wrestlingOneFights", "Fights as the #1 wrestler", "count", "wrestlingOne", "top"),
    ("resultsOneFights", "Fights with the #1 results", "count", "resultsOne", "top"),
)
FACT_FALL_MIN_PEAK = 70   # "biggest fall": only careers that peaked at 70 or more, so a fall means a fall from the top


def month_year(day: str) -> str:
    d = parse_date(day)
    return d.strftime("%b %Y") if d else ""


def highs_facts(fighters: list, highs: dict) -> list:
    """Record-book facts from the career highs (owner, 1 Dec 2026): the highest peak BEFN score since 2000, the most UFC
    fights after which a fighter was ranked #1 of all rated fighters of their pool, and the biggest fall from a peak of
    70 or more to the score after a retired fighter's last fight. Left out when the data does not hold them."""
    by = {f[0]: (i, f) for i, f in enumerate(fighters)}
    have = [(by[s][0], by[s][1], h) for s, h in highs.items() if s in by]
    facts = []
    peaks = sorted((x for x in have if x[2].get("score")), key=lambda x: (-x[2]["score"][0], x[1][1]))
    if len(peaks) >= 2:
        (ia, fa, ha), (ib, fb, hb) = peaks[0], peaks[1]
        facts.append({"id": "highestPeak", "big": f"{ha['score'][0]:.1f}", "label": "peak BEFN score",
                      "text": "{0} reached the highest BEFN score of any UFC fighter since 2000 (" + month_year(ha["score"][1]) +
                              "). Next: {1}, " + f"{hb['score'][0]:.1f}" + ".", "fighters": [ia, ib]})
    tops = sorted((x for x in have if x[2].get("rankOne")), key=lambda x: (-x[2]["rankOne"][0], x[1][1]))
    if tops and (len(tops) < 2 or tops[0][2]["rankOne"][0] > tops[1][2]["rankOne"][0]):
        i, f, h = tops[0]
        n, first, last = h["rankOne"]
        who = "women" if h.get("pool") == "women" else "men"
        facts.append({"id": "mostAtNumberOne", "big": str(n), "label": "UFC fights as the #1 rated " + ("woman" if who == "women" else "man"),
                      "text": "{0} was BEFN's #1 rated UFC " + ("woman" if who == "women" else "man") + " after " + str(n) +
                              " of their UFC fights, between " + month_year(first) + " and " + month_year(last) + ".", "fighters": [i]})
    falls = [(x, x[2]["score"][0] - x[2]["final"][0]) for x in have
             if not x[1][3] and x[2].get("score") and x[2].get("final") and x[2]["score"][0] >= FACT_FALL_MIN_PEAK]
    if falls:
        (i, f, h), drop = max(falls, key=lambda t: (t[1], t[0][1][1]))
        facts.append({"id": "biggestFall", "big": f"{drop:.1f}", "label": "points from peak to last fight",
                      "text": "{0} fell from a peak of " + f"{h['score'][0]:.1f}" + " (" + month_year(h["score"][1]) + ") to " +
                              f"{h['final'][0]:.1f}" + " after their last UFC fight (" + month_year(h["final"][1]) + ").",
                      "fighters": [i]})
    return facts


def build_alltime(per_fighter: dict, computed: dict, fights: list, weight_labels: dict, as_of: dt.date) -> dict:
    """data/ufc-stats/alltime.json: the statistics boards, totals and record book over every UFC fighter's career
    since UFC 28 (owner, 30 Nov 2026), active or not. Career only; ratings stay with the active roster. Every fighter
    here has a profile file: active ones in fighters/, departed ones in departed/ (field "active" says which)."""
    latest = latest_labelled_divisions(fights, weight_labels)
    try:
        highs = (json.loads(CAREER_HIGHS_FILE.read_text(encoding="utf-8")).get("fighters") or {})
    except (OSError, ValueError):
        highs = {}
    fighters, rows, totals = [], [], []
    for slug in sorted(per_fighter):
        history = [f for f in per_fighter[slug]["history"] if str(f.get("date") or "") >= HISTORY_START]
        if not history:
            continue
        history.sort(key=lambda f: (f["date"] or "", f["boutId"]), reverse=True)
        c = computed.get(slug)
        division = (c["divisionSlug"], c["division"]) if c else (division_slug(latest.get(slug)), latest.get(slug))
        i = len(fighters)
        fighters.append([slug, per_fighter[slug]["name"], division[0], bool(c), int(str(history[0]["date"])[:4]),
                         ufc_record(per_fighter[slug]["history"])])
        w = aggregate(history)
        fights_n = w["W"] + w["L"] + w["D"] + w["NC"]
        h = highs.get(slug) or {}
        high_vals = [(h.get(key) or [None])[0] for _id, _l, _u, key, _b in HIGH_STATS]
        high_years = [int(str((h.get(key) or [None, "0"])[-1])[:4]) if h.get(key) else None for _id, _l, _u, key, _b in HIGH_STATS]
        totals.append([i, fights_n, w["statFights"], *window_totals(w, history), *high_vals, *high_years, w["winsBy"]["dec"],
                       w["finishedLosses"], sum(w["lossesBy"][m] for m in STRIKE_FINISHES)])
        if (w.get("statFights") or 0) >= BOARD_MIN_FIGHTS and (w.get("cageSeconds") or 0) >= BOARD_MIN_SECONDS:
            values = [board_value(w, source, stat) for stat, *_rest, source in BOARD_STATS]
            if any(v is not None for v in values):
                rows.append([i, w["statFights"], *values])
    labels = {}
    for c in computed.values():
        if c["divisionSlug"] and c["division"]:
            labels[c["divisionSlug"]] = c["division"]
    for label in latest.values():
        labels.setdefault(division_slug(label), label)
    return {
        "schema": SCHEMA, "asOf": as_of.isoformat(), "from": HISTORY_START,
        "minFights": BOARD_MIN_FIGHTS, "minCageSeconds": BOARD_MIN_SECONDS,
        "fighterFields": ["slug", "name", "divisionSlug", "active", "lastYear", "record"], "fighters": fighters,
        "divisions": dict(sorted(labels.items())),
        "rowFields": ["fighter", "statFights", *[b[0] for b in BOARD_STATS]], "rows": rows,
        # Career highs ride on the totals rows: value columns, then the year of each high (shown where a total shows
        # its fight count). basis "high": the board's bracket is that year.
        "totalStats": [{"id": i, "label": l, "group": g, "unit": u, "basis": b} for i, l, g, u, b in TOTAL_STATS] +
                      ([{"id": i, "label": l, "group": "Career highs", "unit": u, "basis": b} for i, l, u, k, b in HIGH_STATS
                        if any(k in h for h in highs.values())]
                       if highs else []),
        "totalFields": ["fighter", "fights", "statFights", *[t[0] for t in TOTAL_STATS],
                        *[x[0] for x in HIGH_STATS], *[x[0] + "Year" for x in HIGH_STATS]],
        "totals": [r[:3 + len(TOTAL_STATS) + 2 * len(HIGH_STATS)] for r in totals],
        "facts": build_facts(fighters, {"career": [r[:3 + len(TOTAL_STATS)] + r[-3:] for r in totals]}, {"career": rows},
                             as_of, pool="alltime") + highs_facts(fighters, highs),
    }


# All-time records on profiles (owner, 5 Dec 2026: "merab would have overall record for takedowns as well right? all
# time?"): each fighter's top-3 places on the All-time career totals boards since UFC 28, taken from alltime.json and
# ranked as those boards rank them (more first; an equal total goes to more fights; equal both, a shared place). A small
# file, so a profile need not download alltime.json. Only totals of what a fighter did, never losses or damage taken.
RECORD_TOTALS = ("winsTotal", "koWinsTotal", "subWinsTotal", "sigLandedTotal", "knockdownsTotal", "takedownsTotal",
                 "controlTotal")
RECORD_TOP = 3


def build_profile_records(alltime: dict) -> dict:
    """data/ufc-stats/records.json: {slug: [[stat id, all-time place, total], ...]} for places 1 to RECORD_TOP."""
    fields, fighters = alltime["totalFields"], alltime["fighters"]
    stats = {s["id"]: s for s in alltime.get("totalStats") or []}
    n_col, out = fields.index("fights"), {}
    for stat in RECORD_TOTALS:
        if stat not in fields or stat not in stats:
            continue
        col = fields.index(stat)
        rows = sorted((r for r in alltime["totals"] if (r[col] or 0) > 0),
                      key=lambda r: (-r[col], -(r[n_col] or 0), fighters[r[0]][1]))
        rank, prev = 0, None
        for i, r in enumerate(rows):
            key = (r[col], r[n_col])
            if key != prev:
                rank, prev = i + 1, key
            if rank > RECORD_TOP:
                break
            out.setdefault(fighters[r[0]][0], []).append([stat, rank, r[col]])
    return {"schema": SCHEMA, "asOf": alltime["asOf"], "from": alltime["from"], "top": RECORD_TOP,
            "stats": {s: {"label": stats[s]["label"], "unit": stats[s]["unit"]} for s in RECORD_TOTALS if s in stats},
            "fighters": dict(sorted(out.items()))}


RETIRED_RATINGS = DATA / "ufc-retired-ratings.json"
CAREER_HIGHS = ("score", "striking", "grappling", "wrestling", "results")


def retired_rating_parts(slug: str, history: list, doc: dict) -> dict:
    """A retired fighter's rating, rating history and career highs from data/ufc-retired-ratings.json
    (scripts/build-ufc-retired-ratings.py; owner, 30 Nov 2026): the rating after their last UFC fight (never today's:
    they are not in today's pool), the score after each fight in the shape of rating_timeline(), and the best value of
    the score, each skill and the results percentile while rated, with its date, plus the best rank. All as of then:
    percentiles and ranks are against the UFC fighters active at that time. {} when the file holds nothing for them."""
    entry = ((doc or {}).get("fighters") or {}).get(slug)
    fields = (doc or {}).get("pointFields") or []
    if not entry or not entry.get("points") or not fields:
        return {}
    pts = [dict(zip(fields, p)) for p in entry["points"]]
    by_date = {}
    for f in history:
        by_date.setdefault(str(f.get("date") or "")[:10], f)
    series = []
    for p in pts:
        f = by_date.get(p["date"]) or {}
        series.append([p["date"], ufc_ratings.win_chance(p["rating"], p.get("pool") or "men"), p["eligible"],
                       f.get("outcome"), 1 if f.get("titleFight") else 0, f.get("opponent")])
    rated = [s_ for s_ in series if s_[2]]
    peak = max(rated, key=lambda x: (x[1], x[0])) if rated else None
    highs = {}
    for key in CAREER_HIGHS:
        vals = [(ufc_ratings.win_chance(p["rating"], p.get("pool") or "men") if key == "score" else p.get(key), p["date"])
                for p in pts if p["eligible"]]
        vals = [v for v in vals if isinstance(v[0], (int, float))]
        if vals:
            best = max(vals, key=lambda v: (v[0], v[1]))
            highs[key] = [round(best[0], 2), best[1]]
    # The percentiles as they stood at the career peak (owner, 3 Dec 2026: "rather than have their scores at retirement
    # just have the scores represent their peak ... just have the percentiles represent that"): the point the peak score
    # comes from, so the profile's Percentiles bars all describe that one night.
    at_peak = None
    if "score" in highs:
        p = next((p for p in pts if p["eligible"] and p["date"] == highs["score"][1]), None)
        if p:
            at_peak = {"date": p["date"], **{k: round(p[k], 2) for k in ("results", "striking", "wrestling", "grappling")
                                                     if isinstance(p.get(k), (int, float))},
                               **({"rank": p["rank"], "rankOf": p["rankOf"]} if isinstance(p.get("rank"), int) else {})}
    ranks = [(p["rank"], p["rankOf"], p["date"]) for p in pts if p["eligible"] and isinstance(p.get("rank"), int)]
    if ranks:
        best = min(ranks, key=lambda r: (r[0], r[2]))
        highs["rank"] = [best[0], best[1], best[2]]
    last = entry.get("last")
    rating = None
    if last and (last.get("eligible") or last.get("provisional")):
        rating = {**last, "retired": True, "asOfFight": pts[-1]["date"]}
    return {"ratings": rating, "ratingHistory": {"points": series, "peak": [peak[0], peak[1]] if peak else None},
            "careerHighs": highs or None, "atPeak": at_peak}


def write_departed_profiles(out_dir: Path, per_fighter: dict, computed: dict, fights: list, weight_labels: dict,
                            as_of: dt.date) -> int:
    """Profile files for fighters who have left the UFC (owner, 30 Nov 2026: "Add profiles for the retired fighters
    too"), in data/ufc-stats/departed/<slug>.json: the same shape as an active fighter's, so #fighter/ufc--<slug>
    opens them, with "departed": true, the rating as it stood after their last UFC fight (data/ufc-retired-ratings.json, never today's pool) and only UFC fights since UFC 28
    (the page says so beside the record). A separate folder because many scripts read every file in fighters/ as the
    active roster (Form, overall records, bonuses, card scores); none of them should see these."""
    fighter_dir = out_dir / "departed"
    fighter_dir.mkdir(parents=True, exist_ok=True)
    for old in fighter_dir.glob("*.json"):
        old.unlink()
    latest = latest_labelled_divisions(fights, weight_labels)
    try:
        retired_doc = json.loads(RETIRED_RATINGS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        retired_doc = {}
    # Names with a UFC bout before UFC 28 (UFC 1 to 27): their held fights are not the whole UFC career, so the page
    # keeps "UFC record since 2000". Everyone else gets "ufcDebut", their first UFC fight (owner, 9 Dec 2026: Demian
    # Maia, debut 2007, read "since 2000"). An unreadable list gives nobody a debut, never a wrong one.
    try:
        early = set(json.loads(HISTORY.read_text(encoding="utf-8"))["foughtBeforeStart"])
    except (OSError, ValueError, KeyError, TypeError):
        early = None
    if early is not None:
        early |= {norm(saved) for spelled, saved in HISTORY_NAME_ALIASES.items() if norm(spelled) in early}
    written = 0
    for slug, history in sorted(departed_histories(per_fighter, computed).items()):
        label = latest.get(slug)
        profile = {"schema": SCHEMA, "asOf": as_of.isoformat(), "slug": slug, "name": per_fighter[slug]["name"],
                   "division": label, "divisionSlug": division_slug(label), "divisionSource": "latest-bout" if label else None,
                   "officialRank": None, "champion": False, "departed": True, "since": HISTORY_START,
                   "lastFight": history[0]["date"],
                   "ufcDebut": history[-1]["date"] if early is not None and norm(per_fighter[slug]["name"]) not in early else None,
                   "roundFields": list(COUNTS), "ratings": None, "ratingHistory": None,
                   "careerHighs": None, "atPeak": None,
                   "windows": {k: public_window(v) for k, v in windows_for(history, as_of).items()},
                   "fights": [compact_fight(f) for f in history]}
        profile.update(retired_rating_parts(slug, history, retired_doc))
        timeline = rating_timeline(slug, None, history)
        if timeline and timeline.get("basis") == "ufc-archive":
            profile["ratingHistory"] = timeline
        (fighter_dir / f"{slug}.json").write_text(json.dumps(profile, separators=(",", ":")), encoding="utf-8")
        written += 1
    return written


def build_country_goat(out_dir: Path, per_fighter: dict, computed: dict, ratings: dict,
                       fights: list, weight_labels: dict) -> dict:
    """Analysis-only boards. Country is the profile flag key, including a bucket for missing flags."""
    countries = load("ufc-fighter-countries.json")["fighters"]
    titles = load("ufc-former-champions.json")["champions"]
    divisions = {division_slug(label): label for label in sorted(KNOWN_DIVISION_LABELS)}
    classes = {}
    for fight in fights:
        label = history_division(fight.get("weightClass") or weight_labels.get(str(fight["boutId"])))
        if label:
            classes[str(fight["boutId"])] = label

    roster = {}
    for slug, fighter in sorted(per_fighter.items()):
        history = [fight for fight in fighter["history"] if fight["date"] and fight["date"] >= HISTORY_START]
        if not history:
            continue
        fought_in = {division_slug(classes[str(fight["boutId"])]) for fight in history
                     if str(fight["boutId"]) in classes}
        roster[slug] = {"history": history, "divisionSlug": (computed.get(slug) or {}).get("divisionSlug"),
                        "divisions": sorted(fought_in)}
    pools = rating_pools(roster, classes)
    # Every board here ranks the career peak (spec decisions 4 and 5), for active and departed fighters alike. Using an
    # active fighter's rating today let current form stand in for a career (Jon Jones 82.1 instead of his 95.8 peak,
    # Alexander Volkanovski 84.2 below Quillan Salkilld), while departed fighters were already on their peak.
    peaks = load(CAREER_HIGHS_FILE.name)["fighters"]
    fighters = {}
    missing_peak = 0
    for slug, entry in roster.items():
        active = slug in computed
        name = per_fighter[slug]["name"]
        record = ufc_record(entry["history"])
        last_fight = max(fight["date"] for fight in entry["history"])
        peak = (peaks.get(slug) or {}).get("score")
        if not peak and not active:
            path = out_dir / "departed" / f"{slug}.json"
            peak = ((json.loads(path.read_text(encoding="utf-8")).get("careerHighs") or {}).get("score")
                    if path.exists() else None)
        score, date = (peak[0], peak[1]) if peak else (None, None)
        missing_peak += score is None
        reigns = [r for r in (titles.get(slug) or {}).get("undisputed", [])
                  if r.get("division") and r.get("won")]
        fighters[slug] = {"name": name, "record": record, "active": active, "lastYear": int(last_fight[:4]),
                          "score": score, "date": date, "divisions": entry["divisions"],
                          "country": countries.get(norm(name), "unknown"), "champion": bool(reigns),
                          "reigns": len(reigns), "defences": sum(r.get("defences") or 0 for r in reigns),
                          "current": any(r.get("incumbent") is True for r in reigns)}
    print(f"Country and GOAT boards: {len(fighters)} fighters, "
          f"{sum(row['country'] == 'unknown' for row in fighters.values())} without a profile country, "
          f"{missing_peak} without a career peak (never rated)")

    def ranked(slugs):
        return sorted(slugs, key=lambda slug: (-(fighters[slug]["score"] if fighters[slug]["score"] is not None else -1),
                                               -fighters[slug]["record"][0], fighters[slug]["date"] or "", slug))

    boards = {}
    for pool in ("men", "women"):
        members = ranked(slug for slug in fighters if pools[slug] == pool)
        by_country = {}
        for slug in members:
            by_country.setdefault(fighters[slug]["country"], []).append(slug)
        country_rows = {}
        for code, slugs in by_country.items():
            peers = [fighters[slug] for slug in slugs]
            rated = [f["score"] for f in peers if f["score"] is not None]
            count = len(peers)
            champions = sum(f["champion"] for f in peers)
            country_rows[code] = {"fighters": count, "share": 100 * count / len(members), "champions": champions,
                                  "reigns": sum(f["reigns"] for f in peers), "defences": sum(f["defences"] for f in peers),
                                  "current": sum(f["current"] for f in peers), "conversion": 100 * champions / count,
                                  "average": sum(rated) / len(rated) if rated else None,
                                  "best": slugs[0] if rated else None, "members": slugs}
        def country_order(key, eligible, *tie_breaks):
            return sorted((code for code, row in country_rows.items() if eligible(code, row)),
                          key=lambda code: (*(-country_rows[code][k] for k in (key, *tie_breaks)), code))

        # No all-time peak boards here: the All-time view's Career highs group already ranks "Peak BEFN score" from
        # the same career highs, by division too (owner, 5 Dec 2026: "Yes, remove them"). Peaks still pick each
        # country's best fighter and its average.
        boards[pool] = {"fighters": len(members), "champions": sum(fighters[slug]["champion"] for slug in members),
                        "countries": {
                            "fighters": country_order("fighters", lambda code, row: True),
                            "champions": country_order("champions", lambda code, row: row["champions"] > 0,
                                                       "defences", "reigns"),
                            "conversion": country_order("conversion", lambda code, row: code != "unknown" and row["fighters"] >= 5,
                                                        "champions", "fighters"),
                            "average": country_order("average", lambda code, row: code != "unknown" and row["fighters"] >= 5
                                                     and row["average"] is not None)},
                        "countryRows": country_rows}
    public_fields = ("name", "record", "active", "lastYear", "score", "date", "divisions", "current")
    public_fighters = {slug: {key: row[key] for key in public_fields} for slug, row in fighters.items()}
    return {"divisions": divisions, "fighters": public_fighters, "pools": boards}


DIVISION_WINDOW = "l36"
DIVISION_MIN_FIGHTS = 3   # a fighter counts toward the average with 3+ complete-stat fights in the window
DIVISION_MIN_PEERS = 8    # a division average needs at least this many such fighters


def division_averages(index_rows: dict, as_of: dt.date) -> dict:
    """Mean leaderboard rates per official division (last 36 months), for profile comparisons."""
    groups: dict[str, list] = {}
    labels = {}
    for row in index_rows.values():
        slug = row.get("divisionSlug")
        if not slug or (row["statFights"].get(DIVISION_WINDOW) or 0) < DIVISION_MIN_FIGHTS:
            continue
        groups.setdefault(slug, []).append(row["rates"][DIVISION_WINDOW])
        labels[slug] = row["division"]
    out = {}
    for slug, rows in sorted(groups.items()):
        if len(rows) < DIVISION_MIN_PEERS:
            continue
        means = []
        for i, _ in enumerate(INDEX_RATES):
            values = [r[i] for r in rows if r[i] is not None]
            means.append(round(sum(values) / len(values), 3) if len(values) >= DIVISION_MIN_PEERS else None)
        out[slug] = {"label": labels[slug], "fighters": len(rows), "rates": means}
    return {"schema": SCHEMA, "asOf": as_of.isoformat(), "window": DIVISION_WINDOW,
            "minFights": DIVISION_MIN_FIGHTS, "rateFields": list(INDEX_RATES), "divisions": out}


def latest_event_date(today: dt.date | None = None) -> dt.date:
    """Reference date = the latest completed UFC event in the saved results.

    Anchoring the time windows to the data (not the calendar) keeps the output
    identical until new fights arrive, so the hourly/daily jobs do not rewrite
    every fighter file just because a day passed.
    """
    today = today or dt.date.today()
    dates = [parse_date(b.get("eventDate")) for b in load("ufcalendar-rich-progress.json")["bouts"].values()
             if b.get("org") == "ufc" and b.get("status") == "completed"]
    dates += [parse_date(r.get("date")) for r in results_rows()  # the free importer keeps filling this one
              if r.get("status") == "completed" and r.get("sport") == "MMA"
              and str(r.get("eventId", "")).startswith("ufc")]
    dates = [d for d in dates if d and d <= today]
    return max(dates) if dates else today


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--as-of", help="YYYY-MM-DD; default: latest completed UFC event in the data")
    parser.add_argument("--out", default=str(DATA / "ufc-stats"))
    parser.add_argument("--parity-out", help="also write a JS/Python ratings parity fixture here")
    args = parser.parse_args()
    as_of = dt.date.fromisoformat(args.as_of) if args.as_of else latest_event_date()
    index = build(as_of, Path(args.out), Path(args.parity_out) if args.parity_out else None)
    s = index["source"]
    print(f"as of {index['asOf']} · {len(index['fighters'])} active fighters · {s['fights']} fights "
          f"({s['fightsWithRoundStats']} with complete round stats, {s['fightsWithScorecards']} with scorecards) "
          f"· skipped {s['skipped']}")


if __name__ == "__main__":
    main()
