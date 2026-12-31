#!/usr/bin/env python3
"""Register boxer portraits from a folder the owner supplied, cropped around the named boxer's face.

The folder holds one image per boxer, named by slug, and sources*.csv (name, file, media_url, page_url). The focus
file gives the boxer's face in source pixels, checked by eye: {"<slug>": [centre x, centre y, face width]} with an
optional fourth item {"left": x, "right": x} that keeps a second person out of every crop. Only slugs in
the focus file are read, so a photograph nobody has looked at is never registered.

Writes the portrait (4:5), card (16:9) and thumb (1:1) WebP crops into assets/img/boxing/ and one row per boxer into
data/boxing-image-register.json. Never upscales. Refuses a slug that is not on an upcoming boxing card, and leaves a
boxer who already has a photograph alone. Afterwards run build-boxing-cutouts.py, standardise-cutouts.py,
build-local-image-map.py and build-photo-credits.py.

  python3 scripts/add-boxing-portraits.py <folder> --focus focus.json --attest "owner, YYYY-MM-DD: ..."
"""
from __future__ import annotations

import argparse, csv, hashlib, json, re, sys, unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
REG = ROOT / "data/boxing-image-register.json"
OUT = ROOT / "assets/img/boxing"
ACTION = ROOT / "data/ufc-action-photo-register.json"
SPECS = {"portrait": (4, 5, 480), "card": (16, 9, 800), "thumb": (1, 1, 240)}


def slugify(name):
    s = unicodedata.normalize("NFKD", name.replace("ł", "l").replace("ø", "o")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def flat(im):
    """Transparent pixels hold arbitrary colour: lay a transparent image on near-black, as the intake script does."""
    im = ImageOps.exif_transpose(im)
    if "A" in im.getbands() or "transparency" in im.info:
        im = im.convert("RGBA")
        back = Image.new("RGBA", im.size, (17, 17, 17, 255))
        back.alpha_composite(im)
        im = back
    return im.convert("RGB")


def crop_box(size, focus, kind):
    """The largest useful crop with the whole head in it: never past the image edge, never upscaled."""
    W, H = size
    cx, cy, face = focus[:3]
    edge = focus[3] if len(focus) > 3 else {}
    left, right = edge.get("left", 0), edge.get("right", W)
    rw, rh, _ = SPECS[kind]
    want = {"portrait": max(3.0 * face, 300), "card": max(7.0 * face, 800), "thumb": max(2.4 * face, 240)}[kind]
    w = min(want, right - left, H * rw / rh)
    h = w * rh / rw
    x = min(max(cx - w / 2, left), right - w)
    y = min(max(cy - min(1.1 * face, 0.45 * h), 0), H - h)  # crown a little under the top edge
    return tuple(round(v) for v in (x, y, x + w, y + h))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("folder", type=Path)
    ap.add_argument("--focus", type=Path, required=True)
    ap.add_argument("--attest", required=True)
    a = ap.parse_args()
    if not re.match(r"owner, \d{4}-\d\d-\d\d: \S", a.attest):
        sys.exit('refused: --attest must read "owner, YYYY-MM-DD: <wording>"')
    focus = json.loads(a.focus.read_text())
    names = {slugify(f): f for e in json.loads((ROOT / "data/upcoming-cards.json").read_text())["events"]
             if e.get("sport") == "boxing" for b in e["bouts"] for f in b["fighters"]}
    src = {}
    for c in sorted(a.folder.glob("sources*.csv")):
        for r in csv.DictReader(c.open(newline="", encoding="utf-8-sig")):
            if r.get("file") and (r.get("media_url") or r.get("page_url")):
                src.setdefault(Path(r["file"]).stem, r)
    action = json.loads(ACTION.read_text()).get("boxing", {})
    reg = json.loads(REG.read_text(encoding="utf-8"))
    held = {r["id"] for r in reg["images"]}
    added = 0
    for slug, f in sorted(focus.items()):
        files = [p for p in a.folder.glob(slug + ".*") if p.suffix in (".jpg", ".jpeg", ".png", ".webp")]
        r = src.get(slug) or {}
        # A photograph already on the site as an action photo keeps the source recorded there.
        media = r.get("media_url") or action.get(slug, {}).get("imageUrl", "")
        page = r.get("page_url") or action.get(slug, {}).get("sourcePage", "") or media  # an image URL alone still says where
        media, page = (re.sub(r"^http://", "https://", u) for u in (media, page))
        why = ("already has a photograph" if slug in held else "not on an upcoming boxing card" if slug not in names
               else "no single image file" if len(files) != 1 else "no recorded source" if not media else "")
        if why:
            print("SKIPPED", slug, why, file=sys.stderr)
            continue
        im = flat(Image.open(files[0]))
        out = {}
        for kind, (rw, rh, mw) in SPECS.items():
            c = im.crop(crop_box(im.size, f, kind))
            tw = min(mw, c.width)
            out[kind] = f"{slug}-{kind}.webp"
            c.resize((tw, round(tw * rh / rw)), Image.LANCZOS).save(OUT / out[kind], "WEBP", quality=82, method=6)
        host = re.sub(r"^www\.", "", urlparse(page).hostname or "")
        row = {"id": slug, "name": names[slug], "files": out, "credit": f"via {host}", "sourceUrl": media,
               "sourcePage": page, "rights": "owner-supplied", "attestation": a.attest, "originalFile": files[0].name,
               "sha256": hashlib.sha256(files[0].read_bytes()).hexdigest(), "originalSize": f"{im.width}x{im.height}",
               "focus": f[:3], "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        pw = crop_box(im.size, f, "portrait")
        if pw[2] - pw[0] < 480:
            row["lowRes"] = True
        reg["images"].append(row)
        added += 1
    reg["images"].sort(key=lambda r: r["id"])
    have = {slugify(r["name"]) for r in reg["images"]}
    reg["skipped"] = [s for s in reg.get("skipped", []) if slugify(s["name"]) not in have]
    REG.write_text(json.dumps(reg, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{added} registered, {len(reg['images'])} in the register")


if __name__ == "__main__":
    main()
