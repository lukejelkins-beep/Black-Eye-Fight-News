#!/usr/bin/env python3
"""Standardise every kept fighter cut-out to one crop, head size and chest fade: assets/img/cutouts-std/.

Owner decision 7 of 2026-12-01 ("photo-led look everywhere"): every fighter cut-out is shown with the same crop, the
same head size and the same soft chest fade, in three display sizes (96x120, 192x240 and 224x280 CSS px), with no
circles, frames, mirroring or faded losers. A fighter without a standard cut-out leaves the space empty.

Reads only the cut-outs BEFN already holds (no model, no web fetch, no new photograph):
  ufc       data/ufc-cutout-register.json      assets/img/ufc-cutouts/<slug>.webp      (credit and rights: data/ufc-image-register.json)
  boxing    data/boxing-cutout-register.json   assets/img/boxing-cutouts/<slug>.webp   (credit and rights on the row)
  mma       data/mma-cutout-register.json      assets/img/mma-cutouts/<slug>.webp      (credit and rights on the row)
  champion  data/ufc-champion-photo-register.json  assets/img/ufc-champions/cutout/<slug>.webp (owner-supplied belt portraits)
Only rows marked ok (champion: a cut-out file on the row) are read.

How each one is made (the prototype normaliser of the 1 Dec mock-ups, built in):
  1. Measure the head from the alpha mask: the crown is the first row with outline; the head width is the median
     outline width over rows 6-14% of the image height below the crown (HAIR in build-cutout-head-metrics.py corrects
     long hair worn down, which widens the outline).
  2. Scale so the head is HEAD_W px wide on a W x H canvas, crown at TOP px, centred on the head.
  3. Soften any edge of the source that would show inside the canvas (a source smaller than the canvas after scaling),
     then apply the same alpha fade over the bottom FADE of the canvas: the chest fade.
  4. Write <slug>.webp (W x H, for the 192x240 and 224x280 slots) and <slug>-sm.webp (SM_W x SM_H, for 96x120).

Not written (recorded in the register with the reason, and the page leaves the space empty):
  soft   scale above MAX_SCALE (1.6x, owner 1 Dec 2026): the head is small in the source, so it would look soft;
  eye    within MAX_SCALE but dropped by eye as too soft (BY_EYE);
  small  scale below MIN_SCALE: the face fills the source, so the canvas would show the source's edges;
  crown  the outline touches the top of the source: the crown was cut away.

Register: data/cutout-standard-register.json, one row per source with the source file, its SHA-256, the scale, the
flags and the credit and rights copied from the source's own register (a standard file is a derivative of its source
and carries exactly the same credit and rights). Pages read the slim list data/cutout-standard-index.json.
Unchanged sources (same SHA-256, same SPEC) are skipped, so a rerun only does new or changed cut-outs; rows whose
source is no longer kept are removed together with their files.

Run: python3 scripts/standardise-cutouts.py [--sport ufc,boxing,mma,champion] [--only slug,slug] [--force]
     [--sheet out.png]   (a contact sheet of what was written, for a look by eye)
`scripts/photo-runner.py approve` and `reject-cutout` run it after the cut-outs change. Needs numpy and Pillow.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT_ROOT = ROOT / "assets/img/cutouts-std"
REGISTER = DATA / "cutout-standard-register.json"
INDEX = DATA / "cutout-standard-index.json"

# Same fighter, two slugs (owner, 3 Dec 2026: "fix the spelling"): profile slug -> the slug the photo is filed under.
# Pages resolve these through data/cutout-standard-index.json "aliases"; no file is copied.
ALIASES = {
    "ufc": {
        "cameron-nelson": "cam-nelson",          # UFCStats "Cameron Nelson"; photo filed as "Cam Nelson"
        "joseph-kropschot": "joe-kropschot",     # UFCStats "Joseph Kropschot"; photo filed as "Joe Kropschot"
        # Duplicate stats profile of the same fighter (same single bout, 26 Sep 2026, v Ilimbek Akylbek Uulu). The
        # profiles themselves are merged by the certification job, not here (AGENTS.md).
        "mahammadali-osmanli": "mehemmedeli-osmanli",
    },
    # A typographic apostrophe on the card becomes a dash in the page's slug, but is dropped from the photo's.
    "boxing": {
        "sa-rai-brown-el": "sarai-brown-el",
        "louie-o-doherty": "louie-odoherty",
    },
}

W, H, TOP, HEAD_W = 400, 500, 14, 200  # canvas, crown row, head width: the 1 Dec mock-ups' normaliser
SM_W, SM_H = 192, 240  # the 96x120 slot at 2x
FADE = 0.24  # chest fade over the bottom 24% of the canvas
FADE_POWER = 1.4
EDGE_PX = 12  # soft ramp on a source edge that lands inside the canvas
HEAD_ROWS = (0.06, 0.14)  # head width measured over these fractions of the image height below the crown
MAX_SCALE = 1.6  # owner, 1 Dec 2026: "Allow up to 1.6x enlarging" (was 1.3x); above it the cut-out is flagged soft
MIN_SCALE = 0.85
QUALITY = 82
SPEC = (f"v1 {W}x{H} top{TOP} head{HEAD_W} fade{FADE}^{FADE_POWER} edge{EDGE_PX} rows{HEAD_ROWS} q{QUALITY} sm{SM_W}x{SM_H} "
        f"max{MAX_SCALE} min{MIN_SCALE}")
# Looked at by eye and not used (set/slug -> reason): enlarged within MAX_SCALE but still too soft to show.
# Current champions are never shown blank (owner, 1 Dec 2026: "a soft photo beats an empty space until a better one
# exists"): these are written even when soft, small or on the by-eye list, flagged "kept", and listed for better photos.
KEEP = {
    "ufc/natalia-silva": "current UFC women's flyweight champion; face-only crop, enlarged 1.54x and soft",
    "champion/islam-makhachev": "current UFC welterweight champion with no head-and-shoulders cut-out: the official belt portrait, enlarged 1.69x and soft",
    "champion/alexander-volkanovski": "current UFC featherweight champion with no head-and-shoulders cut-out: the official belt portrait, enlarged 1.92x and soft",
    "boxing/devin-haney": "current WBO champion; the face fills the source, so its edges are softened inside the frame",
}
BY_EYE = {
    "ufc/godofredo-pepey": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/chelsea-chandler": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/brandon-thatch": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/takanori-gomi": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/rony-jason": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/alex-da-silva": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/josh-grispi": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/ricardo-lamas": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/jeremy-stephens": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/colton-smith": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/john-lineker": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "ufc/kurt-pellegrino": "face-only crop: the head is measured on spiky or braided hair, so it is enlarged past the standard size and looks soft (1 Dec 2026)",
    "boxing/arslanbek-makhmudov": "the source ends in a hard line across the chest (31 Dec 2026)",
    "boxing/brandon-adams": "the source edge cuts the side of the face straight (31 Dec 2026)",
    "boxing/cain-sandoval": "the source ends in a hard line under the glove (31 Dec 2026)",
    "boxing/charly-suarez": "the opponent's glove covers the face and the source edges show (31 Dec 2026)",
    "boxing/eridson-garcia": "the glove hides the chin and the shoulder is cut (31 Dec 2026)",
    "boxing/jahyden-britton": "the source ends in a hard line under the chin (31 Dec 2026)",
    "boxing/jake-goodwin": "the source ends in a hard line under the chin (31 Dec 2026)",
    "boxing/junior-leandro-zarate": "the glove is cut and the source edge shows (31 Dec 2026)",
    "boxing/mia-ellis": "the source ends in a hard line across the chest (31 Dec 2026)",
    "boxing/morten-givskov": "soft, with a hard line under the shoulder (31 Dec 2026)",
    "boxing/oscar-duarte": "his own glove and the opponent's arm are cut into the figure (31 Dec 2026)",
    "boxing/quaise-khademi": "the source ends in a hard line across the chest (31 Dec 2026)",
    "boxing/serhii-bohachuk": "bent forward, with the glove left in pieces (31 Dec 2026)",
    "boxing/thorbjorn-boudigaard": "a second person behind the shoulder (31 Dec 2026)",
}

SETS = {
    "ufc": {"register": "ufc-cutout-register.json", "dir": "assets/img/ufc-cutouts", "hair": "fighter"},
    "boxing": {"register": "boxing-cutout-register.json", "dir": "assets/img/boxing-cutouts", "hair": "boxer"},
    "mma": {"register": "mma-cutout-register.json", "dir": "assets/img/mma-cutouts", "hair": None},
    "champion": {"register": "ufc-champion-photo-register.json", "dir": "assets/img/ufc-champions/cutout", "hair": "champion"},
}


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def hair_factors():
    """HAIR from build-cutout-head-metrics.py (outline width / face width for long hair worn down, set by eye)."""
    path = ROOT / "scripts/build-cutout-head-metrics.py"
    if not path.exists():
        return {}
    spec = importlib.util.spec_from_file_location("befn_head_metrics", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return getattr(mod, "HAIR", {}) or {}


def sources(sport, root=ROOT):
    """{slug: {"file": Path, "credit": str, "rights": str}} for every kept cut-out of one set."""
    cfg = SETS[sport]
    doc = read_json(root / "data" / cfg["register"], {}) or {}
    out = {}
    if sport == "champion":
        for p in doc.get("photos", []):
            f = (p.get("cutout") or {}).get("file") or ""
            if p.get("slug") and f.startswith(cfg["dir"] + "/"):
                out[p["slug"]] = {"file": root / f, "credit": p.get("credit", ""), "rights": p.get("rights", "")}
        return out
    images = {}
    if sport == "ufc":
        reg = read_json(root / "data/ufc-image-register.json", {}) or {}
        images = {i["id"]: i for i in reg.get("images", []) if i.get("id")}
    for slug, row in (doc.get("cutouts") or {}).items():
        if not (row and row.get("ok") is True):
            continue
        src = images.get(slug, {}) if sport == "ufc" else row
        out[slug] = {"file": root / cfg["dir"] / f"{slug}.webp", "credit": src.get("credit", ""), "rights": src.get("rights", "")}
    return out


def measure(alpha):
    """alpha: 2-D uint8 array. Returns (crown row, head width, head centre x, last row) or None when there is no figure."""
    import numpy as np
    solid = alpha > 40
    rows = np.where(solid.sum(axis=1) >= 3)[0]
    if not len(rows):
        return None
    top, bottom = int(rows[0]), int(rows[-1])
    h = alpha.shape[0]
    lefts, rights = [], []
    for y in range(top + int(HEAD_ROWS[0] * h), min(h, top + int(HEAD_ROWS[1] * h))):
        xs = np.where(solid[y])[0]
        if len(xs):
            lefts.append(xs.min())
            rights.append(xs.max())
    if not lefts:
        return None
    left, right = float(np.median(lefts)), float(np.median(rights))
    return top, right - left + 1, (left + right) / 2, bottom


def standardise(im, hair=1.0, keep=False):
    """im: RGBA PIL image. Returns (canvas or None, info). info: scale, flags, reason."""
    import numpy as np
    from PIL import Image
    im = im.convert("RGBA")
    arr = np.array(im)
    m = measure(arr[:, :, 3])
    if m is None:
        return None, {"scale": None, "flags": ["empty"], "reason": "no figure in the cut-out"}
    top, head_w, cx, bottom = m
    s = HEAD_W / (head_w * hair)
    info = {"scale": round(s, 3), "flags": [], "reason": ""}
    if keep:
        pass
    elif s > MAX_SCALE:
        info.update(flags=["soft"], reason=f"head {head_w:.0f}px wide in the source: would be enlarged {s:.2f}x (over {MAX_SCALE}x)")
        return None, info
    if s < MIN_SCALE and not keep:
        info.update(flags=["small"], reason=f"the face fills the source: scale {s:.2f}x is under {MIN_SCALE}x, its edges would show")
        return None, info
    if top <= 1 and not keep:
        info.update(flags=["crown"], reason="the outline touches the top of the source: the crown is cut away")
        return None, info
    sw, sh = max(1, round(im.width * s)), max(1, round(im.height * s))
    dx, dy = round(W / 2 - cx * s), round(TOP - top * s)
    a = arr[:, :, 3].astype(np.float32)
    # A source edge that lands inside the canvas would show as a hard line: ramp the alpha down to it.
    ramp = lambda n: np.linspace(0, 1, n, dtype=np.float32)
    e = max(2, round(EDGE_PX / s))
    soft = []
    if dx > 0:
        a[:, :e] *= ramp(e)[None, :]
        soft.append("left")
    if dx + sw < W:
        a[:, -e:] *= ramp(e)[::-1][None, :]
        soft.append("right")
    if dy + sh < H:
        a[-e:, :] *= ramp(e)[::-1][:, None]
        soft.append("bottom")
    if soft:
        info["flags"].append("edge-" + "-".join(soft))
    arr[:, :, 3] = a.clip(0, 255).astype(np.uint8)
    big = Image.fromarray(arr).resize((sw, sh), Image.LANCZOS)
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    canvas.paste(big, (dx, dy), big)
    out = np.array(canvas).astype(np.float32)
    start = int(round(H * (1 - FADE)))
    fade = np.ones(H, np.float32)
    fade[start:] = np.linspace(1, 0, H - start, dtype=np.float32) ** FADE_POWER
    out[:, :, 3] *= fade[:, None]
    return Image.fromarray(out.clip(0, 255).astype(np.uint8)), info


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def rel(path, root=ROOT):
    return str(Path(path).relative_to(root))


def run(sports, only=None, force=False, root=ROOT, log=print):
    """Standardise the chosen sets. Returns (register, written rows)."""
    from PIL import Image
    reg = read_json(root / "data/cutout-standard-register.json", None) or {}
    reg.setdefault("sets", {})
    same_spec = reg.get("spec") == SPEC
    hair = hair_factors()
    written = []
    for sport in sports:
        have = sources(sport, root)
        rows = reg["sets"].setdefault(sport, {})
        outdir = root / "assets/img/cutouts-std" / sport
        outdir.mkdir(parents=True, exist_ok=True)
        for slug in [s for s in rows if s not in have and (not only or s in only)]:
            rows.pop(slug)
            for f in (outdir / f"{slug}.webp", outdir / f"{slug}-sm.webp"):
                f.unlink(missing_ok=True)
            log(f"{sport} {slug}: source no longer kept, standard copy removed")
        for slug, src in sorted(have.items()):
            if only and slug not in only:
                continue
            if not src["file"].exists():
                rows[slug] = {"source": rel(src["file"], root), "use": False, "flags": ["missing"], "reason": "source file missing"}
                continue
            digest = sha256(src["file"])
            full, small = outdir / f"{slug}.webp", outdir / f"{slug}-sm.webp"
            old = rows.get(slug)
            if (not force and same_spec and old and old.get("sha256") == digest
                    and (f"{sport}/{slug}" in BY_EYE) == ("eye" in old.get("flags", []))
                    and (f"{sport}/{slug}" in KEEP) == ("kept" in old.get("flags", []))
                    and (not old.get("use") or (full.exists() and small.exists()))):
                old.update(credit=src["credit"], rights=src["rights"])  # follow the source register, never edited here
                old.pop("spec", None)  # older registers kept the spec on every row
                continue
            keep = f"{sport}/{slug}" in KEEP
            canvas, info = standardise(Image.open(src["file"]), (hair.get(SETS[sport]["hair"] or "", {}) or {}).get(slug, 1.0), keep)
            if keep and canvas is not None:
                info["flags"] = info["flags"] + ["kept"]
                info["reason"] = "kept: " + KEEP[f"{sport}/{slug}"]
            if canvas is not None and f"{sport}/{slug}" in BY_EYE and not keep:
                canvas = None
                info["flags"] = info["flags"] + ["eye"]
                info["reason"] = "dropped by eye: " + BY_EYE[f"{sport}/{slug}"]
            row = {"source": rel(src["file"], root), "sha256": digest, "scale": info["scale"], "flags": info["flags"],
                   "soft": "soft" in info["flags"], "use": canvas is not None, "credit": src["credit"],
                   "rights": src["rights"]}
            if info["reason"]:
                row["reason"] = info["reason"]
            if canvas is None:
                full.unlink(missing_ok=True)
                small.unlink(missing_ok=True)
            else:
                canvas.save(full, quality=QUALITY, method=4)
                canvas.resize((SM_W, SM_H), Image.LANCZOS).save(small, quality=QUALITY, method=4)
                row["files"] = [rel(full, root), rel(small, root)]
                written.append((sport, slug, full))
            rows[slug] = row
        reg["sets"][sport] = dict(sorted(rows.items()))
    reg.update(version=1, spec=SPEC, sizes={"large": [224, 280], "medium": [192, 240], "small": [96, 120]},
               note=("Standard head-and-shoulders cut-outs (owner decision 7, 2026-12-01), made by "
                     "scripts/standardise-cutouts.py from the cut-outs named in `source`. Each file is a derivative of its "
                     "source and carries the same credit and rights, copied here from the source's register. use=false: "
                     "not written (soft = would be enlarged over 1.6x; eye = dropped by eye, see BY_EYE; small = the face fills the source; crown = crown cut "
                     "away); the page leaves the space empty."))
    reg["sets"] = dict(sorted(reg["sets"].items()))
    (root / "data/cutout-standard-register.json").write_text(json.dumps(reg, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    index = {"version": 1, "spec": SPEC, "dir": "assets/img/cutouts-std/",
             "note": "Slugs with a standard cut-out per set: <dir><set>/<slug>.webp (400x500) and <slug>-sm.webp (192x240). "
                     "Built by scripts/standardise-cutouts.py from data/cutout-standard-register.json."}
    for sport, rows in reg["sets"].items():
        index[sport] = sorted(s for s, r in rows.items() if r.get("use"))
    # A profile filed under one spelling uses the cut-out filed under another (only when that cut-out is written).
    aliases = {sport: {a: t for a, t in sorted(m.items()) if t in index.get(sport, []) and a not in index.get(sport, [])}
               for sport, m in ALIASES.items()}
    aliases = {k: v for k, v in aliases.items() if v}
    if aliases:
        index["aliases"] = aliases
    (root / "data/cutout-standard-index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n", encoding="utf-8")
    return reg, written


def contact_sheet(items, out, cols=12):
    """items: [(path, label)] -> a dark contact sheet at 192x240, the label under each."""
    from PIL import Image, ImageDraw
    cw, ch = SM_W, SM_H + 18
    rows = max(1, -(-len(items) // cols))
    sheet = Image.new("RGB", (cols * cw, rows * ch), (20, 24, 28))
    d = ImageDraw.Draw(sheet)
    for i, (path, label) in enumerate(items):
        x, y = (i % cols) * cw, (i // cols) * ch
        im = Image.open(path).convert("RGBA").resize((SM_W, SM_H), Image.LANCZOS)
        sheet.paste(im, (x, y), im)
        d.text((x + 4, y + SM_H + 3), label[:30], fill=(197, 204, 211))
    sheet.save(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--sport", default="ufc,boxing,mma,champion", help="comma-separated sets (default: all four)")
    ap.add_argument("--only", help="comma-separated slugs")
    ap.add_argument("--force", action="store_true", help="redo every file, not only new or changed sources")
    ap.add_argument("--sheet", help="write a contact sheet of the files written in this run")
    args = ap.parse_args()
    sports = [s.strip() for s in args.sport.split(",") if s.strip()]
    bad = [s for s in sports if s not in SETS]
    if bad:
        raise SystemExit(f"unknown set: {', '.join(bad)} (use {', '.join(SETS)})")
    only = {s.strip() for s in args.only.split(",")} if args.only else None
    reg, written = run(sports, only, args.force)
    for sport in sports:
        rows = reg["sets"].get(sport, {})
        used = sum(1 for r in rows.values() if r.get("use"))
        flags = {}
        for r in rows.values():
            for f in r.get("flags", []):
                flags[f.split("-")[0]] = flags.get(f.split("-")[0], 0) + 1
        print(f"{sport}: {used} standard of {len(rows)} kept cut-outs; flags {json.dumps(flags, sort_keys=True)}")
    print(f"written this run: {len(written)}")
    if args.sheet and written:
        contact_sheet([(p, f"{s}/{k}") for s, k, p in written], args.sheet)
        print("contact sheet:", args.sheet)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
