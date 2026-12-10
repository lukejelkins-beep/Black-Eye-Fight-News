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
FINAL = re.compile(r"(\d{1,4})\s*\(\s*(\d{1,4})\s*\)\s*/\s*(\d{1,4})")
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
    return (cands[0] if cands else None), (html.unescape(title.group(1)).strip() if title else "")


def ocr_lines(img_bytes):
    with tempfile.TemporaryDirectory() as d:
        src = Path(d) / "in.img"; src.write_bytes(img_bytes)
        big = Path(d) / "big.png"
        subprocess.run(["convert", str(src), "-colorspace", "Gray", "-resize", "300%", "-sharpen", "0x1", str(big)], check=True)
        tsv = subprocess.run(["tesseract", str(big), "-", "--psm", "6", "tsv"], capture_output=True, text=True, check=True).stdout
    lines = {}
    for row in tsv.splitlines()[1:]:
        f = row.split("\t")
        if len(f) < 12 or not f[11].strip(): continue
        key = (int(f[2]), int(f[3]), int(f[4]))
        lines.setdefault(key, []).append((int(f[6]), f[11].strip()))
    return [[w for _, w in sorted(v)] for _, v in sorted(lines.items())]


def rebuild(lines):
    """OCR lines -> register text in the PDF layout, or raise ValueError."""
    text_lines = [" ".join(l) for l in lines]
    head = next((HEAD.search(t.upper()) for t in text_lines if HEAD.search(t.upper())), None)
    date = next((DATE.search(t) for t in text_lines if DATE.search(t)), None)
    if not head or not date: raise ValueError("no headline or date line in the image")
    frac_rows, finals = [], []
    for l in lines:
        fr = [w for w in l if FRAC.match(w)]
        label = " ".join(w for w in l if re.fullmatch(r"[A-Z][A-Z'\-.]+", w))
        if len(fr) >= 4: frac_rows.append((label, fr))
        f = FINAL.findall(" ".join(l))
        if len(f) == 3: finals.append((label, f))
    if len(frac_rows) != 6 or len(finals) != 2: raise ValueError(f"found {len(frac_rows)} round rows and {len(finals)} total rows")
    n = len(frac_rows[0][1])
    if any(len(r[1]) != n for r in frac_rows): raise ValueError("round rows differ in length")
    a = frac_rows[0][0] or finals[0][0]; b = frac_rows[1][0] or finals[1][0]
    if not a or not b: raise ValueError("corner names not read")
    parts = [f"{head.group(1).strip()} {head.group(2)} {head.group(3)} {head.group(4).strip()}",
             f"{date.group(1)}/{date.group(2)}/{date.group(3)} - {date.group(4).strip()}"]
    for k, title in enumerate(["Total Punches Landed / Thrown", "Jab Landed / Thrown", "Power Punches Landed / Thrown"]):
        parts += [title] + [str(i) for i in range(1, n + 1)]
        for who, row in ((a, frac_rows[2 * k][1]), (b, frac_rows[2 * k + 1][1])):
            parts += [who] + row + ["-"] * n
    parts += ["Final Punch Stat Report", "Total Punches (Body Landed)", "Total Jabs (Body Landed)", "Power Punches (Body Landed)"]
    for who, f in ((a, finals[0][1]), (b, finals[1][1])):
        parts += [who] + [f"{x} ({y})/{z}" for x, y, z in f] + ["-", "-", "-"]
    return "|".join(parts + ["Inside The Numbers"])


def read_report(slug, debug=False):
    img, title = report_image(slug)
    if not img: raise ValueError("no image in the article")
    lines = ocr_lines(get(img))
    if debug:
        (DIR / "debug").mkdir(parents=True, exist_ok=True)
        (DIR / "debug" / f"{slug}.txt").write_text(img + "\n" + "\n".join(" | ".join(l) for l in lines) + "\n", encoding="utf-8")
    text = rebuild(lines)
    cbx.parse("bs:" + slug, text)  # raises if any check fails
    return text


def append_manual(slug, reason):
    with MANUAL.open("a", encoding="utf-8") as fh: fh.write(f"{slug}\t{reason}\n")


def main(argv=None):
    ap = argparse.ArgumentParser(); sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("discover")
    o = sub.add_parser("ocr"); o.add_argument("--match", default="."); o.add_argument("--limit", type=int, default=50)
    r = sub.add_parser("recheck"); r.add_argument("slugs", nargs="+")
    a = ap.parse_args(argv)
    if a.cmd == "discover": return discover()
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
