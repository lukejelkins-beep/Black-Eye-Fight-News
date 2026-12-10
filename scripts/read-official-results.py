#!/usr/bin/env python3
"""Record what official result pages say for each pilot bout, so build-boxing-careers.py can certify it.

Input: a reading of an official source, saved under research/boxing-careers/ (first one: the WBA Fights Master Scores
fight history per boxer, wba-master-scores-2026-12-10.json, read in a browser because the container cannot reach
wbaboxing.com). Each row: date, method text ("TKO 8rd 0:45 min", "UD 12rd", "DRAW 12rd", "8rd"), the two boxers as the
WBA lists them, and which of them won.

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
    s = unicodedata.normalize("NFKD", s.replace("ı", "i")).encode("ascii", "ignore").decode().lower()
    w = re.findall(r"[a-z]+", s)
    return {x for x in w if len(x) > 2 and x not in {"jr", "sr"}} or set(w)


def surname(name: str) -> set[str]:
    """Every word of a name but the first, so 'David Morrell Jr' is not mistaken for 'David Benavidez'."""
    w = [x for x in re.findall(r"[A-Za-z]+", unicodedata.normalize("NFKD", name.replace("ı", "i")).encode("ascii", "ignore").decode())]
    return words(" ".join(w[1:])) or words(name)


def parse_method(text: str) -> dict:
    m = METHOD.match(text.strip())
    if not m:
        raise ReadError(f"unreadable method {text!r}")
    method = m.group(1)
    return {"method": None if method in (None, "DRAW") else method, "round": int(m.group(2)), "time": m.group(3)}


def read_wba(reading: dict, careers: dict) -> dict:
    """WBA rows -> {slug: {bout no: check}}."""
    out: dict = {}
    for slug, v in reading["boxers"].items():
        career = careers[slug]
        me = surname(career["name"]) | set(v.get("alsoKnownAs", []))
        url = reading["url"].replace("{id}", str(v["wbaId"]))
        for date, method, a, b, winner in v["rows"]:
            side = 0 if surname(a) & me else 1 if surname(b) & me else None
            if side is None:
                raise ReadError(f"{slug} {date}: neither {a!r} nor {b!r} is the boxer")
            opp = (a, b)[1 - side]
            day = dt.date.fromisoformat(date)
            hits = [x for x in career["bouts"]
                    if abs((dt.date.fromisoformat(x["date"]) - day).days) <= 1 and surname(opp) & words(x["opponent"])]
            if len(hits) != 1:
                raise ReadError(f"{slug} {date} vs {opp}: {len(hits)} matching bouts")
            check = {"source": "WBA Fights Master Scores", "url": url, "retrieved": reading["retrieved"],
                     "date": date, "opponent": opp.title(),
                     "result": "D" if winner == -1 else "W" if winner == side else "L", **parse_method(method)}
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
    a = ap.parse_args(argv)
    reading = json.loads(a.reading.read_text())
    careers = {s: json.loads((CAREERS / f"{s}.json").read_text()) for s in reading["boxers"]}
    try:
        checks = read_wba(reading, careers)
    except ReadError as e:
        print(f"FAILED: {e}", file=sys.stderr)
        return 1
    register = json.loads(a.register.read_text())
    n = merge(register, checks)
    register["boxers"] = {s: dict(sorted(b.items(), key=lambda kv: int(kv[0]))) for s, b in sorted(register["boxers"].items())}
    a.register.write_text(json.dumps(register, ensure_ascii=False, indent=1) + "\n")
    print(f"{n} bouts checked against {reading['source']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
