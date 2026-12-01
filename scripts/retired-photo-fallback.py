#!/usr/bin/env python3
"""Fallback photos for the retired UFC fighters the ESPN pass could not cover.

    python3 scripts/retired-photo-fallback.py [--limit N] [--names "A,B"] [--retry-missing] [--wikimedia-only]

Reads photo-download-misses.csv (priority, name, file_name, reason) and works through it in priority
order (lowest number first). For each fighter it tries, in order:

  1. UFC.com: the fighter's own official headshot from their athlete page (the corner that is theirs in
     a fight-history card), or failing that the full-body profile image, cropped to head and shoulders.
     Pages are fetched no faster than the 15 s crawl-delay in ufc.com/robots.txt; image files come from
     UFC's CDN. The owner stated on 2026-11-25 that BEFN has permission to collect from ufc.com.
  2. Wikimedia Commons, under the rules in docs/design/IMAGE-GUIDE.md ("Wikimedia Commons as the second
     source"): the lead image of the fighter's English Wikipedia article, only when the file is hosted on
     Commons under CC BY, CC BY-SA, CC0 or public domain, the article calls the subject a mixed martial
     artist, the file is at least 400 px wide and no agency is credited.
  3. Otherwise the fighter is logged as still missing, with the reason.

Every photo is saved as assets/fighter-portraits/retired-fighter-photos/<file_name>, beside the ESPN set: a 600x436 RGB JPEG on white, the same
treatment as the ESPN set. An existing file is never overwritten. Progress goes to photo-fallback-log.csv
after every fighter, so a stopped run resumes where it left off; photographer and licence for Commons
files go to photo-fallback-sources.json. Crops and WebP cut-outs are a separate step.
"""
from __future__ import annotations

import argparse
import csv
import html
import io
import json
import re
import subprocess
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MISSES = ROOT / "qa/photo-fallback/photo-download-misses.csv"
LOG = ROOT / "qa/photo-fallback/photo-fallback-log.csv"
SOURCES = ROOT / "qa/photo-fallback/photo-fallback-sources.json"
OUT = ROOT / "assets/fighter-portraits/retired-fighter-photos"
LOG_FIELDS = ["priority", "name", "file_name", "source", "source_url", "status"]
W, H = 600, 436
UA_BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Safari/605.1.15"
UA_WIKI = "BEFN-photo-fallback/1.0 (fighter portrait lookup; python-urllib)"
UFC_DELAY = 15.0  # ufc.com robots.txt crawl-delay
UFC_CDN = "https://dmxg5wxfqgb4u.cloudfront.net/"
FREE_LICENCE = re.compile(r"^(cc[ -]by(-sa)?[ -]?\d|cc0|public domain|pd\b|pd-)", re.I)
AGENCIES = re.compile(r"getty|associated press|\bap photo|reuters|afp|\bpa images|shutterstock|alamy|imago|zuffa", re.I)
MMA_WORDS = re.compile(r"mixed martial art|\bmma\b|ultimate fighting championship|\bufc\b", re.I)
TRANSLIT = str.maketrans({"ł": "l", "Ł": "L", "ø": "o", "Ø": "O", "đ": "d", "Đ": "D", "ß": "ss", "æ": "ae", "Æ": "Ae"})

_last_ufc = 0.0


def norm(name):
    s = unicodedata.normalize("NFD", str(name or "").translate(TRANSLIT)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s.lower().replace("’", "'").replace("'", "")).strip()


def fold(name):
    return norm(name).replace(" ", "")


def get(url, ua=UA_BROWSER, tries=3):
    """curl is used because urllib through the local proxy truncates some ufc.com pages."""
    last = None
    for attempt in range(tries):
        p = subprocess.run(["curl", "-sS", "-L", "--compressed", "--max-time", "60", "-A", ua,
                            "-w", "\n%{http_code}", url], capture_output=True)
        if p.returncode == 0:
            body, _, code = p.stdout.rpartition(b"\n")
            code = int(code or 0)
            if code == 200:
                return code, url, body
            if code in (404, 410):
                return code, url, b""
            last = f"HTTP {code}"
            if code == 429:
                time.sleep(60)
        else:
            last = p.stderr.decode(errors="replace").strip()
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"{url}: {last}")


def ufc_page(url):
    global _last_ufc
    wait = UFC_DELAY - (time.time() - _last_ufc)
    if wait > 0:
        time.sleep(wait)
    try:
        return get(url)
    finally:
        _last_ufc = time.time()


# --- image treatment --------------------------------------------------------------------------------

def on_white(im):
    im = im.convert("RGBA")
    bg = Image.new("RGB", im.size, "white")
    bg.paste(im, mask=im.split()[3])
    return bg


def headshot_600(im):
    """UFC headshot (transparent, ~500x325): width-fit on white, bottom-anchored like ESPN's."""
    rgb = on_white(im)
    s = W / rgb.width
    rgb = rgb.resize((W, max(1, round(rgb.height * s))), Image.LANCZOS)
    canvas = Image.new("RGB", (W, H), "white")
    if rgb.height >= H:
        rgb = rgb.crop((0, rgb.height - H, W, rgb.height))
    canvas.paste(rgb, (0, H - rgb.height))
    return canvas


def fullbody_600(im):
    """UFC full-body cut-out: crop head and shoulders from the top of the figure, then as a headshot."""
    im = im.convert("RGBA")
    box = im.split()[3].point(lambda a: 255 if a > 20 else 0).getbbox()
    if not box:
        return None
    l, t, r, b = box
    cw = r - l
    # shoulders are roughly 60% of the figure's widest span for a standing pose; keep a little margin
    cw = int(cw * 0.75)
    cx = (l + r) // 2
    ch = int(cw * H / W)
    crop = im.crop((cx - cw // 2, max(0, t - int(ch * 0.08)), cx + cw // 2, max(0, t - int(ch * 0.08)) + ch))
    return headshot_600(crop)


def photo_600(im):
    """Commons photograph: cover-crop to 600x436, centred across, biased to the top (no face detection)."""
    rgb = on_white(im) if im.mode in ("RGBA", "LA", "P") else im.convert("RGB")
    s = max(W / rgb.width, H / rgb.height)
    rgb = rgb.resize((max(W, round(rgb.width * s)), max(H, round(rgb.height * s))), Image.LANCZOS)
    x = (rgb.width - W) // 2
    y = int((rgb.height - H) * 0.2)
    return rgb.crop((x, y, x + W, y + H))


def save(img, path):
    if path.exists():
        raise FileExistsError(path)
    img.save(path, "JPEG", quality=90, optimize=True)


# --- UFC.com ----------------------------------------------------------------------------------------

def slugs(names):
    out = []
    for n in names:
        base = norm(re.sub(r"\b(jr|sr|ii|iii)\.?$", "", n, flags=re.I))
        for s in (norm(n).replace(" ", "-"), base.replace(" ", "-")):
            if s and s not in out:
                out.append(s)
    return out


CARD = re.compile(r'c-card-event--athlete-fight__red-image">(.*?)c-card-event--athlete-fight__blue-image">(.*?)'
                  r'c-card-event--athlete-fight__headline">(.*?)</h3>', re.S)
IMG = re.compile(r'<img[^>]+src="([^"]+)"')


def real_image(src):
    s = html.unescape(src or "")
    low = s.lower()
    if not s or any(k in low for k in ("no-profile-image", "silhouette", "comingsoon", "coming-soon", "coming_soon",
                                       "placeholder", "shadow", "default", "/themes/")):
        return None
    m = re.search(r"/s3/(.+?)(\?|$)", s)
    if not m:
        return None
    return UFC_CDN + m.group(1)


def ufc_lookup(names):
    """-> (image_url, page_url, kind) or (None, page_url_or_None, reason)."""
    keys = {fold(n) for n in names}
    surnames = {norm(n).split()[-1] for n in names if norm(n)}
    reason = "no UFC.com athlete page"
    for slug in slugs(names):
        page = f"https://www.ufc.com/athlete/{slug}"
        code, final, body = ufc_page(page)
        if code != 200 or not body:
            continue
        h = body.decode("utf-8", "replace")
        m = re.search(r'class="hero-profile__name">([^<]+)<', h)
        if not m or fold(html.unescape(m.group(1))) not in keys:
            reason = f"UFC.com page name differs ({html.unescape(m.group(1)).strip() if m else 'none'})"
            continue
        for red, blue, head in CARD.findall(h):
            sides = [norm(x) for x in re.split(r"<span>\s*vs\s*</span>", re.sub(r"\s+", " ", head))]
            if len(sides) != 2:
                continue
            hits = [i for i, side in enumerate(sides) if any(sn and sn in side.split() for sn in surnames)]
            if len(hits) != 1:
                continue
            seg = (red, blue)[hits[0]]
            img = IMG.search(seg)
            url = real_image(img.group(1)) if img else None
            if url:
                return url, final, "headshot"
        hero = re.search(r'<img[^>]+src="([^"]+)"[^>]*class="hero-profile__image"', h)
        url = real_image(hero.group(1)) if hero else None
        if url:
            return url, final, "fullbody"
        return None, final, "UFC.com page has no photo of the fighter"
    return None, None, reason


# --- Wikimedia Commons ------------------------------------------------------------------------------

def wiki_api(host, params):
    params = {**params, "format": "json", "formatversion": "2"}
    code, _, body = get(f"https://{host}/w/api.php?" + urllib.parse.urlencode(params), ua=UA_WIKI)
    time.sleep(1)
    return json.loads(body) if code == 200 else {}


def strip_tags(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def commons_lookup(names, approved=False):
    """-> (info dict) or (None, reason). approved: the owner's statement of 2026-12-01 ("Wikipedia is approved - i have
    the rights") covers any lead image of the article, on Commons or on en.wikipedia, whatever its licence or size; the
    article must still be about this mixed martial artist."""
    titles = []
    for n in names:
        for t in (f"{n} (fighter)", f"{n} (mixed martial artist)", n):
            if t not in titles:
                titles.append(t)
    data = wiki_api("en.wikipedia.org", {"action": "query", "titles": "|".join(titles[:50]), "redirects": 1,
                                         "prop": "pageimages|extracts|pageprops", "piprop": "name",
                                         "exintro": 1, "explaintext": 1, "exsentences": 3})
    pages = {p.get("title"): p for p in data.get("query", {}).get("pages", []) if not p.get("missing")}
    redirect = {r["from"]: r["to"] for r in data.get("query", {}).get("redirects", [])}
    norm_t = {r["from"]: r["to"] for r in data.get("query", {}).get("normalized", [])}
    reason = "no English Wikipedia article"
    for t in titles:
        t2 = redirect.get(norm_t.get(t, t), norm_t.get(t, t))
        p = pages.get(t2)
        if not p:
            continue
        if "disambiguation" in (p.get("pageprops") or {}):
            reason = "Wikipedia title is a disambiguation page"
            continue
        if not MMA_WORDS.search(p.get("extract", "")):
            reason = f"Wikipedia article '{t2}' is not about a mixed martial artist"
            continue
        file = p.get("pageimage")
        if not file:
            return None, f"Wikipedia article '{t2}' has no lead image"
        info = wiki_api("commons.wikimedia.org", {"action": "query", "titles": f"File:{file}", "prop": "imageinfo",
                                                  "iiprop": "url|size|extmetadata|mime"})
        cp = (info.get("query", {}).get("pages") or [{}])[0]
        ii = (cp.get("imageinfo") or [None])[0]
        host = "Wikimedia Commons"
        if (cp.get("missing") or not ii) and approved:
            info = wiki_api("en.wikipedia.org", {"action": "query", "titles": f"File:{file}", "prop": "imageinfo",
                                                 "iiprop": "url|size|extmetadata|mime"})
            cp = (info.get("query", {}).get("pages") or [{}])[0]
            ii = (cp.get("imageinfo") or [None])[0]
            host = "Wikipedia (English)"
        if not ii:
            return None, f"lead image of '{t2}' is not on Commons (non-free local file)"
        meta = ii.get("extmetadata", {})
        lic = strip_tags(meta.get("LicenseShortName", {}).get("value"))
        artist = strip_tags(meta.get("Artist", {}).get("value"))
        credit = strip_tags(meta.get("Credit", {}).get("value"))
        if not str(ii.get("mime", "")).startswith("image/") or ii.get("mime") == "image/svg+xml":
            return None, "Commons file is not a photograph"
        if approved:
            return {"article": f"https://en.wikipedia.org/wiki/{t2.replace(' ', '_')}", "file_page": ii.get("descriptionurl"),
                    "image_url": str(ii.get("url", "")).split("?")[0], "licence": lic or "not stated",
                    "licence_url": strip_tags(meta.get("LicenseUrl", {}).get("value")), "photographer": artist,
                    "credit": credit, "width": ii.get("width"), "height": ii.get("height"), "host": host,
                    "lowRes": (ii.get("width") or 0) < 400,
                    "rights": 'owner, 2026-12-01: "Wikipedia is approved - i have the rights"'}, None
        if not FREE_LICENCE.search(lic):
            return None, f"Commons file licence not accepted ({lic or 'none'})"
        if AGENCIES.search(artist + " " + credit):
            return None, f"Commons file credits an agency ({AGENCIES.search(artist + ' ' + credit).group(0)})"
        if ii.get("width", 0) < 400:
            return None, f"Commons file under 400 px wide ({ii.get('width')})"
        if not str(ii.get("mime", "")).startswith("image/") or ii.get("mime") == "image/svg+xml":
            return None, "Commons file is not a photograph"
        return {"article": f"https://en.wikipedia.org/wiki/{t2.replace(' ', '_')}", "file_page": ii.get("descriptionurl"),
                "image_url": str(ii.get("url", "")).split("?")[0], "licence": lic, "licence_url": strip_tags(meta.get("LicenseUrl", {}).get("value")),
                "photographer": artist, "credit": credit, "width": ii.get("width"), "height": ii.get("height")}, None
    return None, reason


# --- run ---------------------------------------------------------------------------------------------

def read_log():
    if not LOG.exists():
        return {}
    with LOG.open(newline="", encoding="utf-8") as f:
        return {r["file_name"]: r for r in csv.DictReader(f)}


def write_log(rows, order):
    tmp = LOG.with_suffix(".tmp")
    with tmp.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=LOG_FIELDS)
        w.writeheader()
        for fn in order:
            if fn in rows:
                w.writerow({k: rows[fn].get(k, "") for k in LOG_FIELDS})
    tmp.replace(LOG)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int)
    ap.add_argument("--names")
    ap.add_argument("--retry-missing", action="store_true")
    ap.add_argument("--max-priority", type=int, help="stop before fighters above this priority (split work)")
    ap.add_argument("--wikipedia-approved", action="store_true",
                    help="retry fighters still missing a Wikipedia photo under the owner's 2026-12-01 Wikipedia approval")
    ap.add_argument("--wikimedia-only", action="store_true",
                    help="skip UFC.com; only for named fighters whose UFC.com page had no photo on an earlier run")
    a = ap.parse_args()
    if a.wikimedia_only and not a.names:
        ap.error("--wikimedia-only needs --names (fighters already checked on UFC.com)")

    with MISSES.open(newline="", encoding="utf-8") as f:
        todo = sorted(csv.DictReader(f), key=lambda r: int(r["priority"]))
    order = [r["file_name"] for r in todo]
    if a.names:
        want = {fold(n) for n in a.names.split(",")}
        todo = [r for r in todo if fold(r["name"]) in want]
    log = read_log()
    sources = json.loads(SOURCES.read_text(encoding="utf-8")) if SOURCES.exists() else {}
    done = 0
    for r in todo:
        fn, name = r["file_name"], r["name"]
        if a.max_priority is not None and int(r["priority"]) > a.max_priority:
            break
        prev = log.get(fn)
        if a.wikipedia_approved:
            st = (prev or {}).get("status", "")
            if st.startswith("found") or not re.search(r"^error|not on Commons|licence not accepted|under 400 px", st):
                continue
        elif prev and not prev["status"].startswith("error") and (prev["status"].startswith("found") or not a.retry_missing):
            continue
        if a.limit is not None and done >= a.limit:
            break
        done += 1
        target = OUT / fn
        row = {"priority": r["priority"], "name": name, "file_name": fn, "source": "", "source_url": "", "status": ""}
        if target.exists():
            row.update(status="skipped: file already exists, not overwritten")
        else:
            names = [name]
            m = re.search(r"found: ([^)]+)\)", r["reason"])
            if m:
                names.append(m.group(1).strip())
            notes = []
            try:
                if a.wikimedia_only:
                    url, page, kind = None, None, "UFC.com page had no photo of the fighter (earlier run)"
                else:
                    url, page, kind = ufc_lookup(names)
                if url:
                    _, _, raw = get(url)
                    img = Image.open(io.BytesIO(raw))
                    out = headshot_600(img) if kind == "headshot" else fullbody_600(img)
                    if out is None:
                        raise ValueError("empty full-body image")
                    save(out, target)
                    row.update(source="UFC.com" + ("" if kind == "headshot" else " (full-body profile, cropped)"),
                               source_url=url, status="found")
                    sources[fn] = {"name": name, "source": "UFC.com", "page": page, "image_url": url, "kind": kind,
                                   "rights": "owner permission to collect from ufc.com (stated 2026-11-25)"}
                else:
                    notes.append(kind)
                    info, why = commons_lookup(names, approved=a.wikipedia_approved)
                    if info:
                        _, _, raw = get(info["image_url"], ua=UA_WIKI)
                        img = Image.open(io.BytesIO(raw))
                        img.load()
                        save(photo_600(img), target)
                        row.update(source=info.get("host", "Wikimedia Commons"), source_url=info["file_page"],
                                   status="found" + (" (low-res, under 400 px)" if info.get("lowRes") else ""))
                        sources[fn] = {"name": name, "source": "Wikimedia Commons", **info,
                                       "changes": "cropped and resized to 600x436 JPEG"}
                    else:
                        notes.append(why)
                        row.update(status="missing: " + "; ".join(notes))
            except Exception as e:  # keep going; the row stays retryable
                row.update(status=f"error: {e}"[:300])
        log[fn] = row
        write_log(log, order)
        SOURCES.write_text(json.dumps(sources, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[{r['priority']}] {name}: {row['source'] or '-'} {row['status']}", flush=True)

    rows = list(log.values())
    print("found via UFC.com:", sum(x["source"].startswith("UFC.com") for x in rows),
          "| via Wikimedia:", sum(x["source"] == "Wikimedia Commons" for x in rows),
          "| still missing:", sum(x["status"].startswith("missing") for x in rows),
          "| errors:", sum(x["status"].startswith("error") for x in rows),
          "| logged:", len(rows), "of", len(order))


if __name__ == "__main__":
    sys.exit(main())
