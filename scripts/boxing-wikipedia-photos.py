#!/usr/bin/env python3
"""Wikipedia lead photos for boxers still without a photo (owner, 2026-12-02: "I approve both", extending the
2026-12-01 statement "Wikipedia is approved - i have the rights" to boxing).

    python3 scripts/boxing-wikipedia-photos.py [--limit N] [--names "A,B"] [--retry]

Who: the boxers in qa/photo-runner/missing.json. For each, the lead image of their English Wikipedia article
("<name> (boxer)", then "<name>"), on Commons or hosted on en.wikipedia, whatever its licence or size (under 400 px is
marked lowRes). The article must call the subject a boxer; a disambiguation page or an article about someone else is
skipped. Identity rests on the article being about this boxer, never on a face.

Files go to assets/fighter-portraits/boxing-wikipedia/<Name>.jpg (git-ignored) as 600x436 JPEGs, log to
qa/photo-boxing-wikipedia/log.csv and source, photographer and licence to qa/photo-boxing-wikipedia/sources.json.
Nothing is registered: stage with `photo-runner.py drop ... --sport boxing` and approve after the owner's look.
"""
from __future__ import annotations

import argparse
import csv
import importlib.util
import io
import json
import re
import sys
import unicodedata
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("rpf", ROOT / "scripts/retired-photo-fallback.py")
rpf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rpf)

MISSING = ROOT / "qa/photo-runner/missing.json"
OUT = ROOT / "assets/fighter-portraits/boxing-wikipedia"
QA = ROOT / "qa/photo-boxing-wikipedia"
LOG = QA / "log.csv"
SOURCES = QA / "sources.json"
FIELDS = ["name", "file_name", "article", "file_page", "status"]
BOXER = re.compile(r"\bboxer\b|\bprofessional boxing\b|\bboxing\b", re.I)
RIGHTS = 'owner, 2026-12-02: "I approve both" (Wikipedia approval of 2026-12-01 extended to boxing)'


def fold(s):
    return re.sub(r"[^a-z0-9]+", "", unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower())


def lookup(name):
    titles = [f"{name} (boxer)", name]
    data = rpf.wiki_api("en.wikipedia.org", {"action": "query", "titles": "|".join(titles), "redirects": 1,
                                             "prop": "pageimages|extracts|pageprops", "piprop": "name",
                                             "exintro": 1, "explaintext": 1, "exsentences": 3})
    q = data.get("query", {})
    pages = {p.get("title"): p for p in q.get("pages", []) if not p.get("missing")}
    redirect = {r["from"]: r["to"] for r in q.get("redirects", [])}
    norm = {r["from"]: r["to"] for r in q.get("normalized", [])}
    reason = "no English Wikipedia article"
    for t in titles:
        t2 = redirect.get(norm.get(t, t), norm.get(t, t))
        p = pages.get(t2)
        if not p:
            continue
        if "disambiguation" in (p.get("pageprops") or {}):
            reason = "Wikipedia title is a disambiguation page"
            continue
        if not BOXER.search(p.get("extract", "")):
            reason = f"Wikipedia article '{t2}' is not about a boxer"
            continue
        file = p.get("pageimage")
        if not file:
            return None, f"Wikipedia article '{t2}' has no lead image"
        info, host = None, None
        for h, label in (("commons.wikimedia.org", "Wikimedia Commons"), ("en.wikipedia.org", "Wikipedia (English)")):
            d = rpf.wiki_api(h, {"action": "query", "titles": f"File:{file}", "prop": "imageinfo",
                                 "iiprop": "url|size|extmetadata|mime"})
            cp = (d.get("query", {}).get("pages") or [{}])[0]
            ii = (cp.get("imageinfo") or [None])[0]
            if ii and not cp.get("missing"):
                info, host = ii, label
                break
        if not info:
            return None, f"lead image of '{t2}' could not be read"
        if not str(info.get("mime", "")).startswith("image/") or info.get("mime") == "image/svg+xml":
            return None, "lead image is not a photograph"
        meta = info.get("extmetadata", {})
        return {"article": f"https://en.wikipedia.org/wiki/{t2.replace(' ', '_')}",
                "file_page": info.get("descriptionurl"), "image_url": str(info.get("url", "")).split("?")[0],
                "licence": rpf.strip_tags(meta.get("LicenseShortName", {}).get("value")) or "not stated",
                "licence_url": rpf.strip_tags(meta.get("LicenseUrl", {}).get("value")),
                "photographer": rpf.strip_tags(meta.get("Artist", {}).get("value")),
                "credit": rpf.strip_tags(meta.get("Credit", {}).get("value")),
                "width": info.get("width"), "height": info.get("height"), "host": host,
                "lowRes": (info.get("width") or 0) < 400, "rights": RIGHTS}, None
    return None, reason


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int)
    ap.add_argument("--names")
    ap.add_argument("--retry", action="store_true")
    a = ap.parse_args()
    QA.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    log = {r["name"]: r for r in csv.DictReader(LOG.open(encoding="utf-8"))} if LOG.exists() else {}
    sources = json.loads(SOURCES.read_text(encoding="utf-8")) if SOURCES.exists() else {}
    people = [r["name"] for r in json.loads(MISSING.read_text(encoding="utf-8"))["sports"]["boxing"]["missing"]]
    if a.names:
        want = {fold(n) for n in a.names.split(",")}
        people = [n for n in people if fold(n) in want]
    done = 0
    for name in people:
        prev = log.get(name)
        if prev and not a.retry and not prev["status"].startswith("error"):
            continue
        if a.limit is not None and done >= a.limit:
            break
        done += 1
        fn = name + ".jpg"
        row = {"name": name, "file_name": fn, "article": "", "file_page": "", "status": ""}
        try:
            info, why = lookup(name)
            if info:
                _, _, raw = rpf.get(info["image_url"], ua=rpf.UA_WIKI)
                img = Image.open(io.BytesIO(raw))
                img.load()
                rpf.save(rpf.photo_600(img), OUT / fn)
                row.update(article=info["article"], file_page=info["file_page"],
                           status="found" + (" (low-res, under 400 px)" if info["lowRes"] else ""))
                sources[fn] = {"name": name, **info, "changes": "cropped and resized to 600x436 JPEG"}
            else:
                row["status"] = "missing: " + why
        except Exception as e:
            row["status"] = f"error: {e}"[:300]
        log[name] = row
        with LOG.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=FIELDS)
            w.writeheader()
            w.writerows(sorted(log.values(), key=lambda r: r["name"]))
        SOURCES.write_text(json.dumps(sources, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{name}: {row['status']}", flush=True)
    print("found:", sum(r["status"].startswith("found") for r in log.values()), "of", len(log))


if __name__ == "__main__":
    sys.exit(main())
