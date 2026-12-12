#!/usr/bin/env python3
"""Fetch boxers' Wikipedia wikitext for the career profiles (owner, 11 Dec 2026: full profiles for all CompuBox boxers).

Runs in GitHub Actions (the dev container cannot reach wikipedia.org). Reads research/boxing-careers/batch.json
{"slugs": [...]} with names from data/boxing/punch-stats/<slug>.json, asks the Wikipedia API for "Name" and
"Name (boxer)" (one request per boxer, 3 s apart, backing off on 429), keeps the page that has a professional boxing record table and
writes research/boxing-careers/wikitext/<slug>.wiki. research/boxing-careers/wikitext/index.tsv lists
slug, title, BoxRec id (from the page's {{BoxRec}} link) or the reason nothing was kept.
Wikipedia text is CC BY-SA 4.0.
"""
from __future__ import annotations
import json, re, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "research" / "boxing-careers" / "wikitext"
UA = "BEFN-boxing-careers/1.0 (personal non-commercial fan site; GitHub Actions)"


def api(titles):
    q = urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": "2", "redirects": "1",
                                "prop": "revisions", "rvprop": "content", "rvslots": "main", "titles": "|".join(titles)})
    req = urllib.request.Request("https://en.wikipedia.org/w/api.php?" + q, headers={"User-Agent": UA})
    for wait in (10, 30, 60, 120, 0):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code != 429 or not wait: raise
            time.sleep(int(e.headers.get("Retry-After") or wait))


def boxrec_id(text):
    m = re.search(r"\{\{\s*boxrec\s*\|\s*(?:id\s*=\s*)?(\d+)", text, re.I)
    if m: return m[1]
    m = re.search(r"boxrec\.com/(?:en/)?(?:box-pro|proboxer|boxer)/(\d+)", text, re.I)
    return m[1] if m else ""


def has_record(text):
    return bool(re.search(r"==\s*Professional (boxing )?record\s*==", text, re.I)) and "{|" in text


def main():
    batch = json.loads((ROOT / "research/boxing-careers/batch.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    idx_path = OUT / "index.tsv"
    idx = {}
    if idx_path.exists():
        for line in idx_path.read_text().splitlines()[1:]:
            p = line.split("\t"); idx[p[0]] = p
    for slug in batch["slugs"]:
        if slug in idx and not idx[slug][3].startswith("fetch error") and not batch.get("refetch"): continue
        f = ROOT / "data/boxing/punch-stats" / (slug + ".json")
        name = json.loads(f.read_text())["boxer"] if f.exists() else batch.get("names", {}).get(slug, "")
        name = name if isinstance(name, str) else name.get("name", "")
        titles = batch.get("titles", {}).get(slug) or [name, name + " (boxer)"]
        try:
            d = api(titles if isinstance(titles, list) else [titles])
        except Exception as e:
            idx[slug] = [slug, "", "", "fetch error: " + str(e)[:80]]; time.sleep(2); continue
        kept = None
        for p in d.get("query", {}).get("pages", []):
            if p.get("missing"): continue
            t = p["revisions"][0]["slots"]["main"]["content"]
            if has_record(t) and (kept is None or "(boxer)" in p["title"]): kept = (p["title"], t)
        if kept:
            (OUT / (slug + ".wiki")).write_text(kept[1])
            idx[slug] = [slug, kept[0], boxrec_id(kept[1]), ""]
        else:
            idx[slug] = [slug, "", "", "no page with a professional record"]
        print(slug, idx[slug][1:], flush=True)
        time.sleep(3)
    idx_path.write_text("slug\ttitle\tboxrec\tnote\n" + "".join("\t".join(v) + "\n" for k, v in sorted(idx.items())))


if __name__ == "__main__":
    sys.exit(main())
