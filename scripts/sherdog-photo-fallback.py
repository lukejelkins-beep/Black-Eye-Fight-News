#!/usr/bin/env python3
"""Sherdog photos for MMA fighters still without one (owner, 2026-12-01: "I have tapology and sherdog rights to all
Images on those sites").

    python3 scripts/sherdog-photo-fallback.py [--group retired|ufc|mma|all] [--limit N] [--names "A,B"] [--retry]

Who: retired UFC fighters still missing in qa/photo-fallback/photo-fallback-log.csv (never ones the owner reviewed
out, held or rejected), and the active UFC and other-MMA fighters in qa/photo-runner/missing.json.

Identity, never by face: Sherdog's fight finder must give exactly one fighter whose name is the BEFN name (after
folding accents, case and punctuation), and that fighter's page must confirm the record we know: a UFC fight for UFC
fighters, or one of the opponents BEFN lists for an other-MMA fighter. Anything else is logged and skipped.

Sherdog's robots.txt allows all agents; pages are fetched no faster than one every 3 s. The profile photo is taken at
Sherdog's own 400x600 crop. An image file that more than one fighter shares is treated as a placeholder.

Files go to assets/fighter-portraits/sherdog/<group>/<Name>.jpg (git-ignored), one log row per fighter to
qa/photo-sherdog/log.csv and the source of each photo to qa/photo-sherdog/sources.json. Nothing is registered: the
photo runner's `drop` stages each group with a contact sheet for the owner (see scripts/find-missing-photos-mac.sh).
Tapology is not fetched: its robots.txt disallows Claude and Anthropic crawlers.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
import re
import subprocess
import sys
import time
import unicodedata
import urllib.parse
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RETIRED_LOG = ROOT / "qa/photo-fallback/photo-fallback-log.csv"
MISSING = ROOT / "qa/photo-runner/missing.json"
OUT = ROOT / "assets/fighter-portraits/sherdog"
QA = ROOT / "qa/photo-sherdog"
LOG = QA / "log.csv"
SOURCES = QA / "sources.json"
FIELDS = ["group", "name", "file_name", "sherdog_url", "image_url", "status"]
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Safari/605.1.15"
BASE = "https://www.sherdog.com"
DELAY = 3.0
_last = [0.0]


def fold(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", s)


def get(url, binary=False):
    wait = DELAY - (time.time() - _last[0])
    if wait > 0:
        time.sleep(wait)
    for attempt in range(3):
        p = subprocess.run(["curl", "-sSL", "--compressed", "--max-time", "45", "-A", UA, "-w", "\n%{http_code}", url],
                           capture_output=True)
        _last[0] = time.time()
        if p.returncode == 0:
            body, _, code = p.stdout.rpartition(b"\n")
            if code == b"200":
                return body if binary else body.decode("utf-8", "replace")
            if code in (b"404", b"410"):
                return None
            if code == b"429":
                time.sleep(60)
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"{url}: no answer after 3 tries")


def people(group):
    out = []
    if group in ("retired", "all"):
        for r in csv.DictReader(RETIRED_LOG.open(encoding="utf-8")):
            st = r["status"]
            if (st.startswith("missing") and "reviewed out" not in st) or st.startswith("error"):
                out.append({"group": "retired", "name": r["name"], "file_name": r["file_name"], "check": ["UFC"]})
    doc = json.loads(MISSING.read_text(encoding="utf-8"))["sports"]
    if group in ("ufc", "all"):
        for r in doc["ufc"]["missing"]:
            out.append({"group": "ufc", "name": r["name"], "file_name": r["name"] + ".jpg", "check": ["UFC"]})
    if group in ("mma", "all"):
        for r in doc["mma"]["missing"]:
            if r.get("opponents"):
                out.append({"group": "mma", "name": r["name"], "file_name": r["name"] + ".jpg",
                            "check": r["opponents"], "check_is_opponent": True})
    return out


def find(name):
    page = get(f"{BASE}/stats/fightfinder?SearchTxt={urllib.parse.quote_plus(name)}") or ""
    hits = {u: html.unescape(t).strip() for u, t in re.findall(r'<td><a href="(/fighter/[^"]+)">([^<]+)', page)}
    return [u for u, t in hits.items() if fold(t) == fold(name)]


def lookup(p):
    """-> (status, sherdog_url, image_url)"""
    exact = find(p["name"])
    if not exact:
        return "missing: no Sherdog fighter with this exact name", "", ""
    if len(exact) > 1:
        return f"missing: {len(exact)} Sherdog fighters share this name", "", ""
    url = BASE + exact[0]
    page = get(url) or ""
    if p.get("check_is_opponent"):
        if not any(fold(o) and fold(o) in fold(page) for o in p["check"]):
            return "missing: Sherdog page lists none of the opponents BEFN has", url, ""
    elif not re.search(r"\bUFC\b", page):
        return "missing: Sherdog page shows no UFC fight", url, ""
    m = re.search(r'itemprop="image" src="([^"]+)"', page)
    if not m:
        return "missing: Sherdog page has no profile photo", url, ""
    src = m.group(1)
    if not src.startswith("/image_crop/") or "_images/fighter/" not in src:
        return f"missing: Sherdog profile image is not a fighter photo ({src[:80]})", url, ""
    big = re.sub(r"^/image_crop/\d+/\d+/", "/image_crop/400/600/", src)
    return "found", url, BASE + big


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", choices=("retired", "ufc", "mma", "all"), default="all")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--names")
    ap.add_argument("--retry", action="store_true", help="look again at fighters already logged")
    a = ap.parse_args()
    QA.mkdir(parents=True, exist_ok=True)
    log = {}
    if LOG.exists():
        for r in csv.DictReader(LOG.open(encoding="utf-8")):
            log[(r["group"], r["name"])] = r
    sources = json.loads(SOURCES.read_text(encoding="utf-8")) if SOURCES.exists() else {}
    todo = people(a.group)
    if a.names:
        want = {fold(n) for n in a.names.split(",")}
        todo = [p for p in todo if fold(p["name"]) in want]
    done = 0
    for p in todo:
        key = (p["group"], p["name"])
        prev = log.get(key)
        if prev and not a.retry and not prev["status"].startswith("error"):
            continue
        if a.limit is not None and done >= a.limit:
            break
        done += 1
        row = {"group": p["group"], "name": p["name"], "file_name": p["file_name"], "sherdog_url": "",
               "image_url": "", "status": ""}
        try:
            status, url, img = lookup(p)
            row.update(sherdog_url=url, image_url=img, status=status)
            if status == "found":
                raw = get(img, binary=True)
                if not raw or not raw[:3] == b"\xff\xd8\xff":
                    raise RuntimeError("image did not download as a JPEG")
                target = OUT / p["group"] / p["file_name"]
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(raw)
                sources[f"{p['group']}/{p['file_name']}"] = {
                    "name": p["name"], "source": "Sherdog", "page": url, "image_url": img,
                    "sha256": hashlib.sha256(raw).hexdigest(),
                    "identity": "only Sherdog fighter with this name; page confirms " +
                                ("an opponent BEFN lists" if p.get("check_is_opponent") else "a UFC fight"),
                    "rights": 'owner, 2026-12-01: "I have tapology and sherdog rights to all Images on those sites"'}
        except Exception as e:  # stays retryable
            row["status"] = f"error: {e}"[:300]
        log[key] = row
        with LOG.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=FIELDS)
            w.writeheader()
            w.writerows(sorted(log.values(), key=lambda r: (r["group"], r["name"])))
        SOURCES.write_text(json.dumps(sources, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"[{p['group']}] {p['name']}: {row['status']}", flush=True)

    # The same image for two fighters is a placeholder, not a portrait: drop the files and log it.
    by_hash = Counter(v["sha256"] for v in sources.values())
    for k, v in list(sources.items()):
        if by_hash[v["sha256"]] > 1:
            (OUT / k).unlink(missing_ok=True)
            group, fn = k.split("/", 1)
            r = log.get((group, v["name"]))
            if r:
                r["status"] = "missing: Sherdog image shared with another fighter (placeholder)"
            del sources[k]
    with LOG.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(sorted(log.values(), key=lambda r: (r["group"], r["name"])))
    SOURCES.write_text(json.dumps(sources, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    c = Counter((r["group"], r["status"].split(":")[0]) for r in log.values())
    print("summary:", dict(sorted(c.items())))


if __name__ == "__main__":
    sys.exit(main())
