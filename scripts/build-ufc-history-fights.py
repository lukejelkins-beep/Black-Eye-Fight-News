#!/usr/bin/env python3
"""Build data/ufc-history-fights.json: every UFC fight since UFC 28 that the round archive does not fully measure.

Owner, 30 Nov 2026: "Start from 2000, numbers can change, go ahead" (all UFC fighters, with round statistics back to
the unified rules). UFC 28 (17 Nov 2000) is the first UFC event under the unified rules; before it rounds had no
fixed length and the export carries no control time, so earlier fights are not read.

Source: the free UFCStats.com CSV export (Greco1899/scrape_ufc_stats), the same export already used for fights after
the retired paid collector (scripts/build-ufc-free-round-stats.py, whose parsing this script reuses). No key, no quota.

What is kept, per bout, keyed "date|pair" like the free round file:
  * the official result as UFCStats publishes it (winner, method, finishing round and clock, time format, weight
    class, title bout), the event and the UFCStats fight id;
  * the measured rounds, when every round is present for both corners and internally consistent (same rules as the
    free round file; a round the export contradicts drops the whole bout's rounds, nothing is guessed).
A bout the archive already measures in full is not kept: the archive stays authoritative wherever it has rounds.
"foughtBeforeStart" lists the folded names with a UFC bout before UFC 28, whose UFC careers this file holds only in part.

The export joins fighters by name only. A name two UFCStats fighters share (ufc_fighter_details.csv) is listed in
"sharedNames"; the statistics build never resolves a bout through such a name on its own.

--report writes the agreement check between the export and the archive (and its results) for the fights both hold.
Output is sorted and carries no timestamp, so an unchanged export is a no-op.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import importlib.util
import io
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "ufc-history-fights.json"
SCHEMA = 1
START = dt.date(2000, 11, 17)   # UFC 28, the first UFC event under the unified rules
SHRINK_LIMIT = 0.02             # more than 2% fewer bouts than the saved file: refuse (see main)

_spec = importlib.util.spec_from_file_location("free_rounds", ROOT / "scripts" / "build-ufc-free-round-stats.py")
free = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(free)
FIELDS = free.FIELDS


def local_or_fetch(directory: Path | None):
    """CSV text by export name: from a local folder of the export when given, otherwise downloaded."""
    if directory:
        return lambda name: (directory / f"{name}.csv").read_text(encoding="utf-8")
    return free.fetch


def method_code(text: str) -> str | None:
    """UFCStats method -> the statistics build's code. "Overturned" and "Could Not Continue" are no contests."""
    t = str(text or "").strip().lower()
    if t.startswith("ko/tko") or t.startswith("tko"):
        return "ko_tko"
    if t.startswith("submission"):
        return "sub"
    if t.startswith("decision"):
        return "dec"
    if t.startswith("dq"):
        return "dq"
    if t.startswith("overturned") or t.startswith("could not continue"):
        return "nc"
    return None


def split_names(bout: str):
    names = re.split(r"\s+vs\.?\s+", str(bout or "").strip(), flags=re.I)
    return [n.strip() for n in names] if len(names) == 2 else None


def shared_names(get) -> list[str]:
    """Folded names that belong to more than one UFCStats fighter page."""
    pages = defaultdict(set)
    for row in csv.DictReader(io.StringIO(get("ufc_fighter_details"))):
        name = (str(row.get("FIRST", "")).strip() + " " + str(row.get("LAST", "")).strip()).strip()
        if name:
            pages[free.norm(name)].add(str(row.get("URL", "")).strip())
    return sorted(k for k, urls in pages.items() if len(urls) > 1)


def read_export(get) -> dict:
    """Every UFC bout from START with its result and fully measured rounds (or none), keyed date|pair."""
    dates = {}
    for row in csv.DictReader(io.StringIO(get("ufc_event_details"))):
        day = free.parse_date(row.get("DATE"))
        if day:
            dates[str(row.get("EVENT", "")).strip()] = day
    bouts, order = {}, Counter()
    for row in csv.DictReader(io.StringIO(get("ufc_fight_results"))):
        event = str(row.get("EVENT", "")).strip()
        day, names = dates.get(event), split_names(row.get("BOUT"))
        if not day or day < START or not names:
            continue
        outcome = str(row.get("OUTCOME", "")).replace(" ", "").upper()
        method = method_code(row.get("METHOD"))
        winner = {"W/L": "a", "L/W": "b", "D/D": "draw", "NC/NC": "nc"}.get(outcome)
        if method == "nc" or winner == "nc":
            winner, method = "nc", "nc"
        elif winner == "draw":
            method = "draw"
        rnd, clock = free.whole(row.get("ROUND")), str(row.get("TIME", "")).strip()
        weight = str(row.get("WEIGHTCLASS", "")).strip()
        key = f"{day.isoformat()}|{free.pair_key(*names)}"
        bouts[key] = {
            "date": day.isoformat(), "event": event, "a": names[0], "b": names[1],
            "fightId": str(row.get("URL", "")).strip().rstrip("/").rsplit("/", 1)[-1] or None,
            "winner": winner, "method": method, "methodText": str(row.get("METHOD", "")).strip() or None,
            "round": rnd, "time": clock or None, "format": str(row.get("TIME FORMAT", "")).strip() or None,
            "weightClass": re.sub(r"\s*Bout\s*$", "", re.sub(r"\bUFC\b|\bTitle\b|\bInterim\b|\bTournament\b", "", weight)).strip() or None,
            "title": "title" in weight.lower(), "main": order[event] == 0, "rounds": {},
        }
        order[event] += 1
    for row in csv.DictReader(io.StringIO(get("ufc_fight_stats"))):
        day, names = dates.get(str(row.get("EVENT", "")).strip()), split_names(row.get("BOUT"))
        number = re.match(r"\s*Round\s+(\d+)", str(row.get("ROUND", "")))
        if not day or not names or not number:
            continue
        bout = bouts.get(f"{day.isoformat()}|{free.pair_key(*names)}")
        if bout is None or bout["rounds"] is None:
            continue
        corner = "a" if free.norm(row.get("FIGHTER")) == free.norm(bout["a"]) else \
                 "b" if free.norm(row.get("FIGHTER")) == free.norm(bout["b"]) else None
        if corner is None:
            bout["rounds"] = None   # a name that is neither corner: the bout's rounds are not trustworthy
            continue
        side = free.side_from(row)
        bout["rounds"].setdefault(int(number.group(1)), {})[corner] = side if free.consistent(side) else None
    for bout in bouts.values():
        rounds, ok = [], bout["rounds"] is not None
        for number in sorted(bout["rounds"] or {}):
            both = bout["rounds"][number]
            if not (both.get("a") and both.get("b")):
                ok = False
                break
            rounds.append({"round": number, "a": both["a"], "b": both["b"]})
        ok = ok and rounds and [r["round"] for r in rounds] == list(range(1, len(rounds) + 1)) and \
            isinstance(bout["round"], int) and len(rounds) == bout["round"]
        bout["rounds"] = rounds if ok else []
    return bouts


def archive_records(path: Path) -> dict:
    """date|pair -> archived UFC record."""
    fights = json.loads(path.read_text(encoding="utf-8"))["fights"]
    out = {}
    for record in fights.values():
        day = free.parse_date(record.get("date"))
        if day and str(record.get("promotion", "")).upper() == "UFC":
            out[f"{day.isoformat()}|{free.pair_key(record.get('fighterA'), record.get('fighterB'))}"] = record
    return out


def fully_measured(record: dict | None) -> bool:
    rounds = (record or {}).get("rounds") or []
    return bool(rounds) and all(isinstance((r.get(c) or {}).get("sigLanded"), int) for r in rounds for c in ("a", "b"))


def fought_before_start(get) -> list[str]:
    """Folded names of every fighter with a UFC bout before START (UFC 1 to UFC 27). Their UFC careers are only
    partly held here, so a profile keeps "UFC record since 2000"; anyone else's held fights are their whole UFC career
    (owner, 9 Dec 2026: Demian Maia, UFC debut 2007, read "UFC record since 2000")."""
    dates = {}
    for row in csv.DictReader(io.StringIO(get("ufc_event_details"))):
        day = free.parse_date(row.get("DATE"))
        if day:
            dates[str(row.get("EVENT", "")).strip()] = day
    names = set()
    for row in csv.DictReader(io.StringIO(get("ufc_fight_results"))):
        day, pair = dates.get(str(row.get("EVENT", "")).strip()), split_names(row.get("BOUT"))
        if day and pair and day < START:
            names.update(free.norm(n) for n in pair)
    return sorted(n for n in names if n)


def build(get, archive_path: Path | None = None) -> tuple[dict, dict]:
    export = read_export(get)
    archived = archive_records(archive_path or DATA / "ufc-research-archive.json")
    kept = {}
    for key, bout in sorted(export.items()):
        if fully_measured(archived.get(key)):
            continue   # the archive measures this fight: it stays authoritative
        out = {k: v for k, v in bout.items() if k != "rounds"}
        # Rounds as [round, [a values], [b values]] in FIELDS order (compact; null = not published).
        out["rounds"] = [[r["round"], [r["a"][f] for f in FIELDS], [r["b"][f] for f in FIELDS]] for r in bout["rounds"]]
        kept[key] = out
    built = {"schema": SCHEMA, "source": free.SOURCE_LABEL, "from": START.isoformat(), "fields": list(FIELDS),
             "sharedNames": shared_names(get), "foughtBeforeStart": fought_before_start(get), "fights": kept}
    return built, {"export": export, "archived": archived}


COMPARE = ("sigLanded", "sigAttempted", "totalLanded", "knockdowns", "takedowns", "takedownAttempts", "subAttempts",
           "controlSec", "headLanded", "bodyLanded", "legLanded")


def agreement(export: dict, archived: dict, bouts_path: Path) -> dict:
    """How often the export and the archive agree on the fights both measure, field by field and on results."""
    bouts = json.loads(bouts_path.read_text(encoding="utf-8")).get("bouts") or {}
    fields = {f: [0, 0, 0] for f in COMPARE}   # [same, within 1, compared]
    fights = same_fight = 0
    results = Counter()
    examples = []
    for key, record in archived.items():
        bout = export.get(key)
        if not bout:
            continue
        if fully_measured(record) and bout["rounds"]:
            fights += 1
            swap = free.norm(record.get("fighterA")) != free.norm(bout["a"])
            mine = {r["round"]: r for r in bout["rounds"]}
            all_same = True
            for r in record.get("rounds") or []:
                other = mine.get(r.get("round"))
                if not other:
                    all_same = False
                    continue
                for corner in ("a", "b"):
                    theirs = other["b" if (corner == "a") == swap else "a"]
                    for f in COMPARE:
                        x, y = (r.get(corner) or {}).get(f), theirs.get(f)
                        if isinstance(x, int) and isinstance(y, int):
                            fields[f][2] += 1
                            fields[f][0] += x == y
                            fields[f][1] += abs(x - y) <= 1
                            if x != y:
                                all_same = False
                                if len(examples) < 8 and f == "sigLanded":
                                    examples.append(f"{key}: round {r.get('round')} {f} archive {x}, export {y}")
            same_fight += all_same
        source = bouts.get(str((record.get("sources") or {}).get("ufcalendar", {}).get("id"))) or {}
        res = source.get("result") or {}
        if source and res:
            names = {str(source.get(c, {}).get("id")): source.get(c, {}).get("name") for c in ("a", "b")}
            won = names.get(str(res.get("winnerId")))
            theirs = bout["a"] if bout["winner"] == "a" else bout["b"] if bout["winner"] == "b" else None
            if won and theirs:
                results["winnerCompared"] += 1
                results["winnerSame"] += free.norm(won) == free.norm(theirs)
            if isinstance(res.get("round"), int) and isinstance(bout["round"], int):
                results["roundCompared"] += 1
                results["roundSame"] += res["round"] == bout["round"]
    return {"fightsCompared": fights, "fightsIdentical": same_fight, "fields": fields, "results": dict(results),
            "examples": examples}


def report_md(built: dict, check: dict, export: dict) -> str:
    years = Counter(k[:4] for k in built["fights"])
    measured = sum(1 for f in built["fights"].values() if f["rounds"])
    pct = lambda a, b: f"{100 * a / b:.2f}%" if b else "n/a"
    lines = [
        "# UFC history from UFCStats: agreement with the saved archive",
        "",
        f"Export bouts from {built['from']} (UFC 28): {len(export):,}. Kept for the build (the archive does not measure them in full): "
        f"{len(built['fights']):,}, of which {measured:,} with every round measured. Names shared by two UFCStats fighters: {len(built['sharedNames'])}.",
        "",
        "## Round statistics on the fights both sources measure",
        "",
        f"Fights compared: {check['fightsCompared']:,}; identical in every compared field and round: "
        f"{check['fightsIdentical']:,} ({pct(check['fightsIdentical'], check['fightsCompared'])}).",
        "",
        "| Field | Same | Within 1 | Compared |",
        "|---|---|---|---|",
    ]
    for f, (same, near, n) in check["fields"].items():
        lines.append(f"| {f} | {pct(same, n)} | {pct(near, n)} | {n:,} |")
    r = check["results"]
    lines += ["", "## Results", "",
              f"Winner: {pct(r.get('winnerSame', 0), r.get('winnerCompared', 0))} the same of {r.get('winnerCompared', 0):,} compared. "
              f"Finishing round: {pct(r.get('roundSame', 0), r.get('roundCompared', 0))} the same of {r.get('roundCompared', 0):,}.",
              "", "## Examples of differences", ""] + [f"- {e}" for e in check["examples"] or ["none"]]
    lines += ["", "## Kept bouts by year", "", " · ".join(f"{y}: {n}" for y, n in sorted(years.items())), ""]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(OUT))
    parser.add_argument("--export-dir", help="folder holding the export's CSV files (default: download them)")
    parser.add_argument("--report", help="also write the agreement report (Markdown) here")
    args = parser.parse_args()
    get = local_or_fetch(Path(args.export_dir) if args.export_dir else None)
    built, parts = build(get)
    # A truncated or broken download would silently drop fights: keep the previous file instead (exit 3, as the tale
    # of the tape guard does). Fights only leave this file when the archive comes to measure them, a few at a time.
    out = Path(args.out)
    try:
        before = len(json.loads(out.read_text(encoding="utf-8")).get("fights") or {})
    except (OSError, ValueError):
        before = 0
    if before and len(built["fights"]) < before * (1 - SHRINK_LIMIT):
        print(f"kept the previous file: {len(built['fights'])} bouts against {before} before", file=sys.stderr)
        sys.exit(3)
    out.write_text(json.dumps(built, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n",
                              encoding="utf-8")
    if args.report:
        check = agreement(parts["export"], parts["archived"], DATA / "ufcalendar-rich-progress.json")
        Path(args.report).write_text(report_md(built, check, parts["export"]), encoding="utf-8")
    measured = sum(1 for f in built["fights"].values() if f["rounds"])
    print(f"{len(built['fights'])} bouts kept ({measured} fully measured) from {built['from']}; "
          f"{len(built['sharedNames'])} shared names", file=sys.stderr)


if __name__ == "__main__":
    main()
