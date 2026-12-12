#!/usr/bin/env python3
"""Build certified-style boxer careers for the profile pages (owner, 10 Dec 2026: "boxer profiles just like the mma ones").

Input: a Wikipedia extract (research/boxing-careers/wikipedia-extract-*.json): each boxer's "Professional boxing record"
table rows, cleaned of wiki markup, plus four infobox facts. Optional: an official-results register
(data/boxing/careers/official-results.json) that names, per bout, the commission or sanctioning-body result pages and,
once someone has read them ("checked": true), what they say (date, opponent, result, method, round).

Output: data/boxing/careers/<slug>.json, one per boxer, and data/boxing/careers/index.json (slug -> name, record).

Certification (owner's pick, 10 Dec 2026): a bout is "certified" when the Wikipedia row and an official result
(commission or sanctioning body) agree on opponent, winner, decision vs stoppage and round, within a day (see compare()). A bout without an official result is
"single-source": shown, never hidden, and labelled. Boxerbook is not a second source (it builds its records from
Wikipedia), but its bout pages list official results, which is how they are found.

Fail closed: a row that cannot be read, a record column that does not follow from the results, or dates out of order
stop the build for that boxer. Nothing is guessed.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "boxing" / "careers"
FULL_MONTHS = set("January February March April May June July August September October November December".split())
MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
RESULTS = {"Win": "W", "Loss": "L", "Draw": "D", "NC": "NC", "No contest": "NC"}
DECISIONS = {"UD", "SD", "MD", "PTS", "TD"}
STOPPAGES = {"KO", "TKO", "RTD"}
# The four world sanctioning bodies plus The Ring. A "(Regular)" or interim belt is not the world title (BEFN's
# title tracker leaves both out); regional and secondary belts (Silver, Youth, Inter-Continental, NABF...) never count.
WORLD_ORGS = ("WBA", "WBC", "IBF", "WBO", "The Ring")
NOT_WORLD = re.compile(r"\b(interim|Silver|Youth|Inter-Continental|Intercontinental|Latino|Fedecentro|NABF|NABO|"
                       r"Continental|OPBF|Japanese|International|Diamond|Franchise)\b", re.I)
DIVISION_NAMES = {
    "junior flyweight": "light flyweight", "junior bantamweight": "super flyweight",
    "junior featherweight": "super bantamweight", "junior lightweight": "super featherweight",
    "junior welterweight": "super lightweight", "light welterweight": "super lightweight",
    "junior middleweight": "super welterweight", "light middleweight": "super welterweight",
}
DIVISIONS = ("light flyweight", "flyweight", "super flyweight", "bantamweight", "super bantamweight", "featherweight",
             "super featherweight", "lightweight", "super lightweight", "welterweight", "super welterweight",
             "middleweight", "super middleweight", "light heavyweight", "cruiserweight", "heavyweight")


class CareerError(ValueError):
    pass


def iso_date(text: str) -> str:
    s = re.sub(r"\s+", " ", text.strip())
    s = re.sub(r"^(\d{1,2} [A-Z][a-z]+), (\d{4})$", r"\1 \2", s)          # "2 May, 2026"
    s = re.sub(r"^([A-Z][a-z]+) (\d{1,2}) (\d{4})$", r"\1 \2, \3", s)     # "Nov 6 2026"
    m = re.fullmatch(r"(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})", s)
    if m and m[2] in MONTHS:
        return f"{m[3]}-{MONTHS[m[2]]:02d}-{int(m[1]):02d}"
    m = re.fullmatch(r"([A-Z][a-z]{2}) (\d{1,2}), (\d{4})", s)
    if m and m[1] in MONTHS:
        return f"{m[3]}-{MONTHS[m[1]]:02d}-{int(m[2]):02d}"
    m = re.fullmatch(r"(\d{1,2}) ([A-Z][a-z]+) (\d{4})", s) or re.fullmatch(r"([A-Z][a-z]+) (\d{1,2}), (\d{4})", s)
    if m:
        d, mon, y = (m[1], m[2], m[3]) if m[1].isdigit() else (m[2], m[1], m[3])
        if mon[:3] in MONTHS and (len(mon) == 3 or mon in FULL_MONTHS):
            return f"{y}-{MONTHS[mon[:3]]:02d}-{int(d):02d}"
    raise CareerError(f"unreadable date {text!r}")


def result_of(text: str) -> str:
    s = re.sub(r"^\{\{[a-z0-9]+(?=[A-Z])", "", text.strip())  # "{{drawDraw" is a template the cleaner left
    if s not in RESULTS:
        raise CareerError(f"unreadable result {text!r}")
    return RESULTS[s]


def rounds_of(text: str, method: str):
    if re.fullmatch(r"\?(?: \(\?\))?", text.strip()):  # Wikipedia does not know the round: kept unknown, never guessed
        return None, None, None
    m = re.fullmatch(r"(\d+)(?: \((\d+)\))?,? ?(\d{1,2}:\d\d)?", text.strip())
    if not m:
        raise CareerError(f"unreadable round {text!r}")
    rnd = int(m[1])
    scheduled = int(m[2]) if m[2] else (rnd if method in DECISIONS else None)
    return rnd, scheduled, m[3]


def division_of(text: str) -> str:
    t = text.lower()
    for k, v in DIVISION_NAMES.items():
        t = t.replace(k, v)
    found = [d for d in DIVISIONS if re.search(r"\b" + d + r"\b", t)]
    return max(found, key=len) if found else ""


def title_events(notes: list[str]) -> list[dict]:
    """World titles in a bout's notes: [{"kind": won|retained|lost|for, "orgs": [...], "division": ...}]."""
    out = []
    for note in notes:
        m = re.match(r"(Won|Retained|Lost|For)\b(.*)", note.strip())
        if not m or not re.search(r"\btitles?\b", note):
            continue
        body = m[2]
        if NOT_WORLD.search(body):
            continue
        orgs = []
        for org in WORLD_ORGS:
            for hit in re.finditer(re.escape(org) + r"(?: \(([^)]*)\))?", body):
                if hit[1] and hit[1].lower() == "regular":
                    continue
                if org not in orgs:
                    orgs.append(org)
        if orgs:
            out.append({"kind": m[1].lower(), "orgs": orgs, "division": division_of(body)})
    return out


def bout_from_row(cells: list[str]) -> dict:
    if len(cells) < 8:
        raise CareerError(f"short row {cells!r}")
    no, res, rec, opp, method, rnds, date, venue = cells[:8]
    notes = cells[8] if len(cells) > 8 else ""
    method = method.split("|")[0].strip()
    rnd, scheduled, time = rounds_of(rnds, method)
    return {
        "no": int(no), "date": iso_date(date), "result": result_of(res), "recordAfter": re.sub(r"^(\d+-\d+(?:-\d+)?) \((\d+)\)$", r"\1 (\2 NC)", re.sub(r"^\{\{\w+\|", "", rec).replace("–", "-").replace("−", "-").strip()),
        "opponent": opp.strip(), "method": method, "round": rnd, "scheduledRounds": scheduled, "time": time,
        "venue": venue.strip() or None, "notes": [n.strip() for n in notes.split(";;") if n.strip()],
    }


def check_progression(bouts: list[dict]) -> None:
    w = l = d = nc = 0
    for b in bouts:
        w += b["result"] == "W"; l += b["result"] == "L"; d += b["result"] == "D"; nc += b["result"] == "NC"
        expected = f"{w}-{l}" + (f"-{d}" if d else "") + (f"-{nc}" if nc and not d else "")
        got = re.sub(r"\s*\(.*\)$", "", b["recordAfter"])
        base = f"{w}-{l}" + (f"-{d}" if d else "")
        ok = (expected, f"{w}-{l}-{d}" + (f" ({nc} NC)" if nc else ""), f"{base} ({nc})", f"{base} ({nc} NC)", f"{w}-{l}-{d}-{nc}")
        if got not in ok and b["recordAfter"] not in ok:
            raise CareerError(f"bout {b['no']}: record column {b['recordAfter']!r} does not follow from results ({expected})")
    dates = [b["date"] for b in bouts]
    if dates != sorted(dates):
        raise CareerError("bout dates are not in order")
    if [b["no"] for b in bouts] != list(range(1, len(bouts) + 1)):
        raise CareerError("bout numbers are not 1..n")


DECISIONS = {"UD", "SD", "MD", "PTS", "TD"}


def finish(method: str | None) -> str | None:
    """Decision, stoppage or disqualification: the level at which an official page must agree with Wikipedia."""
    if method is None:
        return None
    if method in ("NC", "ND"):  # BoxRec writes an overturned result as NC-ND ("no decision"), Wikipedia as NC
        return "no contest"
    return "decision" if method in DECISIONS else "stoppage" if method in STOPPAGES else method


def compare(bout: dict, check: dict) -> tuple[list[str], list[str]]:
    """Owner's rule (decision card, 10 Dec 2026): a bout certifies when the official page agrees on the winner, the
    opponent, decision vs stoppage and the round. KO/TKO/RTD wording, the stoppage time and a one-day date gap (the
    US date of a fight held in Asia) are logged as notes, not counted against it."""
    import datetime as dt
    hard, soft = [], []
    gap = abs((dt.date.fromisoformat(check["date"]) - dt.date.fromisoformat(bout["date"])).days)
    if gap > 1:
        hard.append("date")
    elif gap:
        soft.append(f"date {check['date']}")
    if check["result"] != bout["result"]:
        hard.append("result")
    if check.get("round") is not None and check["round"] != bout["round"]:
        hard.append("round")
    if check.get("method") and finish(check["method"]) != finish(bout["method"]):
        hard.append("method")
    elif check.get("method") and check["method"] != bout["method"]:
        soft.append(f"method {check['method']}")
    if check.get("time") and bout.get("time") and check["time"] != bout["time"]:
        soft.append(f"time {check['time']}")
    if check.get("opponent") and not (surname_words(check["opponent"]) & surname_words(bout["opponent"])):
        hard.append("opponent")
    return hard, soft


def surname_words(name: str) -> set[str]:
    import unicodedata
    w = re.findall(r"[a-z]+", unicodedata.normalize("NFKD", name.replace("ı", "i").replace("ł", "l").replace("Ł", "L").replace("'", "").replace("’", "")).encode("ascii", "ignore").decode().lower())
    return {x for x in w if len(x) > 2 and x not in {"jr", "sr"}} or set(w)


def official_match(bout: dict, off: dict | None) -> dict:
    """Compare a bout with the official results recorded for it; returns the bout's certification block."""
    if not off or not off.get("pages"):
        return {"status": "single-source"}
    pages = [{"name": x["name"], "url": x["url"]} for x in off["pages"]]
    checks = off.get("checks") or []
    if not checks:
        # Found (Boxerbook lists it) but no one has read the page yet: not a second source until it is read.
        return {"status": "official-unchecked", "official": pages}
    agreed, differs, notes = [], [], []
    for c in checks:
        hard, soft = compare(bout, c)
        (differs if hard else agreed).append({"source": c["source"], "kind": c.get("kind", "official"),
                                              **({"differs": hard} if hard else {})})
        notes += [f"{c['source']}: {n}" for n in soft]
    # Owner, 10 Dec 2026: "one count and use boxrec as a primary source". An official result or a BoxRec record that
    # agrees certifies the bout; any source that disagrees makes it a conflict.
    if differs:
        status = "conflict"
    elif agreed:
        status = "certified"
    else:
        status = "official-unchecked"
    block = {"status": status, "official": pages, "confirmedBy": [a["source"] for a in agreed]}
    if differs:
        block["differs"] = [{k: v for k, v in d.items() if k != "kind"} for d in differs]
    if notes:
        block["notes"] = notes
    return block


def fold(s: str) -> str:
    import unicodedata
    return re.sub(r"[^a-z]", "", unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower())


def build(slug: str, boxer: dict, official: dict, retrieved: str, corrections: dict | None = None) -> dict:
    bouts = sorted((bout_from_row(c) for c in boxer["rows"]), key=lambda b: b["no"])
    for b in bouts:
        fix = (corrections or {}).get(str(b["no"]))
        if fix:
            # Owner's ruling replaces the Wikipedia value (e.g. Usyk-Mendoza date from BoxRec); recorded on the bout.
            for k in ("date", "result", "method", "round"):
                if k in fix:
                    b[k] = fix[k]
            b["correctedFrom"] = fix["from"]
    check_progression(bouts)
    off = official.get(slug, {})
    for b in bouts:
        b["titles"] = title_events(b["notes"])
        b["sources"] = official_match(b, off.get(str(b["no"])))
    w = sum(b["result"] == "W" for b in bouts)
    rec = {"w": w, "l": sum(b["result"] == "L" for b in bouts), "d": sum(b["result"] == "D" for b in bouts),
           "nc": sum(b["result"] == "NC" for b in bouts),
           "ko": sum(b["result"] == "W" and b["method"] in STOPPAGES for b in bouts)}
    certified = sum(b["sources"]["status"] == "certified" for b in bouts)
    conflicts = sum(b["sources"]["status"] == "conflict" for b in bouts)
    linked = sum(b["sources"]["status"] == "official-unchecked" for b in bouts)
    return {
        "schema": 1, "slug": slug, "name": boxer["name"], "retrieved": retrieved,
        "source": {"name": "Wikipedia", "url": boxer["page"], "licence": "CC BY-SA 4.0"},
        "facts": boxer.get("infobox") or {}, "record": rec,
        "certification": {"rule": "Wikipedia + BoxRec or an official commission or sanctioning-body result per bout",
                          "bouts": len(bouts), "certified": certified, "conflicts": conflicts, "officialUnchecked": linked,
                          "status": "certified" if certified == len(bouts) else "partial" if certified else "single-source"},
        "bouts": bouts,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("extract", type=Path)
    ap.add_argument("--official", type=Path, default=OUT / "official-results.json")
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--corrections", type=Path, default=ROOT / "research" / "boxing-careers" / "owner-corrections.json")
    ap.add_argument("--checked-only", action="store_true",
                    help="build only boxers with a second-source reading in the register (the rest wait for BoxRec)")
    a = ap.parse_args(argv)
    ext = json.loads(a.extract.read_text())
    official = json.loads(a.official.read_text()).get("boxers", {}) if a.official.exists() else {}
    corrections = json.loads(a.corrections.read_text()).get("boxers", {}) if a.corrections.exists() else {}
    a.out.mkdir(parents=True, exist_ok=True)
    index, failed = {}, []
    for slug, boxer in sorted(ext["boxers"].items()):
        if a.checked_only and slug not in official:
            continue
        try:
            c = build(slug, boxer, official, ext["retrieved"], corrections.get(slug))
        except CareerError as e:
            failed.append((slug, str(e)))
            continue
        (a.out / f"{slug}.json").write_text(json.dumps(c, ensure_ascii=False, indent=1) + "\n")
        r = c["record"]
        index[slug] = {"name": c["name"], "record": f"{r['w']}-{r['l']}" + (f"-{r['d']}" if r["d"] else ""),
                       "ko": r["ko"], "status": c["certification"]["status"]}
        print(f"{slug}: {index[slug]['record']} ({r['ko']} KO), {c['certification']['certified']}/{len(c['bouts'])} certified")
    (a.out / "index.json").write_text(json.dumps({"schema": 1, "retrieved": ext["retrieved"], "boxers": index},
                                                 ensure_ascii=False, indent=1) + "\n")
    for slug, why in failed:
        print(f"FAILED {slug}: {why}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
