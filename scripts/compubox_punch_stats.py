#!/usr/bin/env python3
"""Turn CompuBox round-by-round report text into BEFN punch-stat files.

Input: a TSV of `<compubox report id>\t<pipe-joined text strings>` taken from the
PDF that https://beta.compuboxdata.com/round-stats/<id> serves (the text runs in
reading order). The owner holds CompuBox's permission to use this data (10 Dec 2026).

Every bout is checked before it is written:
  * jabs + power punches = total punches, in every round, for both boxers;
  * the round sums equal CompuBox's own Final Punch Stat Report totals.
A bout that fails a check is refused, never written.

Output: data/boxing/punch-stats/<slug>.json, one file per boxer, one entry per bout.
"""
import argparse, json, re, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "boxing" / "punch-stats"
SOURCE_PAGE = "https://beta.compuboxdata.com/round-stats/{id}"
SECTIONS = {"Total Punches Landed / Thrown": "total", "Jab Landed / Thrown": "jabs",
            "Power Punches Landed / Thrown": "power"}

# BEFN display names for the CompuBox surnames in each pilot bout, plus the BEFN result id.
PILOT = {
    "17041": {"result": "kabayel-hysa-2026-11-28-agitkabayel", "names": {"KABAYEL": "Agit Kabayel", "HYSA": "Nelson Hysa"}},
    "17060": {"result": "walker-rocha-2026-12-05-galalyafai", "names": {"YAFAI": "Galal Yafai", "AJITO": "Eduardo Ajito"}},
    "17061": {"result": "walker-rocha-2026-12-05-conahwalker", "names": {"WALKER": "Conah Walker", "ROCHA": "Alexis Rocha"}},
    "17063": {"result": "benavidez-cieslak-2026-12-05-davidbenavidez", "names": {"BENAVIDEZ": "David Benavidez", "CIESLAK": "Michał Cieślak"}},
    "17064": {"result": "benavidez-cieslak-2026-12-05-vergilortizjr", "names": {"ORTIZ": "Vergil Ortiz Jr.", "MENDOZA": "Brian Mendoza"}},
}


def slugify(name):
    s = unicodedata.normalize("NFKD", name.replace("ł", "l").replace("Ł", "L"))
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def lt(cell):
    m = re.fullmatch(r"(\d+)/(\d+)", cell)
    return None if cell == "-/-" else (int(m.group(1)), int(m.group(2))) if m else "bad"


def parse(report_id, text):
    parts = text.split("|")
    head = re.fullmatch(r"(.+?) (KO|TKO|RTD|UD|MD|SD|D|DQ|NC|TD) (\d+) (.+)", parts[0])
    if not head:
        raise ValueError(f"{report_id}: cannot read headline {parts[0]!r}")
    date_m = re.match(r"(\d\d)/(\d\d)/(\d\d) - (.+)", parts[1])
    date = f"20{date_m.group(3)}-{date_m.group(1)}-{date_m.group(2)}"
    stats, corners, i = {}, [], 2
    while i < len(parts):
        key = SECTIONS.get(parts[i])
        if key:
            i += 1
            n = 0
            while parts[i].isdigit():
                n += 1; i += 1
            for _ in range(2):
                who = parts[i]; cells = parts[i + 1:i + 1 + n]; i += 1 + 2 * n
                if who not in corners: corners.append(who)
                stats.setdefault(who, {})[key] = [lt(c) for c in cells]
        elif parts[i] == "Final Punch Stat Report":
            i += 4
            for _ in range(2):
                who = parts[i]; vals = parts[i + 1:i + 4]; i += 7
                fin = {}
                for k, v in zip(("total", "jabs", "power"), vals):
                    m = re.fullmatch(r"(\d+) \((\d+)\)/(\d+)", v)
                    fin[k] = {"landed": int(m.group(1)), "bodyLanded": int(m.group(2)), "thrown": int(m.group(3))}
                stats[who]["final"] = fin
            break
        else:
            i += 1
    rounds_fought = int(head.group(3))
    for who in corners:
        s = stats[who]
        for k in ("total", "jabs", "power"):
            if any(c == "bad" for c in s[k]): raise ValueError(f"{report_id}: unreadable cell for {who}")
            if any(c is None for c in s[k][:rounds_fought]) or any(c for c in s[k][rounds_fought:]):
                raise ValueError(f"{report_id}: {who} {k} rounds do not match {rounds_fought} rounds fought")
            tot = [sum(c[j] for c in s[k][:rounds_fought]) for j in (0, 1)]
            if tot != [s["final"][k]["landed"], s["final"][k]["thrown"]]:
                raise ValueError(f"{report_id}: {who} {k} rounds sum {tot} != final {s['final'][k]}")
        for r in range(rounds_fought):
            if [s["jabs"][r][j] + s["power"][r][j] for j in (0, 1)] != list(s["total"][r]):
                raise ValueError(f"{report_id}: {who} round {r+1} jabs+power != total")
    return {"id": report_id, "headline": parts[0], "winnerSurname": head.group(1).split()[-1],
            "method": head.group(2), "rounds": rounds_fought, "date": date, "location": date_m.group(4),
            "corners": corners, "stats": stats}


def boxer_entry(bout, me, opp, names, result_id):
    def side(who):
        s = bout["stats"][who]
        return {"rounds": [{"round": r + 1, **{k: {"landed": s[k][r][0], "thrown": s[k][r][1]} for k in ("total", "jabs", "power")}}
                           for r in range(bout["rounds"])],
                "fight": s["final"]}
    return {"date": bout["date"], "opponent": names[opp], "befnResultId": result_id,
            "compubox": {"method": bout["method"], "roundsFought": bout["rounds"], "location": bout["location"],
                         "winner": names[me] if bout["winnerSurname"] == me else names[opp]},
            "boxer": side(me), "opponentStats": side(opp),
            "source": {"name": "CompuBox", "url": SOURCE_PAGE.format(id=bout["id"]), "reportId": bout["id"],
                       "retrieved": "2026-12-10", "permission": "Owner holds CompuBox permission (10 Dec 2026)"}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("tsv"); ap.add_argument("--out", default=str(OUT_DIR))
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    files = {}
    for line in Path(a.tsv).read_text(encoding="utf-8").splitlines():
        rid, text = line.split("\t", 1)
        meta = PILOT[rid]
        bout = parse(rid, text)
        for me in bout["corners"]:
            opp = [c for c in bout["corners"] if c != me][0]
            name = meta["names"][me]
            files.setdefault(name, []).append(boxer_entry(bout, me, opp, meta["names"], meta["result"]))
    for name, bouts in sorted(files.items()):
        p = out / f"{slugify(name)}.json"
        doc = {"boxer": name, "source": "CompuBox", "bouts": sorted(bouts, key=lambda b: b["date"], reverse=True)}
        p.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(p.relative_to(ROOT) if p.is_relative_to(ROOT) else p)


if __name__ == "__main__":
    sys.exit(main())
