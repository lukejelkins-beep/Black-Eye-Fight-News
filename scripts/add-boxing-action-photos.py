#!/usr/bin/env python3
"""Add boxer action photos from the owner's drop folder to data/ufc-action-photo-register.json ("boxing" map).

The owner's folder (luke-photos/action-boxing/ on his Mac) holds <slug>.jpg files and a sources.csv with one
"action" row per file (fighter, kind, file, width, height, source, status, note). Each photo is written as
assets/img/action-boxing/<site slug>.webp (at most 1600 px wide) and -sm.webp (800 px wide), and its source page is
recorded in the register. A file named after a slug the site spells differently is mapped with --alias.

  python3 scripts/add-boxing-action-photos.py <folder> --slugs tyson-fury,errol-spence-jr --alias errol-spence-jr=errol-spence
"""
from __future__ import annotations
import argparse, csv, hashlib, json, os, sys
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
REG = ROOT / "data/ufc-action-photo-register.json"
OUT = ROOT / "assets/img/action-boxing"
ATTEST = ("owner, 2026-12-12: action photos gathered by Muse into luke-photos/action-boxing/ with each source in "
          "sources.csv; the owner confirmed he holds the rights to all of them")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder", type=Path)
    ap.add_argument("--slugs", required=True, help="comma-separated file slugs, or 'all'")
    ap.add_argument("--alias", action="append", default=[], help="file-slug=site-slug")
    ap.add_argument("--as-of", default="2026-12-12")
    a = ap.parse_args()
    alias = dict(x.split("=", 1) for x in a.alias)
    rows = {}
    for r in csv.DictReader(open(a.folder / "sources.csv", newline="", encoding="utf-8")):
        if r["kind"] == "action" and r["status"] == "filed":
            rows[Path(r["file"]).stem] = r
    files = sorted(p.stem for p in a.folder.glob("*.jpg"))
    want = files if a.slugs == "all" else a.slugs.split(",")
    reg = json.loads(REG.read_text())
    box = reg.setdefault("boxing", {})
    OUT.mkdir(parents=True, exist_ok=True)
    added = []
    for fs in want:
        src = a.folder / f"{fs}.jpg"
        r = rows.get(fs)
        if not src.exists() or not r or not r["source"].startswith("http"):
            print("SKIPPED", fs, "no file or no logged source", file=sys.stderr)
            continue
        slug = alias.get(fs, fs)
        im = Image.open(src).convert("RGB")
        w, h = im.size
        big = im.copy()
        if w > 1600:
            big = im.resize((1600, round(h * 1600 / w)), Image.LANCZOS)
        big.save(OUT / f"{slug}.webp", "WEBP", quality=80, method=6)
        sm = im.resize((800, round(h * 800 / w)), Image.LANCZOS) if w > 800 else im
        sm.save(OUT / f"{slug}-sm.webp", "WEBP", quality=78, method=6)
        host = urlparse(r["source"]).hostname or ""
        host = host[4:] if host.startswith("www.") else host
        box[slug] = {
            "name": r["fighter"], "file": f"assets/img/action-boxing/{slug}.webp",
            "fileSm": f"assets/img/action-boxing/{slug}-sm.webp", "sourceWidth": w, "sourceHeight": h,
            "sourcePage": r["source"], "imageUrl": r["source"],
            "sha256": hashlib.sha256(src.read_bytes()).hexdigest(), "credit": f"via {host}",
            "attestation": ATTEST, "note": r["note"],
        }
        added.append(slug)
    reg["boxing"] = dict(sorted(box.items()))
    reg["asOf"] = a.as_of
    REG.write_text(json.dumps(reg, ensure_ascii=False, indent=1) + "\n")
    print(len(added), "boxer action photos written:", " ".join(added))


if __name__ == "__main__":
    sys.exit(main())
