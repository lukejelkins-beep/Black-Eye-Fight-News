#!/usr/bin/env python3
"""BEFN weekly action and full-body photo fetcher. Runs on the owner's own Mac (UFC.com turns away GitHub's and
the cloud's addresses; checked 8 Dec 2026), from launchd, with no AI involved.

1. Updates its own clone of the repository to the newest main and starts a branch intake/action-photos-<run>.
2. Runs scripts/action-photos-wanted.py for the fighters on the UFC roster or the Fighters hub who still have no
   action photo or no full-body cut-out.
3. For each (at most --limit, champions and ranked first) opens their UFC.com athlete page and keeps only images
   whose file name names the fighter and is not event art, a podcast or an interview still (rules learnt from
   runner v1 and v2, 6-7 Dec 2026): the largest landscape photo at least 1200 px wide as the action photo, and
   UFC's tall transparent studio PNG as the full-body photo.
4. Saves the originals in qa/action-intake/<run>/ with intake.csv (fighter, kind, file, image URL, page, sha256,
   size, time), commits and pushes the branch. GitHub then checks identity, makes the web copies, records the
   sources and opens a draft PR (.github/workflows/action-photos-intake.yml). Nothing goes live until the owner
   says "Merge N".

Standard library only, Python 3.9+.
  python3 scripts/mac/befn-action-photos.py --limit 10            # fetch and push
  python3 scripts/mac/befn-action-photos.py --only petr-yan --no-push
"""
import argparse
import csv
import hashlib
import html
import os
import re
import struct
import subprocess
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timezone

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
MIN_ACTION_W = 1200
MIN_FULLBODY_H = 1000
DELAY = 1.5
SKIP_WORDS = ("logo", "icon", "flag", "sprite", "badge", "avatar", "headshot", "head_shot", "thumbnail",
              "poster", "event_fight_card", "fight_card", "placeholder", "default", "silhouette", "svg",
              "belt-only", "sponsor", "app-store", "google-play", "social", "share")
NOT_ACTION = ("preview", "show", "countdown", "promo", "graphic", "keyart", "key-art", "embedded", "press",
              "presser", "faceoff", "face-off", "staredown", "weigh", "media-day", "mediaday", "card-", "-card",
              "fight-week", "fightweek", "podcast", "interview", "thumbnail", "social",
              # pilot, 8 Dec 2026: Alatengheili's "...-Post-Fight-thumb.jpg" was a press-conference still
              "post-fight", "postfight", "thumb", "scrum", "pressconference", "press-conference")
INTAKE_FIELDS = ["slug", "name", "kind", "file", "width", "height", "imageUrl", "sourcePage", "sha256", "fetchedAt", "note"]
IMG_RE = re.compile(r"""(?:src|data-src|srcset|data-srcset|content|href)\s*=\s*["']([^"']+)["']|url\(\s*['"]?([^'")]+)""", re.I)


def fold(t):
    t = unicodedata.normalize("NFKD", t or "")
    return "".join(c for c in t if not unicodedata.combining(c)).lower()


def image_size(b):
    """(width, height) of JPEG, PNG, WebP or GIF bytes, else None."""
    try:
        if b[:8] == b"\x89PNG\r\n\x1a\n":
            return struct.unpack(">II", b[16:24])
        if b[:6] in (b"GIF87a", b"GIF89a"):
            return struct.unpack("<HH", b[6:10])
        if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
            c = b[12:16]
            if c == b"VP8X":
                return 1 + int.from_bytes(b[24:27], "little"), 1 + int.from_bytes(b[27:30], "little")
            if c == b"VP8 ":
                w, h = struct.unpack("<HH", b[26:30])
                return w & 0x3FFF, h & 0x3FFF
            if c == b"VP8L":
                v = int.from_bytes(b[21:25], "little")
                return (v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1
        if b[:2] == b"\xff\xd8":
            i = 2
            while i < len(b):
                while b[i] == 0xFF:
                    i += 1
                m = b[i]
                i += 1
                if m in (0xD8, 0x01) or 0xD0 <= m <= 0xD7:
                    continue
                ln = struct.unpack(">H", b[i:i + 2])[0]
                if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
                    h, w = struct.unpack(">HH", b[i + 3:i + 7])
                    return w, h
                i += ln
    except Exception:
        pass
    return None


def ext_of(b):
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if b[:4] == b"RIFF":
        return ".webp"
    return ".jpg"


def name_parts(slug, name):
    parts = [p for p in re.split(r"[^a-z0-9]+", fold(name)) if len(p) >= 4 and p != "junior"]
    return parts or [p for p in slug.split("-") if len(p) >= 3]


def file_of(url):
    return fold(urllib.parse.unquote(url.rsplit("/", 1)[-1].split("?")[0]))


def names_fighter(url, slug, name):
    """True only when the image's file name names this fighter and is not promo art (UFC.com names files after
    who is in them; without this, news and promo tiles about other fighters on the same page get picked)."""
    f = file_of(url)
    if not any(p in f for p in name_parts(slug, name)):
        return False
    toks = set(re.split(r"[^a-z0-9]+", f))
    return not any(w in toks or (len(w) > 4 and w in f) for w in NOT_ACTION)


def ufc_candidates(page_html, base):
    urls = []
    for a, b in IMG_RE.findall(page_html):
        for part in (a or b).split(","):
            u = part.strip().split(" ")[0]
            if not re.search(r"\.(jpe?g|png|webp)(\?|$)", u, re.I):
                continue
            u = urllib.parse.urljoin(base, html.unescape(u))
            if any(w in u.lower() for w in SKIP_WORDS):
                continue
            urls.append(u)
    out = []
    for u in dict.fromkeys(urls):
        m = re.search(r"/styles/[^/]+/s3/(.+?)(\?.*)?$", u)  # Drupal image styles shrink the original
        if m:
            out.append("https://www.ufc.com/images/" + m.group(1))
        out.append(u)
    return list(dict.fromkeys(out))


def get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.geturl(), r.read()


def page_variants(row):
    v = []
    if row.get("ufc_page"):
        v.append(row["ufc_page"])
    s = row["slug"]
    v.append("https://www.ufc.com/athlete/" + s)
    t = re.sub(r"-(jr|sr|ii|iii)$", "", s)
    if t != s:
        v.append("https://www.ufc.com/athlete/" + t)
    # UFC drops apostrophes instead of splitting on them: Sean O'Malley is /athlete/sean-omalley (pilot, 8 Dec 2026).
    n = re.sub(r"[^a-z0-9]+", "-", fold(re.sub(r"['’]", "", row.get("fighter") or ""))).strip("-")
    if n:
        v.append("https://www.ufc.com/athlete/" + n)
    return list(dict.fromkeys(v))


def search_page(row, fetch, sleep):
    """Last resort: UFC.com's athlete search. Returns the one /athlete/ link whose slug holds every part of the
    fighter's name (else the one that starts with the first name), or None when there is none or more than one."""
    url = "https://www.ufc.com/athletes/all?search=" + urllib.parse.quote(row.get("fighter") or row["slug"])
    try:
        _, body = fetch(url)
    except Exception:
        return None
    finally:
        sleep(DELAY)
    parts = [p for p in re.split(r"[^a-z0-9]+", fold(re.sub(r"['’]", "", row.get("fighter") or ""))) if len(p) >= 3]
    links = set(re.findall(r'href="(?:https://www\.ufc\.com)?(/athlete/[a-z0-9-]+)"', body.decode("utf-8", "replace")))
    hits = [l for l in links if parts and all(p in l for p in parts)]
    if not hits and parts:  # ring names: Patricio Pitbull is /athlete/patricio-freire; the page and photos are checked after
        hits = [l for l in links if l.split("/")[-1].startswith(parts[0] + "-")]
    return "https://www.ufc.com" + hits[0] if len(hits) == 1 else None


def fetch_fighter(row, needs, fetch=get, sleep=time.sleep, _searched=False):
    """Returns (picks, page, note). picks: [(kind, bytes, url, w, h)]."""
    slug, name = row["slug"], row["fighter"]
    key = max(re.split(r"[^a-z0-9]+", fold(name)), key=len)
    note = "no UFC.com page"
    pages = page_variants(row)
    for url in pages:
        try:
            final, body = fetch(url)
        except Exception as e:  # 404 for a wrong slug, 403 if UFC.com turns us away
            sleep(DELAY)
            note = f"{url}: {e}"
            continue
        sleep(DELAY)
        text = body.decode("utf-8", "replace")
        if "/athlete/" not in final or key not in fold(text):
            note = f"{url}: redirected or not this fighter"
            continue
        cands = [u for u in ufc_candidates(text, final) if names_fighter(u, slug, name) or "full_body" in u.lower()]
        best_action, full, seen = None, None, set()
        for u in cands:
            if ("action" not in needs or best_action) and ("fullbody" not in needs or full):
                break
            try:
                _, b = fetch(u)
            except Exception:
                continue
            finally:
                sleep(DELAY / 3)
            h = hashlib.sha256(b).hexdigest()
            sz = image_size(b)
            if not sz or h in seen:
                continue
            seen.add(h)
            w, ht = sz
            if b[:4] == b"\x89PNG" and ht >= MIN_FULLBODY_H and ht > 2 * w:
                if "fullbody" in needs and not full:
                    full = ("fullbody", b, u, w, ht)
                continue
            if "action" in needs and w >= MIN_ACTION_W and w > ht * 1.15:
                if not best_action or w * ht > best_action[3] * best_action[4]:
                    best_action = ("action", b, u, w, ht)
        picks = [p for p in (best_action, full) if p]
        got = {p[0] for p in picks}
        missing = [k for k in needs if k not in got]
        return picks, final, ("nothing usable for " + " and ".join(missing) + " on the page") if missing else ""
    found = None if _searched else search_page(row, fetch, sleep)
    if found and found not in pages:
        return fetch_fighter(dict(row, ufc_page=found, slug=row["slug"]), needs, fetch=fetch, sleep=sleep,
                             _searched=True)
    return [], "", note


def git(repo, *args, check=True):
    return subprocess.run(["git", "-C", repo, *args], check=check, capture_output=True, text=True).stdout.strip()


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--repo", default=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    ap.add_argument("--limit", type=int, default=60, help="fighters per run (champions and ranked first)")
    ap.add_argument("--only", default="", help="comma-separated slugs")
    ap.add_argument("--base", default="main", help="branch to start from (a pilot can use the PR branch)")
    ap.add_argument("--no-push", action="store_true", help="fetch and commit locally, do not push")
    ap.add_argument("--no-git", action="store_true", help="use the checkout as it is (no fetch, branch or commit)")
    a = ap.parse_args(argv)
    repo = os.path.abspath(a.repo)
    run = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
    branch = "intake/action-photos-" + run
    if not a.no_git:
        # This clone is the runner's own (scripts/mac/install-action-photos-job.sh), so local edits are discarded.
        git(repo, "fetch", "-q", "origin", f"+refs/heads/{a.base}:refs/remotes/origin/{a.base}")
        git(repo, "checkout", "-q", "-f", "-B", branch, f"origin/{a.base}")
    subprocess.run([sys.executable, os.path.join(repo, "scripts/action-photos-wanted.py"), "--root", repo], check=True)
    rows = list(csv.DictReader(open(os.path.join(repo, "qa/action-photos/wanted.csv"), encoding="utf-8")))
    if a.only:
        only = set(a.only.split(","))
        rows = [r for r in rows if r["slug"] in only]
    rows = rows[:a.limit] if a.limit else rows
    if not rows:
        print("Nobody is missing a photo. Nothing to do.")
        return 0
    rel = f"qa/action-intake/{run}"
    out = os.path.join(repo, rel)
    os.makedirs(out, exist_ok=True)
    found, log = 0, []
    for n, r in enumerate(rows, 1):
        needs = r["needs"].split("+")
        print(f"[{n}/{len(rows)}] {r['fighter']}: needs {' and '.join(needs)}", flush=True)
        picks, page, note = fetch_fighter(r, needs)
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        for kind, b, url, w, h in picks:
            fn = f"{r['slug']}-{kind}{ext_of(b)}"
            with open(os.path.join(out, fn), "wb") as fh:
                fh.write(b)
            log.append({"slug": r["slug"], "name": r["fighter"], "kind": kind, "file": fn, "width": w, "height": h,
                        "imageUrl": url, "sourcePage": page, "sha256": hashlib.sha256(b).hexdigest(), "fetchedAt": now})
            found += 1
        if note:
            log.append({"slug": r["slug"], "name": r["fighter"], "kind": "none",
                        "file": "", "sourcePage": page, "fetchedAt": now,
                        "note": note + " (wanted " + "+".join(k for k in needs if k not in {p[0] for p in picks}) + ")"})
        print(f"    {len(picks)} saved{'; ' + note if note else ''}", flush=True)
    with open(os.path.join(out, "intake.csv"), "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=INTAKE_FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(log)
    print(f"{found} photos for {len(rows)} fighters in {rel}")
    if a.no_git:
        return 0
    git(repo, "add", rel)
    git(repo, "-c", "user.name=befn-mac-photo-runner", "-c", "user.email=befn-mac-photo-runner@users.noreply.github.com",
        "commit", "-q", "-m", f"Action photo intake {run}: {found} photos fetched from UFC.com on the owner's Mac")
    if not a.no_push:
        # push.negotiate sends only the new photos (the pilot's shallow clone re-sent old history)
        git(repo, "-c", "push.negotiate=true", "push", "-q", "origin", f"HEAD:refs/heads/{branch}")
        print(f"Pushed {branch}. GitHub checks identity and opens a draft PR.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
