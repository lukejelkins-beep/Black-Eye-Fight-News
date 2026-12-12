#!/usr/bin/env python3
"""Record what official result pages say for each pilot bout, so build-boxing-careers.py can certify it.

Input: a reading of an official source, saved under research/boxing-careers/ and read in a browser because the
container cannot reach the bodies' sites. Two formats so far:
- "wba" (WBA Fights Master Scores fight history per boxer): date, method text ("TKO 8rd 0:45 min", "UD 12rd",
  "DRAW 12rd", "8rd"), the two boxers as the WBA lists them, and which of them won (0, 1, or -1 for a draw).
- "ibf" (IBF/USBA results by month): date, the IBF's result line ("Inoue won KO RD 4", "Usyk won 12-Round UD",
  "Inoue won 10RD TKO", "Inoue won UD"), and the two boxers. The winner is the surname before "won".
- "boxrec" (BoxRec box-pro record, owner's permission, 10 Dec 2026): date, opponent, "W-UD" / "L-MD" / "D-SD" /
  "W-TD-U", and "8/12" (round reached / scheduled). Owner, 10 Dec 2026: BoxRec is a primary source and its
  match certifies a bout like an official result (one count); its checks carry kind "record-keeper" for the record.

Each row is matched to one bout of the boxer's career (data/boxing/careers/<slug>.json) by date (same day or one day
apart, because sanctioning bodies sometimes use the US date of a fight held in Asia) and opponent surname. The row is
then written into data/boxing/careers/official-results.json as a "check" on that bout: what the official page says,
in BEFN's terms. The page is added to the bout's pages if Boxerbook had not listed it. Nothing is judged here: the
careers build compares the check with Wikipedia.

Fail closed: a row that matches no bout, or more than one, stops the run. Re-running replaces this source's checks.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CAREERS = ROOT / "data" / "boxing" / "careers"
METHOD = re.compile(r"^(?:(UD|SD|MD|KO|TKO|RTD|DQ|TD|DRAW|NC) )?(\d{1,2})rd(?: (\d{1,2}:\d\d) min)?$")


class ReadError(Exception):
    pass


def words(s: str) -> set[str]:
    s = unicodedata.normalize("NFKD", s.replace("ı", "i").replace("ł", "l").replace("Ł", "L").replace("'", "").replace("’", "")).encode("ascii", "ignore").decode().lower()
    w = re.findall(r"[a-z]+", s)
    return {x for x in w if len(x) > 2 and x not in {"jr", "sr"}} or set(w)


def surname(name: str) -> set[str]:
    """Every word of a name but the first, so 'David Morrell Jr' is not mistaken for 'David Benavidez'."""
    w = [x for x in re.findall(r"[A-Za-z]+", unicodedata.normalize("NFKD", name.replace("ı", "i").replace("ł", "l").replace("Ł", "L").replace("'", "").replace("’", "")).encode("ascii", "ignore").decode())]
    return words(" ".join(w[1:])) or words(name)


def parse_method(text: str) -> dict:
    m = METHOD.match(text.strip())
    if not m:
        raise ReadError(f"unreadable method {text!r}")
    method = m.group(1)
    return {"method": None if method in (None, "DRAW") else method, "round": int(m.group(2)), "time": m.group(3)}


IBF_METHODS = {"ud": "UD", "sd": "SD", "md": "MD", "ko": "KO", "tko": "TKO", "rtd": "RTD", "dq": "DQ"}


def parse_ibf(text: str, a: str, b: str) -> tuple[int, dict]:
    """'Inoue won 10RD TKO' -> (winner index, {method, round, time}). The number is the last round boxed."""
    m = re.match(r"^\s*([A-Za-z' .-]+?) won\b(.*)$", text, re.I)
    if not m:
        raise ReadError(f"unreadable IBF result {text!r}")
    who = words(m.group(1))
    winner = 0 if who & surname(a) else 1 if who & surname(b) else None
    if winner is None:
        raise ReadError(f"IBF winner {m.group(1)!r} is neither {a!r} nor {b!r}")
    toks = re.findall(r"[a-z]+|\d+", m.group(2).lower())
    methods = [IBF_METHODS[t] for t in toks if t in IBF_METHODS]
    rounds = [int(t) for t in toks if t.isdigit()]
    unknown = [t for t in toks if not t.isdigit() and t not in IBF_METHODS and t not in {"round", "rd", "by", "in"}]
    if len(methods) != 1 or len(rounds) > 1 or unknown:
        raise ReadError(f"unreadable IBF result {text!r}")
    return winner, {"method": methods[0], "round": rounds[0] if rounds else None, "time": None}


BOXREC_RESULT = re.compile(r"^(W|L|D|NC)(?:-(UD|SD|MD|KO|TKO|RTD|DQ|TD|PTS|ND|NC)(?:-[A-Z])?)?$")


def parse_boxrec(result: str, rounds: str) -> dict:
    m = BOXREC_RESULT.match(result or "")
    r = re.match(r"^(\d{1,2})/(\d{1,2})$", rounds or "")
    if m and not (rounds or "").strip():  # BoxRec does not know the round: compared on result and method only
        return {"result": m.group(1), "method": m.group(2), "round": None, "time": None}
    if not m or not r:
        raise ReadError(f"unreadable BoxRec result {result!r} {rounds!r}")
    return {"result": m.group(1), "method": m.group(2), "round": int(r.group(1)), "time": None}


def read_boxrec(reading: dict, careers: dict, skipped: dict | None = None) -> dict:
    """With skipped (a dict), a boxer whose rows cannot all be placed is left out whole and listed there."""
    out: dict = {}
    for slug, v in reading["boxers"].items():
        if skipped is None:
            out.update(_read_boxrec_one(reading, careers, slug, v))
            continue
        try:
            out.update(_read_boxrec_one(reading, careers, slug, v))
        except ReadError as e:
            skipped[slug] = str(e)
    return out


def _read_boxrec_one(reading: dict, careers: dict, slug: str, v: dict) -> dict:
    out: dict = {}
    if True:
        career = careers[slug]
        url = reading["url"].replace("{id}", str(v["boxrecId"]))
        for date, opp, result, rounds in v["rows"]:
            opp = opp.rstrip("*").strip()
            day = dt.date.fromisoformat(date)
            # A boxer never fights twice on one day, so the date finds the bout. Opponent names differ in spelling
            # and ring names (Karoon Jarupianlerd is Wikipedia's "Petchbarngborn Kokietgym"); when the surnames do
            # not overlap the check keeps BoxRec's name under opponentAsListed for review and does not compare it.
            hits = [x for x in career["bouts"] if x["date"] == date]
            if not hits:
                # Dates disagree (Usyk-Mendoza: BoxRec 14 Dec 2013, Wikipedia 7 Dec): find the bout by opponent
                # within a month so the build reports the date conflict instead of losing the row.
                hits = [x for x in career["bouts"]
                        if abs((dt.date.fromisoformat(x["date"]) - day).days) <= 31 and surname(opp) & words(x["opponent"])]
            if not hits:
                # One day apart (US date of a fight abroad) under another name (Lomachenko's Thai opponent is
                # Chonlatarn Piriyapinyo on Wikipedia, Suriya Tatakhun on BoxRec): the only bout that day+-1.
                hits = [x for x in career["bouts"] if abs((dt.date.fromisoformat(x["date"]) - day).days) <= 1]
            if len(hits) != 1:
                raise ReadError(f"{slug} {date} vs {opp}: {len(hits)} bouts on that date")
            same = bool(surname(opp) & words(hits[0]["opponent"]))
            out.setdefault(slug, {})[str(hits[0]["no"])] = {
                "source": "BoxRec", "kind": "record-keeper", "url": url, "retrieved": reading["retrieved"],
                "date": date, **({"opponent": opp} if same else {"opponentAsListed": opp}), **parse_boxrec(result, rounds)}
    return out


def read_wba(reading: dict, careers: dict) -> dict:
    """Rows of a reading (WBA or IBF format) -> {slug: {bout no: check}}."""
    out: dict = {}
    fmt = reading.get("format", "wba")
    for slug, v in reading["boxers"].items():
        career = careers[slug]
        me = surname(career["name"]) | set(v.get("alsoKnownAs", []))
        url = reading["url"].replace("{id}", str(v.get("wbaId", "")))
        for row in v["rows"]:
            if fmt == "ibf":
                date, text, a, b = row
                winner, parsed = parse_ibf(text, a, b)
            else:
                date, method, a, b, winner = row
                parsed = parse_method(method)
            side = 0 if surname(a) & me else 1 if surname(b) & me else None
            if side is None:
                raise ReadError(f"{slug} {date}: neither {a!r} nor {b!r} is the boxer")
            opp = (a, b)[1 - side]
            day = dt.date.fromisoformat(date)
            hits = [x for x in career["bouts"]
                    if abs((dt.date.fromisoformat(x["date"]) - day).days) <= 1 and surname(opp) & words(x["opponent"])]
            if len(hits) != 1:
                raise ReadError(f"{slug} {date} vs {opp}: {len(hits)} matching bouts")
            check = {"source": reading.get("sourceName") or ("IBF/USBA Results" if fmt == "ibf" else "WBA Fights Master Scores"), "url": url, "retrieved": reading["retrieved"],
                     "date": date, "opponent": opp.title(),
                     "result": "D" if winner == -1 else "W" if winner == side else "L", **parsed}
            out.setdefault(slug, {})[str(hits[0]["no"])] = check
    return out


def merge(register: dict, checks: dict) -> int:
    n = 0
    for slug, bouts in checks.items():
        for no, check in bouts.items():
            entry = register["boxers"].setdefault(slug, {}).setdefault(no, {"pages": []})
            entry["checks"] = [c for c in entry.get("checks", []) if c["source"] != check["source"]] + [check]
            name = check["source"]
            entry["pages"] = [p for p in entry["pages"] if p["name"] != name] + [{"name": name, "url": check["url"]}]
            entry["checked"] = True
            n += 1
    return n


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("reading", type=Path)
    ap.add_argument("--register", type=Path, default=CAREERS / "official-results.json")
    ap.add_argument("--per-boxer", action="store_true", help="leave out (and list) a boxer whose rows cannot be placed, instead of stopping")
    a = ap.parse_args(argv)
    reading = json.loads(a.reading.read_text())
    careers = {s: json.loads((CAREERS / f"{s}.json").read_text()) for s in reading["boxers"] if (CAREERS / f"{s}.json").exists()}
    skipped: dict = {}
    reading["boxers"] = {s: v for s, v in reading["boxers"].items() if s in careers or skipped.setdefault(s, "no career file") is None}
    try:
        checks = read_boxrec(reading, careers, skipped if a.per_boxer else None) if reading.get("format") == "boxrec" else read_wba(reading, careers)
    except ReadError as e:
        print(f"FAILED: {e}", file=sys.stderr)
        return 1
    register = json.loads(a.register.read_text())
    n = merge(register, checks)
    register["boxers"] = {s: dict(sorted(b.items(), key=lambda kv: int(kv[0]))) for s, b in sorted(register["boxers"].items())}
    a.register.write_text(json.dumps(register, ensure_ascii=False, indent=1) + "\n")
    print(f"{n} bouts checked against {reading['source']}")
    for s_, why in skipped.items():
        print(f"SKIPPED {s_}: {why}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
