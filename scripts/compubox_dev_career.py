#!/usr/bin/env python3
"""CompuBox career averages from dev.compuboxdata.com -> data/boxing/compubox-career.json.

Owner shared dev.compuboxdata.com on 11 Dec 2026 and holds CompuBox's permission. The site has no fight
archive: its home page lists CompuBox's categorical leaders (top 10 per category) and links five
"By the numbers" reports, each a table of career per-round averages for a group of fighters.

Usage:
  python scripts/compubox_dev_career.py            # fetch the home page and the reports it links
  python scripts/compubox_dev_career.py --from DIR # parse saved pages (home.html, report-<id>.html)

Only the parsed numbers are written; the pages themselves are never saved in the repository.
Names are matched to BEFN boxer slugs through data/boxing/punch-stats and data/boxing/careers.
"""
import argparse, datetime, html, json, pathlib, re, sys, time, unicodedata, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
BASE = "https://dev.compuboxdata.com"
OUT = ROOT / "data/boxing/compubox-career.json"
ALIASES = {"saul alvarez": "canelo-alvarez", "canelo alvarez": "canelo-alvarez"}
COLUMNS = [  # report table header -> key
    ("+/-", "plusMinus"), ("Punches Lnd/Rd", "landedPerRound"), ("Punches Thr/Rd", "thrownPerRound"),
    ("Conn %", "connectPct"), ("Jabs Lnd/Rd", "jabsLandedPerRound"), ("Power Lnd/Rd", "powerLandedPerRound"),
    ("Power Conn %", "powerConnectPct"), ("OTC%", "opponentConnectPct"), ("OPC%", "opponentPowerConnectPct"),
    ("Opp. Lnd/Rd", "opponentLandedPerRound"), ("Pts", "points"),
]


def get(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "BEFN personal stats"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def text(fragment):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", fragment)).split())


def norm(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z]+", " ", s).split())


def slug_index():
    idx = {}
    for p in sorted((ROOT / "data/boxing/punch-stats").glob("*.json")):
        idx.setdefault(norm(json.loads(p.read_text(encoding="utf-8"))["boxer"]), p.stem)
    careers = ROOT / "data/boxing/careers/index.json"
    if careers.exists():
        for slug, b in json.loads(careers.read_text(encoding="utf-8")).get("boxers", {}).items():
            idx.setdefault(norm(b["name"]), slug)
    return idx


def number(v):
    v = v.strip().rstrip("%")
    try:
        return float(v)
    except ValueError:
        return None


def person(raw, idx):
    m = re.match(r"(.*?)\s*\((\d+)\)\s*$", raw)
    name, bouts = (m.group(1), int(m.group(2))) if m else (raw, None)
    key = norm(name)
    slug = ALIASES.get(key) or idx.get(key)
    return {"name": name.title(), "slug": slug or re.sub(r"\s+", "-", key), "matched": bool(slug), "fightsCounted": bouts}


def parse_report(page, idx):
    for tb in re.findall(r"<table.*?</table>", page, re.S):
        rows = [[text(c) for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", r, re.S)]
                for r in re.findall(r"<tr.*?</tr>", tb, re.S)]
        if not rows or not rows[0] or rows[0][0] != "Fighter":
            continue
        head = rows[0]
        out = []
        for r in rows[1:]:
            if len(r) != len(head):
                continue
            f = person(r[0], idx)
            for label, key in COLUMNS:
                if label in head:
                    f[key] = number(r[head.index(label)])
            out.append(f)
        return out
    return []


def parse_leaders(page, idx):
    """Home page: CATEGORY|unit|NAME|value|... repeated (top 10 per category)."""
    s = re.sub(r"<script.*?</script>|<style.*?</style>", "", page, flags=re.S)
    tokens = [t.strip() for t in html.unescape(re.sub(r"<[^>]+>", "|", s)).split("|")]
    tokens = [" ".join(t.split()) for t in tokens if t.strip()]
    if "Categorical Leaders" not in tokens:
        return []
    tokens = tokens[tokens.index("Categorical Leaders") + 1:]
    boards, i = [], 0
    while i + 1 < len(tokens):
        cat, unit = tokens[i], tokens[i + 1]
        if not (cat.isupper() and unit in ("+/-", "PUNCHES", "PERCENTAGE")):
            i += 1
            continue
        i += 2
        rows = []
        while i + 1 < len(tokens) and number(tokens[i + 1]) is not None and not tokens[i].replace(".", "").isdigit():
            p = person(tokens[i], idx)
            rows.append({"rank": len(rows) + 1, "name": p["name"], "slug": p["slug"], "matched": p["matched"],
                         "value": number(tokens[i + 1])})
            i += 2
        if rows:
            boards.append({"category": cat.title(), "unit": unit.lower(), "rows": rows})
    return boards


def build(home, reports, idx):
    links = re.findall(r'href="(?:https?://dev\.compuboxdata\.com)?/reports/(\d+)"[^>]*>(.*?)</a>', home, re.S)
    out_reports = []
    for rid, label in links:
        title = text(label)
        asof = re.search(r"as of ([\d-]+)", title)
        fighters = parse_report(reports.get(rid, ""), idx)
        out_reports.append({"id": int(rid), "title": re.sub(r"\s*\(as of [^)]*\)", "", title).title(),
                            "asOf": asof.group(1) if asof else None, "url": f"{BASE}/reports/{rid}", "fighters": fighters})
    leaders = parse_leaders(home, idx)
    by = {}
    for r in out_reports:
        for f in r["fighters"]:
            if f["matched"]:
                by.setdefault(f["slug"], {"reports": [], "leaderRanks": []})["reports"].append(
                    {"report": r["id"], **{k: v for k, v in f.items() if k not in ("slug", "matched")}})
    for b in leaders:
        for row in b["rows"]:
            if row["matched"]:
                by.setdefault(row["slug"], {"reports": [], "leaderRanks": []})["leaderRanks"].append(
                    {"category": b["category"], "unit": b["unit"], "rank": row["rank"], "value": row["value"]})
    return {
        "schema": 1,
        "source": {"name": "CompuBox", "url": BASE + "/", "retrieved": datetime.date.today().isoformat(),
                   "permission": "Owner holds CompuBox's permission to use their data (stated 10 Dec 2026)."},
        "note": "Career per-round averages as CompuBox publishes them; the number after each name on CompuBox is "
                "kept as fightsCounted. Leaders are CompuBox's current top 10 per category.",
        "reports": out_reports, "leaders": leaders, "bySlug": dict(sorted(by.items())),
    }


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="src")
    a = ap.parse_args(argv)
    if a.src:
        d = pathlib.Path(a.src)
        home = (d / "home.html").read_text(encoding="utf-8", errors="replace")
        reports = {p.stem.split("-")[1]: p.read_text(encoding="utf-8", errors="replace") for p in d.glob("report-*.html")}
    else:
        home = get("/")
        reports = {}
        for rid in re.findall(r'href="(?:https?://dev\.compuboxdata\.com)?/reports/(\d+)"', home):
            time.sleep(2)
            reports[rid] = get(f"/reports/{rid}")
    data = build(home, reports, slug_index())
    n = sum(len(r["fighters"]) for r in data["reports"])
    if not n or not data["leaders"]:
        sys.exit("CompuBox dev pages did not parse (no report rows or leaders); nothing written")
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    um = sorted({f["name"] for r in data["reports"] for f in r["fighters"] if not f["matched"]})
    print(f"{len(data['reports'])} reports, {n} rows, {len(data['leaders'])} leader boards, "
          f"{len(data['bySlug'])} BEFN boxers matched; unmatched: {', '.join(um)}")


if __name__ == "__main__":
    main()
