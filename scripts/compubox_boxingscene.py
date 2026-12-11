#!/usr/bin/env python3
"""Read CompuBox round-by-round reports from BoxingScene's "CompuBox stats" articles.

The owner holds CompuBox's and BoxingScene's permission (10 Dec 2026). Polite pace: one request at a
time, PAUSE seconds apart. Runs on GitHub Actions (needs network and tesseract).

  discover            read BoxingScene's article sitemaps once; write research/compubox-archive/articles.tsv
  ocr --match RE --limit N
                      for post-fight articles whose slug matches RE and that are not yet done, fetch the
                      article's report image, OCR it, rebuild the report text and keep it ONLY if it passes
                      scripts/compubox_punch_stats.py parse() (jabs+power=total, round sums = CompuBox totals).
                      Passes go into data/boxing/compubox-reports.tsv as "bs:<slug>"; anything else goes to
                      research/compubox-archive/needs-manual.tsv with the reason, for a person or Claude to read.
  recheck SLUG...     OCR already-saved reports and compare with the register (accuracy check).
"""
import argparse, html, importlib.util, json, re, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cbx", ROOT / "scripts" / "compubox_punch_stats.py")
cbx = importlib.util.module_from_spec(spec); spec.loader.exec_module(cbx)
DIR = ROOT / "research" / "compubox-archive"
ARTICLES = DIR / "articles.tsv"
MANUAL = DIR / "needs-manual.tsv"
SITEMAP = "https://www.boxingscene.com/sitemap_index.xml"
ARTICLE = "https://www.boxingscene.com/articles/{slug}"
PAUSE = 2.0
UA = "BEFN punch-stats (personal fan site; permission held)"
SLUG_RE = re.compile(r"compubox|-(ud|md|sd|ko|tko|rtd|td|dq)\d{1,2}-")
PREVIEW_RE = re.compile(r"historical|review|comparison|preview|by-numbers|plus-?minus|leaders|ratings|compares")
FRAC = re.compile(r"^(\d{1,3}/\d{1,3}|-/-)$")
FINAL = re.compile(r"(\d{1,4})(?:\s*\(\s*(\d{1,4})\s*\)?)?\s*/\s*(\d{1,4})")
HEAD = re.compile(rf"\b([A-Z][A-Z .'\-]+?) ({cbx.METHODS}) (\d{{1,2}}) ([A-Z][A-Z .'\-]+)$")
DATE = re.compile(r"(\d\d)/(\d\d)/(\d\d)\s*-\s*(.+)")


def get(url):
    time.sleep(PAUSE)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read()


def discover():
    idx = get(SITEMAP).decode("utf-8", "replace")
    maps = [m for m in re.findall(r"<loc>(.*?)</loc>", idx) if "/articles/" in m]
    rows = {}
    for m in maps:
        xml = get(m).decode("utf-8", "replace")
        for loc, lastmod in re.findall(r"<loc>(.*?)</loc>\s*(?:<lastmod>(.*?)</lastmod>)?", xml):
            slug = loc.rstrip("/").split("/")[-1]
            if SLUG_RE.search(slug):
                rows[slug] = (lastmod or "", "preview" if PREVIEW_RE.search(slug) else "report")
    DIR.mkdir(parents=True, exist_ok=True)
    ARTICLES.write_text("".join(f"{s}\t{c}\t{d}\n" for s, (d, c) in sorted(rows.items())), encoding="utf-8")
    print(f"{len(rows)} CompuBox articles ({sum(1 for v in rows.values() if v[1]=='report')} report candidates)")


def report_image(slug):
    page = get(ARTICLE.format(slug=slug)).decode("utf-8", "replace")
    og = re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', page)
    cands = re.findall(r'https://photo2?\.boxingscene\.com/uploads/[^"&?\s)]+', html.unescape(page))
    if og:
        u = html.unescape(og.group(1)); m = re.search(r"src=([^&]+)", u)
        cands.insert(0, urllib.request.unquote(m.group(1)) if m else u)
    title = re.search(r"<title>(.*?)</title>", page, re.S)
    when = re.search(r'"datePublished"\s*:\s*"(\d{4}-\d\d-\d\d)', page) or re.search(r'<time[^>]+datetime="(\d{4}-\d\d-\d\d)', page)
    return (cands[0] if cands else None), (html.unescape(title.group(1)).strip() if title else ""), (when.group(1) if when else None)


def _tess(img, psm=7, chars=None):
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "c.png"; img.save(f)
        cmd = ["tesseract", str(f), "-", "--psm", str(psm)]
        if chars: cmd += ["-c", f"tessedit_char_whitelist={chars}"]
        return subprocess.run(cmd, capture_output=True, text=True).stdout.strip()


def _runs(mask):
    """[(start, end)] of consecutive True values."""
    out, start = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and start is None: start = i
        if not v and start is not None: out.append((start, i)); start = None
    return out


NUMS = "0123456789/-().%"


def ocr_lines(img_bytes, mode="union"):
    """Read the report table cell by cell: text rows from dark-pixel bands, cells from the white grid lines."""
    from PIL import Image, ImageOps
    import numpy as np
    im = Image.open(__import__("io").BytesIO(img_bytes)).convert("L")
    g = np.asarray(im).astype(int)
    h, w = g.shape
    dark = g < 110
    bands = [(y0, y1) for y0, y1 in _runs(dark.sum(axis=1) > 2) if y1 - y0 >= 5]

    def pad(y0, y1): return max(0, y0 - 3), min(h, y1 + 3)

    def seps_of(rows_pixels):
        return _runs(rows_pixels.mean(axis=0) >= 246)  # grid lines are white; cell backgrounds are light grey

    def cells_between(seps):
        return [(a[1], b[0]) for a, b in zip(seps, seps[1:]) if b[0] - a[1] > 6]

    def cells_from(rows_pixels):
        return cells_between(seps_of(rows_pixels))

    per_band = [cells_from(g[slice(*pad(y0, y1))]) for y0, y1 in bands]
    table = [i for i, c in enumerate(per_band) if len(c) >= 2]
    if not table: return _full_text_lines(img_bytes)
    rounds_end = max([i for i in table if len(per_band[i]) >= 6], default=-1)
    parts = [[i for i in table if i <= rounds_end], [i for i in table if i > rounds_end]]
    grid = {}
    for part in parts:  # one grid per table part, pooled over all its rows (robust to a faint line in one row)
        if not part: continue
        if mode == "pooled":
            cells = cells_from(np.vstack([g[slice(*pad(*bands[i]))] for i in part]))
        elif mode == "union":  # a grid line seen in any row of this table splits every row
            mask = np.zeros(w, bool)
            for i in part:
                for a0, a1 in seps_of(g[slice(*pad(*bands[i]))]): mask[a0:a1] = True
            cells = cells_between(_runs(mask))
        for i in part: grid[i] = per_band[i] if mode == "row" else cells
    lines = []
    for i in table:
        y0, y1 = bands[i]; y0p, y1p = pad(y0, y1)
        cells = [(x0, x1) for x0, x1 in grid[i] if dark[y0:y1, x0:x1].any()]
        words = []
        for k, (x0, x1) in enumerate(cells):
            crop = im.crop((x0, y0p, x1, y1p)); crop = crop.resize((crop.width * 4, crop.height * 4))
            crop = crop.point(lambda v: 0 if v < 150 else 255)
            crop = ImageOps.expand(crop, border=20, fill=255)
            t = _tess(crop, 7, NUMS).replace(" ", "")
            if k == 0 and not re.search(r"[/%]", t):  # the corner-name column
                alpha = _tess(crop, 7, "ABCDEFGHIJKLMNOPQRSTUVWXYZ'-. ").strip()
                if len(re.sub(r"[^A-Z]", "", alpha)) >= 3: t = alpha
            words.append(t)
        lines.append([x for x in words if x])
    return _full_text_lines(img_bytes) + lines


def _full_text_lines(img_bytes):
    """Whole-image pass (reads the headline and date line reliably)."""
    with tempfile.TemporaryDirectory() as d:
        src = Path(d) / "in.img"; src.write_bytes(img_bytes)
        big = Path(d) / "big.png"
        subprocess.run(["convert", str(src), "-colorspace", "Gray", "-resize", "300%", "-sharpen", "0x1", str(big)], check=True)
        txt = subprocess.run(["tesseract", str(big), "-", "--psm", "6"], capture_output=True, text=True).stdout
    return [l.split() for l in txt.splitlines() if HEAD.search(l.upper()) or DATE.search(l)]


CAREERS = ROOT / "data" / "boxing" / "careers"


def career_headline(a, b, rounds, published):
    """For report images cropped above the table: take result, date and place from BEFN's boxer career files
    (Wikipedia-sourced, data/boxing/careers). Needs one bout that fits both corner names, the rounds in the table,
    and a date 0-4 days before the article. Returns (headline, date line) or None."""
    import datetime as dt
    out = []
    for f in CAREERS.glob("*.json"):
        if f.name in ("index.json", "official-results.json"): continue
        c = json.loads(f.read_text(encoding="utf-8"))
        me = cbx.tokens(c["name"])
        for mine, theirs in ((a, b), (b, a)):
            if not me or cbx.tokens(mine)[-1:] != me[-1:]: continue
            for bt in c["bouts"]:
                if cbx.tokens(theirs)[-1:] and cbx.tokens(theirs)[-1] in cbx.tokens(bt["opponent"]) and bt.get("round") == rounds:
                    if published:
                        gap = (dt.date.fromisoformat(published) - dt.date.fromisoformat(bt["date"])).days
                        if not 0 <= gap <= 4: continue
                    out.append((c["name"], mine, theirs, bt))
    if len(out) != 1: return None
    name, mine, theirs, bt = out[0]
    meth = {"W": None, "L": None, "D": "D"}.get(bt["result"], "X")
    if meth == "X": return None
    method = re.sub(r"[^A-Z]", "", bt["method"].upper())[:4]
    if meth: method = {"SD": "SDRAW", "MD": "MDRAW"}.get(method, "D")
    if method not in cbx.METHODS.split("|"): return None
    first, second = (name, bt["opponent"]) if bt["result"] in ("W", "D") else (bt["opponent"], name)
    y, m, d = bt["date"].split("-")
    return f"{cbx.norm(first).upper()} {method} {rounds} {cbx.norm(second).upper()}", f"{m}/{d}/{y[2:]} - {bt.get('venue', '').upper()}"


def rebuild(lines, fallback=None):
    """OCR lines -> register text in the PDF layout, or raise ValueError."""
    text_lines = [" ".join(l) for l in lines]
    head = next((HEAD.search(t.upper()) for t in text_lines if HEAD.search(t.upper())), None)
    date = next((DATE.search(t) for t in text_lines if DATE.search(t)), None)
    need_fallback = not head or not date
    frac_rows, finals = [], []
    for idx, l in enumerate(lines):
        if not l: continue
        lab = l[0] if re.fullmatch(r"[A-Z][A-Z'\-. ]+", l[0]) else ""
        cells = l[1:] if lab else l
        f = FINAL.findall(" ".join(cells))
        if len(f) == 3 and len(cells) <= 4: finals.append((lab, f)); continue
        if len(cells) >= 4 and sum(bool(FRAC.match(c)) for c in cells) * 2 >= len(cells):
            nxt = lines[idx + 1] if idx + 1 < len(lines) else []
            pct = [float(x[:-1]) if re.fullmatch(r"\d{1,3}(\.\d)?%", x) else None for x in nxt] if len(nxt) == len(cells) else [None] * len(cells)
            frac_rows.append((lab, [c if FRAC.match(c) else None for c in cells], pct))
    if len(frac_rows) != 6 or len(finals) != 2: raise ValueError(f"found {len(frac_rows)} round rows and {len(finals)} total rows")
    n = len(frac_rows[0][1])
    if any(len(r[1]) != n for r in frac_rows): raise ValueError("round rows differ in length")
    _repair(frac_rows, n)
    frac_rows = [(lab, cells) for lab, cells, _ in frac_rows]
    a = frac_rows[0][0] or finals[0][0]; b = frac_rows[1][0] or finals[1][0]
    if not a or not b: raise ValueError("corner names not read")
    if need_fallback:
        rounds = sum(1 for c in frac_rows[0][1] if c and c != "-/-")
        hd = fallback(a, b, rounds) if fallback else None
        if not hd: raise ValueError("no headline in the image and no single matching bout in the career files")
        head = HEAD.search(hd[0]); date = DATE.search(hd[1])
        if not head or not date: raise ValueError(f"career headline unreadable: {hd}")
    parts = [f"{head.group(1).strip()} {head.group(2)} {head.group(3)} {head.group(4).strip()}",
             f"{date.group(1)}/{date.group(2)}/{date.group(3)} - {date.group(4).strip()}"]
    for k, title in enumerate(["Total Punches Landed / Thrown", "Jab Landed / Thrown", "Power Punches Landed / Thrown"]):
        parts += [title] + [str(i) for i in range(1, n + 1)]
        for who, row in ((a, frac_rows[2 * k][1]), (b, frac_rows[2 * k + 1][1])):
            parts += [who] + row + ["-"] * n
    parts += ["Final Punch Stat Report", "Total Punches (Body Landed)", "Total Jabs (Body Landed)", "Power Punches (Body Landed)"]
    for who, f in ((a, finals[0][1]), (b, finals[1][1])):
        parts += [who] + [f"{x} ({y})/{z}" if y else f"{x}/{z}" for x, y, z in f] + ["-", "-", "-"]
    return "|".join(parts + ["Inside The Numbers"])


def _pct_ok(l, t, pct):
    return pct is None or (t > 0 and abs(round(l / t * 100, 1) - pct) < 0.06) or (t == 0 and pct == 0)


def _repair(frac_rows, n):
    """Fill unreadable round cells. One per round and boxer: total = jabs + power (the row sums still check it).
    Two (jabs and power): the one pair that fits the total AND both printed percentages, else give up."""
    for side in (0, 1):
        rows = [frac_rows[2 * k + side] for k in range(3)]
        T, J, P = (r[1] for r in rows)
        pj, pp = rows[1][2], rows[2][2]
        for i in range(n):
            vals = [T[i], J[i], P[i]]
            miss = [k for k, v in enumerate(vals) if v is None]
            if not miss: continue
            if any(v == "-/-" for v in vals if v is not None): raise ValueError(f"round {i+1}: unreadable cell next to an empty one")
            num = [tuple(map(int, v.split("/"))) if v else None for v in vals]
            if len(miss) == 1:
                k = miss[0]
                if k == 0: T[i] = f"{num[1][0]+num[2][0]}/{num[1][1]+num[2][1]}"
                elif k == 1: J[i] = f"{num[0][0]-num[2][0]}/{num[0][1]-num[2][1]}"
                else: P[i] = f"{num[0][0]-num[1][0]}/{num[0][1]-num[1][1]}"
                if any(int(x) < 0 for x in (T[i] + "/" + J[i] + "/" + P[i]).split("/")): raise ValueError(f"round {i+1}: rebuilt cell is negative")
            elif miss == [1, 2] and pj[i] is not None and pp[i] is not None:
                tl, tt = num[0]
                fits = [(jl, jt) for jt in range(tt + 1) for jl in range(min(jt, tl) + 1)
                        if tl - jl <= tt - jt and _pct_ok(jl, jt, pj[i]) and _pct_ok(tl - jl, tt - jt, pp[i])]
                if len(fits) != 1: raise ValueError(f"round {i+1}: jabs and power both unreadable")
                jl, jt = fits[0]; J[i] = f"{jl}/{jt}"; P[i] = f"{tl-jl}/{tt-jt}"
            else:
                raise ValueError(f"round {i+1}: too many unreadable cells")


def read_report(slug, debug=False):
    """Try each reader in turn; keep the first result that passes every check (never a guess)."""
    img, title, published = report_image(slug)
    if not img: raise ValueError("no image in the article")
    data = get(img)
    errors, dump = [], [img]
    for name, reader in (("cells/union grid", lambda: ocr_lines(data, "union")),
                         ("cells/row grid", lambda: ocr_lines(data, "row")),
                         ("cells/table grid", lambda: ocr_lines(data, "pooled"))):
        lines = reader()
        dump += [f"== {name}"] + [" | ".join(l) for l in lines]
        try:
            text = rebuild(lines, lambda a, b, n: career_headline(a, b, n, published))
            cbx.parse("bs:" + slug, text)
            if debug: _dump(slug, dump)
            return text
        except ValueError as e:
            errors.append(f"{name}: {e}")
    if debug: _dump(slug, dump)
    raise ValueError("; ".join(errors))


def _dump(slug, rows):
    (DIR / "debug").mkdir(parents=True, exist_ok=True)
    (DIR / "debug" / f"{slug}.txt").write_text("\n".join(rows) + "\n", encoding="utf-8")


def append_manual(slug, reason):
    with MANUAL.open("a", encoding="utf-8") as fh: fh.write(f"{slug}\t{reason}\n")


IMAGES = DIR / "images"


def save_images(match=None, limit=0):
    """Download report images for a hand read (working copies; never merged).
    Without --limit: every needs-manual article. With it: the newest report articles matching --match that are
    neither in the register nor on the manual list."""
    IMAGES.mkdir(exist_ok=True)
    index = IMAGES / "index.tsv"
    have = {l.split("\t")[0] for l in index.read_text(encoding="utf-8").splitlines()} if index.exists() else set()
    if limit:
        done = {k[3:] for k in cbx.read_register(cbx.REGISTER) if k.startswith("bs:")}
        if MANUAL.exists(): done |= {l.split("\t")[0] for l in MANUAL.read_text(encoding="utf-8").splitlines()}
        rows = [l.split("\t") for l in ARTICLES.read_text(encoding="utf-8").splitlines()]
        rows = [r for r in rows if r[1] == "report" and r[0] not in done and r[0] not in have and re.search(match or ".", r[0])]
        slugs = [r[0] for r in sorted(rows, key=lambda r: r[2], reverse=True)][:limit]
    else:
        slugs = [l.split("\t")[0] for l in MANUAL.read_text(encoding="utf-8").splitlines() if l.strip()]
    for slug in slugs:
        if slug in have: continue
        try:
            url, title, published = report_image(slug)
            data = get(url)
            ext = ".png" if data[:4] == b"\x89PNG" else ".webp" if data[8:12] == b"WEBP" else ".jpg"
            (IMAGES / (slug + ext)).write_bytes(data)
            with index.open("a", encoding="utf-8") as fh: fh.write(f"{slug}\t{slug + ext}\t{published or ''}\t{title}\t{url}\n")
            print("IMAGE", slug)
        except Exception as e:
            print("NO IMAGE", slug, e)


def main(argv=None):
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("discover")
    o = sub.add_parser("ocr"); o.add_argument("--match", default="."); o.add_argument("--limit", type=int, default=50)
    r = sub.add_parser("recheck"); r.add_argument("slugs", nargs="+")
    im = sub.add_parser("images"); im.add_argument("--match", default="."); im.add_argument("--limit", type=int, default=0)
    a = ap.parse_args(argv)
    if a.cmd == "discover": return discover()
    if a.cmd == "images": return save_images(a.match, a.limit)
    register = cbx.read_register(cbx.REGISTER)
    if a.cmd == "recheck":
        bad = 0
        for s in a.slugs:
            try:
                same = read_report(s, debug=True) == register.get("bs:" + s)
            except ValueError as e:
                same = False; print(f"{s}: {e}")
            print(f"{s}: {'matches the hand transcription' if same else 'DIFFERS'}"); bad += not same
        return 1 if bad else 0
    done = {k[3:] for k in register if k.startswith("bs:")}
    if MANUAL.exists(): done |= {l.split("\t")[0] for l in MANUAL.read_text(encoding="utf-8").splitlines()}
    todo = [l.split("\t")[0] for l in ARTICLES.read_text(encoding="utf-8").splitlines()
            if l.split("\t")[1] == "report" and re.search(a.match, l.split("\t")[0])]
    todo = [s for s in todo if s not in done][: a.limit]
    ok = 0
    for s in todo:
        try:
            register["bs:" + s] = read_report(s); ok += 1; print("OK", s)
        except Exception as e:  # network, OCR or check failure: never guess, hand it to a person
            append_manual(s, str(e)[:200]); print("MANUAL", s, e)
    cbx.REGISTER.write_text("".join(f"{k}\t{v}\n" for k, v in sorted(register.items())), encoding="utf-8")
    print(f"{ok} saved, {len(todo) - ok} need a manual read, {len(todo)} tried")


if __name__ == "__main__":
    sys.exit(main())
