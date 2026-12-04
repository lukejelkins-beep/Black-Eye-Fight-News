#!/usr/bin/env python3
"""UFC title holders, for the small belt picture beside former champions on the stats boards (owner, 1 Dec 2026).

    python3 scripts/build-ufc-former-champions.py [--html saved-page.html]

Reads the championship history tables of English Wikipedia's "List of UFC champions" (one page, one request; or a
saved copy with --html) and writes data/ufc-former-champions.json: every fighter who has held an undisputed UFC title
in a division that still exists (men's eight, women's three, plus the defunct women's featherweight), with each reign's
division and date, and interim reigns listed separately. Names are matched to the stats build's fighters
(data/ufc-stats/alltime.json) by folded name; a name two fighters share, or one the stats do not know (champions
before UFC 28 in November 2000), is listed under "unmatched" and gets no belt. The fight data's own title flag is not
used: it also marks TUF finale wins and misses titles won before November 2000.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html as htmllib
import json
import re
import subprocess
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data/ufc-former-champions.json"
ALLTIME = ROOT / "data/ufc-stats/alltime.json"
PAGE = "List_of_UFC_champions"
API = f"https://en.wikipedia.org/w/api.php?action=parse&page={PAGE}&prop=text&format=json&formatversion=2"
# The page endpoint: same tables, used when the API refuses (it rate-limits shared addresses).
REST = f"https://en.wikipedia.org/api/rest_v1/page/html/{PAGE}"
UA = "BEFN-champion-list/1.0 (one page; python)"
DIVISIONS = {  # section anchor -> (division slug as in the stats build, label)
    "Heavyweight_Championship": ("heavyweight", "Heavyweight"),
    "Light_Heavyweight_Championship": ("light-heavyweight", "Light Heavyweight"),
    "Middleweight_Championship": ("middleweight", "Middleweight"),
    "Welterweight_Championship": ("welterweight", "Welterweight"),
    "Lightweight_Championship": ("lightweight", "Lightweight"),
    "Featherweight_Championship": ("featherweight", "Featherweight"),
    "Bantamweight_Championship": ("bantamweight", "Bantamweight"),
    "Flyweight_Championship": ("flyweight", "Flyweight"),
    "Women.27s_Bantamweight_Championship": ("womens-bantamweight", "Women's Bantamweight"),
    "Women.27s_Flyweight_Championship": ("womens-flyweight", "Women's Flyweight"),
    "Women.27s_Strawweight_Championship": ("womens-strawweight", "Women's Strawweight"),
    "Women.27s_Featherweight_Championship": ("womens-featherweight", "Women's Featherweight"),
}
# Wikipedia name -> the name the stats build uses
ALIASES = {"Cris Cyborg": "Cristiane Justino"}
TRANSLIT = str.maketrans({"ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "đ": "d", "Đ": "D", "ß": "ss", "æ": "ae", "Æ": "Ae"})


def fold(name: str) -> str:
    s = unicodedata.normalize("NFD", str(name or "").translate(TRANSLIT)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", s.lower())


def text(cell: str) -> str:
    s = re.sub(r"<sup[^>]*>.*?</sup>", "", cell, flags=re.S)
    return re.sub(r"\s+", " ", htmllib.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def parse_date(s: str):
    try:
        return dt.datetime.strptime(s.replace(".", ""), "%b %d, %Y").date().isoformat()
    except ValueError:
        try:
            return dt.datetime.strptime(s, "%B %d, %Y").date().isoformat()
        except ValueError:
            return None


def reign_days(cell: str):
    """'385 days' -> (385, False); '896 days (1,281 days)' -> (896, False); '80 days (incumbent)' -> (80, True);
    '? days' or '—' -> (None, False). The first number is this reign; a bracketed one is the fighter's total."""
    m = re.match(r"\s*([\d,]+)\s*days?", cell)
    return (int(m.group(1).replace(",", "")) if m else None), "incumbent" in cell.lower()


def defences_in(cell: str) -> int:
    """'1. def. A at UFC 1 on ... 2. def. B ...' -> 2. A no contest ('NC. vs. ...') is not a defence."""
    return len(re.findall(r"(?:^|\s)\d+\.\s*def\.", cell))


def section_table(soup, anchor: str):
    """The first table after a section heading; the API and the page endpoint spell the women's anchors differently."""
    for a in (anchor, anchor.replace(".27", "'")):
        h = soup.find(id=a)
        if h is not None:
            return h.find_next("table")
    return None


def reigns(page: str) -> list[dict]:
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(page, "html.parser")
    out = []
    for anchor, (slug, label) in DIVISIONS.items():
        table = section_table(soup, anchor)
        if table is None:
            raise SystemExit(f"section {anchor} not found: the page layout changed")
        for tr in table.find_all("tr"):
            for sup in tr.find_all("sup"):
                sup.decompose()
            cells = [re.sub(r"\s+", " ", c.get_text(" ", strip=True)) for c in tr.find_all(["th", "td"], recursive=False)]
            if len(cells) < 4:
                continue
            number, who = cells[0], cells[1]
            if number in ("No.", "Number") or not who or who == "Name":
                continue
            interim = not number[:1].isdigit()
            if interim and "interim" not in who.lower():
                continue
            name = re.sub(r"\s*\(\d+\)\s*$", "", re.split(r" def\. | promoted ", who)[0]).strip()
            name = ALIASES.get(name, name)
            days, incumbent = reign_days(cells[4]) if len(cells) > 4 else (None, False)
            out.append({"name": name, "division": slug, "divisionLabel": label, "interim": interim,
                        "won": parse_date(cells[3]), "event": cells[2],
                        "days": None if interim else days, "incumbent": incumbent and not interim,
                        "defences": defences_in(cells[5]) if len(cells) > 5 else None})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--html", help="a saved copy of the page's parsed HTML instead of fetching it")
    a = ap.parse_args()
    if a.html:
        page = Path(a.html).read_text(encoding="utf-8")
    else:
        raw = subprocess.run(["curl", "-sS", "--max-time", "60", "-A", UA, API], capture_output=True, check=True).stdout
        try:
            page = json.loads(raw)["parse"]["text"]
        except (ValueError, KeyError):
            page = subprocess.run(["curl", "-sS", "--fail", "--max-time", "60", "-A", UA, REST],
                                  capture_output=True, check=True).stdout.decode("utf-8")
    found = reigns(page)
    if len({r["division"] for r in found}) < len(DIVISIONS) or len(found) < 100:
        raise SystemExit(f"only {len(found)} reigns found: the page layout changed, keeping the old file")

    fighters = json.loads(ALLTIME.read_text(encoding="utf-8"))["fighters"]
    counts = Counter(fold(f[1]) for f in fighters)
    by_name = {fold(f[1]): f[0] for f in fighters}
    champions, unmatched = {}, []
    for r in found:
        key = fold(r["name"])
        if counts.get(key) != 1:
            unmatched.append({"name": r["name"], "division": r["division"], "won": r["won"],
                              **({} if r["interim"] else {"days": r["days"], "defences": r["defences"]}),
                              "interim": r["interim"], "why": "shared name" if counts.get(key) else "not in the stats (before UFC 28 or unknown)"})
            continue
        entry = champions.setdefault(by_name[key], {"name": r["name"], "undisputed": [], "interim": []})
        reign = {"division": r["division"], "label": r["divisionLabel"], "won": r["won"], "event": r["event"]}
        if not r["interim"]:
            reign.update(days=r["days"], defences=r["defences"], **({"incumbent": True} if r["incumbent"] else {}))
        entry["interim" if r["interim"] else "undisputed"].append(reign)
    doc = {
        "schema": 1, "asOf": dt.date.today().isoformat(),
        "source": {"page": f"https://en.wikipedia.org/wiki/{PAGE}", "licence": "CC BY-SA 4.0 (facts only, no text copied)"},
        "note": ("undisputed = held an undisputed UFC title; interim = interim reigns only, listed but not shown as a belt. "
                 "days = that reign's length as the list gives it (null when unknown; for an incumbent, as of asOf: count on "
                 "from won); defences = successful defences in that reign (a no contest is not one)."),
        "champions": dict(sorted(champions.items())),
        "unmatched": sorted(unmatched, key=lambda u: (u["division"], u["won"] or "")),
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    und = sum(1 for c in champions.values() if c["undisputed"])
    print(f"{len(found)} reigns · {und} fighters with an undisputed title · "
          f"{sum(1 for c in champions.values() if not c['undisputed'])} interim only · {len(unmatched)} unmatched")


if __name__ == "__main__":
    main()
