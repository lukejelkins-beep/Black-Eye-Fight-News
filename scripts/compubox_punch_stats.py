#!/usr/bin/env python3
"""CompuBox round-by-round punch stats for BEFN boxing.

The owner holds CompuBox's permission to use this data (10 Dec 2026).

Register: data/boxing/compubox-reports.tsv, one line per CompuBox report:
`<report id>\t<the report PDF's text strings, in reading order, joined by |>`.
Ids starting "bs:" are BoxingScene article slugs whose CompuBox report image was
transcribed into the same layout (percentage cells as "-").
The PDFs are served at https://beta.compuboxdata.com/round-stats/<id>; the
public site lists only the 15 most recent reports, so the register is how
history builds up.

  --fetch   read CompuBox's home page, add any report ids not yet in the
            register (one request per new PDF), then rebuild.
  (default) rebuild data/boxing/punch-stats/<slug>.json from the register.

Every bout is checked before it is written and refused if it fails:
  * jabs + power = total in every round, for both boxers;
  * the round sums equal CompuBox's own Final Punch Stat Report totals;
  * where BEFN has the bout in data/results.json, the winner agrees.
"""
import datetime
import argparse, json, re, sys, unicodedata, urllib.request, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTER = ROOT / "data" / "boxing" / "compubox-reports.tsv"
OUT_DIR = ROOT / "data" / "boxing" / "punch-stats"
RESULTS = ROOT / "data" / "results.json"
HOME = "https://beta.compuboxdata.com/"
SOURCE_PAGE = "https://beta.compuboxdata.com/round-stats/{id}"
BS_ARTICLE = "https://www.boxingscene.com/articles/{slug}"
PERMISSION = "Owner holds CompuBox permission (10 Dec 2026)"
SECTIONS = {"Total Punches Landed / Thrown": "total", "Jab Landed / Thrown": "jabs",
            "Power Punches Landed / Thrown": "power"}
# BEFN display names for CompuBox spellings, used when the bout is not in BEFN results (profile slugs follow these).
NAME_ALIASES = {"Saul Alvarez": "Canelo Álvarez", "Canelo Alvarez": "Canelo Álvarez"}
METHODS = "KO|TKO|RTD|UD|MD|SD|D|MDRAW|SDRAW|DQ|NC|TD|PTS"


def norm(s):
    s = unicodedata.normalize("NFKD", s.translate(str.maketrans("łŁıđĐøØ", "lLidDoO")))
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


def nice_name(name):
    """CompuBox prints names in capitals: "AARON MCKENNA" -> "Aaron McKenna", "JOHN RYDER II" -> "John Ryder II"."""
    s = name.title()
    s = re.sub(r"\bMc([a-z])", lambda m: "Mc" + m.group(1).upper(), s)
    return re.sub(r"\b(Ii|Iii|Iv)\b", lambda m: m.group(1).upper(), s)


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", norm(name)).strip("-")


def _base(name):  # "JULIO CESAR CHAVEZ JR." -> "julio cesar chavez"
    return re.sub(r"\s+(jr|jnr|sr)\.?$", "", norm(name).strip())


def tokens(name):
    return [t for t in re.split(r"[^a-z0-9']+", norm(name)) if t and t not in ("jr", "jnr", "sr", "ii", "iii")]


# ---------- PDF text ----------
def pdf_strings(data: bytes):
    """Text strings of a TCPDF report, in drawing order (Flate streams, Tj/TJ)."""
    out = []
    for m in re.finditer(rb"/Length\s+(\d+).*?stream\r?\n", data, re.S):
        start = m.end(); raw = data[start:start + int(m.group(1))]
        try:
            text = zlib.decompressobj().decompress(raw).decode("latin1")
        except zlib.error:
            continue
        for t in re.finditer(r"\[\((.*?)\)\]\s*TJ|\((.*?)\)\s*Tj", text):
            s = (t.group(1) if t.group(1) is not None else t.group(2))
            s = re.sub(r"\\([()\\])", r"\1", s)
            if s.strip():
                out.append(s)
    return out


def register_text(strings):
    j = "|".join(strings)
    k = j.find("|Inside The Numbers")
    return j[:k + len("|Inside The Numbers")] if k >= 0 else j


# ---------- parsing ----------
def lt(cell):
    if cell == "-/-":
        return None
    m = re.fullmatch(r"(\d+)/(\d+)", cell)
    return (int(m.group(1)), int(m.group(2))) if m else "bad"


def parse(report_id, text):
    parts = text.split("|")
    head = re.fullmatch(rf"(.+?) ({METHODS}) (\d+) (.+)", parts[0])
    if not head:
        raise ValueError(f"{report_id}: cannot read headline {parts[0]!r}")
    date_m = re.match(r"(\d\d)/(\d\d)/(\d\d) - (.+)", parts[1])
    if not date_m:
        raise ValueError(f"{report_id}: cannot read date line {parts[1]!r}")
    yy = int(date_m.group(3))  # CompuBox prints two-digit years; look-backs reach the 1980s (Pryor-Arguello 11/12/82)
    century = "19" if yy > (datetime.date.today().year % 100) + 1 else "20"
    date = f"{century}{date_m.group(3)}-{date_m.group(1)}-{date_m.group(2)}"
    stats, corners, i = {}, [], 2
    while i < len(parts):
        key = SECTIONS.get(parts[i])
        if key:
            i += 1; n = 0
            while parts[i].isdigit():
                n += 1; i += 1
            for _ in range(2):
                who = parts[i]; cells = parts[i + 1:i + 1 + n]; i += 1 + 2 * n
                if who not in corners: corners.append(who)
                stats.setdefault(who, {})[key] = [lt(c) for c in cells]
        elif parts[i] == "Final Punch Stat Report":
            i += 4
            for _ in range(2):
                who = parts[i]
                while who not in corners and i + 1 < len(parts):  # e.g. "VALENZUELA|JR"
                    i += 1; who = f"{who} {parts[i]}"
                vals = parts[i + 1:i + 4]; i += 7
                fin = {}
                for k, v in zip(("total", "jabs", "power"), vals):
                    m = re.fullmatch(r"(\d+)(?: \((\d+)\))?/(\d+)", v)  # older reports print no body count
                    if not m: raise ValueError(f"{report_id}: cannot read final {v!r}")
                    fin[k] = {"landed": int(m.group(1)), "bodyLanded": int(m.group(2)) if m.group(2) else None, "thrown": int(m.group(3))}
                stats[who]["final"] = fin
            break
        else:
            i += 1
    if len(corners) != 2 or any("final" not in stats[c] for c in corners):
        raise ValueError(f"{report_id}: report incomplete")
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
    full = {}
    for c, nm in zip(("A", "B"), (head.group(1), head.group(4))):
        lab = [x for x in corners if _base(nm).endswith(_base(x))]
        if len(lab) != 1: raise ValueError(f"{report_id}: cannot tie {nm!r} to {corners}")
        full[lab[0]] = NAME_ALIASES.get(nice_name(nm), nice_name(nm))
    winner = None if head.group(2) in ("D", "MDRAW", "SDRAW", "NC") else [x for x in corners if _base(head.group(1)).endswith(_base(x))][0]
    return {"id": report_id, "winner": winner,
            "method": head.group(2), "rounds": rounds_fought, "date": date, "location": date_m.group(4),
            "corners": corners, "fullNames": full, "stats": stats}


# ---------- BEFN match ----------
def befn_match(bout, results):
    """Return (result row, {corner: BEFN name}) or (None, None)."""
    for r in results:
        if r.get("sport") != "Boxing" or r.get("date") != bout["date"]:
            continue
        names = [f["name"] for f in r["fighters"]]
        hits = {}
        for c in bout["corners"]:
            ct = tokens(c)
            for n in names:
                if ct and ct[-1] in tokens(n): hits[c] = n
        if len(hits) == 2 and len(set(hits.values())) == 2:
            return r, hits
        if len(hits) == 1:  # one surname differs (e.g. Aloys Junior = Aloys Youmbi): take the other corner
            c, n = next(iter(hits.items()))
            other_c = [x for x in bout["corners"] if x != c][0]
            other_n = [x for x in names if x != n][0]
            ft = tokens(bout["fullNames"][other_c])
            if ft and set(ft) & set(tokens(other_n)):
                return r, {c: n, other_c: other_n}
    return None, None


def boxer_entry(bout, me, opp, names, result):
    def side(who):
        s = bout["stats"][who]
        return {"rounds": [{"round": r + 1, **{k: {"landed": s[k][r][0], "thrown": s[k][r][1]} for k in ("total", "jabs", "power")}}
                           for r in range(bout["rounds"])],
                "fight": s["final"]}
    return {"date": bout["date"], "opponent": names[opp], "befnResultId": result["id"] if result else None,
            "compubox": {"method": bout["method"], "roundsFought": bout["rounds"], "location": bout["location"],
                         "winner": names[bout["winner"]] if bout["winner"] else None},
            "boxer": side(me), "opponentStats": side(opp),
            "source": source_for(bout["id"])}


def source_for(rid):
    if rid.startswith("bs:"):  # CompuBox report published as an image in a BoxingScene "CompuBox stats" article
        return {"name": "CompuBox via BoxingScene", "url": BS_ARTICLE.format(slug=rid[3:]), "reportId": rid,
                "transcribed": "from the report image; every round passed the sum checks",
                "permission": PERMISSION + "; owner holds BoxingScene permission (10 Dec 2026)"}
    return {"name": "CompuBox", "url": SOURCE_PAGE.format(id=rid), "reportId": rid, "permission": PERMISSION}


def read_register(path):
    rows = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                rid, text = line.split("\t", 1); rows[rid] = text
    return rows


def build(register, out_dir, results):
    files, display, refused, unmatched = {}, {}, [], []
    for rid, text in sorted(register.items(), key=lambda kv: (kv[0].startswith("bs:"), kv[0])):
        try:
            bout = parse(rid, text)
        except ValueError as e:
            refused.append(str(e)); continue
        result, names = befn_match(bout, results)
        if result is None:
            names = bout["fullNames"]; unmatched.append(rid)
        elif isinstance(result.get("winner"), int) and bout["winner"] and result["fighters"][result["winner"]]["name"] != names[bout["winner"]]:
            refused.append(f"{rid}: winner differs from BEFN result {result['id']}"); continue
        for me in bout["corners"]:
            opp = [c for c in bout["corners"] if c != me][0]
            key = slugify(names[me])  # "Canelo Alvarez" and "Canelo Álvarez" share one file
            shown = display.get(key)
            if shown is None or (shown.isascii() and not names[me].isascii()): display[key] = names[me]
            files.setdefault(key, []).append(boxer_entry(bout, me, opp, names, result))
    out_dir.mkdir(parents=True, exist_ok=True)
    for key, bouts in sorted(files.items()):
        doc = {"boxer": display[key], "source": "CompuBox", "bouts": sorted(bouts, key=lambda b: b["date"], reverse=True)}
        (out_dir / f"{key}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return files, refused, unmatched


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "BEFN punch-stats (personal fan site)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read(), r.headers.get_content_type()


def fetch_new(register):
    home, _ = get(HOME)
    ids = sorted(set(re.findall(rb"/round-stats/(\d+)", home)), key=int)
    added = []
    for b in ids:
        rid = b.decode()
        if rid in register: continue
        data, ctype = get(SOURCE_PAGE.format(id=rid))
        if ctype != "application/pdf": continue
        register[rid] = register_text(pdf_strings(data)); added.append(rid)
    return added


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--register", default=str(REGISTER)); ap.add_argument("--out", default=str(OUT_DIR))
    ap.add_argument("--fetch", action="store_true")
    ap.add_argument("--verify", metavar="ID", help="re-read one saved report from CompuBox and compare")
    a = ap.parse_args(argv)
    reg_path = Path(a.register); register = read_register(reg_path)
    if a.verify:
        data, ctype = get(SOURCE_PAGE.format(id=a.verify))
        live = register_text(pdf_strings(data)) if ctype == "application/pdf" else None
        ok = live == register.get(a.verify)
        print(f"verify {a.verify}: {'matches the register' if ok else 'DIFFERS or no longer listed (' + str(ctype) + ')'}")
        return 0 if ok else 1
    if a.fetch:
        added = fetch_new(register)
        reg_path.write_text("".join(f"{k}\t{v}\n" for k, v in sorted(register.items())), encoding="utf-8")
        print(f"added {len(added)} report(s): {' '.join(added)}")
    results = json.loads(RESULTS.read_text(encoding="utf-8"))["results"]
    files, refused, unmatched = build(register, Path(a.out), results)
    print(f"{len(register)} reports, {len(files)} boxers; not on BEFN results: {' '.join(unmatched) or 'none'}")
    for r in refused: print("REFUSED", r)
    return 1 if refused else 0


if __name__ == "__main__":
    sys.exit(main())
