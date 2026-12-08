#!/usr/bin/env python3
"""Check and register action and full-body photos fetched by the owner's Mac (scripts/mac/befn-action-photos.py).

Runs on GitHub (.github/workflows/action-photos-intake.yml) on an intake/action-photos-* branch, over
qa/action-intake/<run>/intake.csv and the original files beside it. For each photo:

  identity   UFC's file name must name the fighter and not be event art (the Mac rule, checked again here);
             the photo must not be a copy of another fighter's live photo (same sha256); and, when OpenCV and
             its face models are present, a face in it is compared with the fighter's BEFN headshot (YuNet +
             SFace, FACE_MATCH). A full-body photo that does not match is held back. An action photo that does not
             match, or any photo where no face could be compared, is kept but marked "check by eye".
  quality    action: landscape, at least 1200 px wide; full body: UFC's transparent studio PNG whose figure
             passes the cut-out builder's full-length checks (judge_fullbody).
  source     every kept photo records the UFC.com page, the image URL, sha256, size, fetch time, credit and
             attestation in data/ufc-action-photo-register.json or data/fullbody-cutout-register.json.

Writes the web copies (assets/img/action/<slug>.webp 1600 px, -sm 800 px; assets/img/fullbody-cutouts/<slug>.webp),
a contact sheet and summary in qa/action-photos/reviews/<run>/, adds fighters UFC.com had nothing for to
qa/action-photos/skips.json for 30 days, and removes the originals (they never reach main). Merging the PR is the
owner's approval.
"""
import argparse
import csv
import hashlib
import importlib.util
import json
import shutil
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Face thresholds (SFace cosine), calibrated on GitHub on 8 Dec 2026 against the live photos and BEFN headshots:
# full-body studio PNGs scored 0.57-0.98 against their own fighter and at most 0.42 against a random other one;
# action photos scored a median 0.57 against their own fighter but 27 of 188 good ones fell under 0.36 (face turned,
# two fighters in frame), and random others reached 0.44. So a full-body photo must match, while an action photo
# under the line is only marked for an eye check.
FACE_MATCH = {"fullbody": 0.50, "action": 0.45}
MODELS = Path.home() / ".cache/befn-face"
DETECTOR = "face_detection_yunet_2023mar.onnx"
RECOGNISER = "face_recognition_sface_2021dec.onnx"
SKIP_DAYS = 30
UPCOMING_SKIP_DAYS = 7  # a debutant's UFC.com page often fills in during fight week, so look again next week
ATTESTATION = ("owner, 2026-12-06: stated he holds the rights to the UFC.com athlete-page photos; 2026-12-08 asked for "
               "their fetching to be automated (\"Can you automate it please?\"); this photo is approved by the owner's "
               "merge of its intake PR")


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def read_json(p, default=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(p, obj):
    Path(p).write_text(json.dumps(obj, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


# ---------- identity: faces ----------
class Faces:
    """Optional face comparison. `ok` is False when OpenCV or the models are missing; then every verdict is
    'not compared' and the contact sheet asks for an eye check."""

    def __init__(self, models=MODELS):
        self.ok = False
        try:
            import cv2
            det, rec = Path(models) / DETECTOR, Path(models) / RECOGNISER
            if det.exists() and rec.exists():
                self.cv2 = cv2
                self.det = cv2.FaceDetectorYN.create(str(det), "", (320, 320), 0.6, 0.3, 5000)
                self.rec = cv2.FaceRecognizerSF.create(str(rec), "")
                self.ok = True
        except Exception:
            self.ok = False

    def features(self, path, max_side=1800):
        import numpy as np
        from PIL import Image
        im = Image.open(path)
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
            im = Image.alpha_composite(bg, im)
        im = im.convert("RGB")
        if max(im.size) > max_side:
            s = max_side / max(im.size)
            im = im.resize((round(im.width * s), round(im.height * s)))
        arr = self.cv2.cvtColor(np.array(im), self.cv2.COLOR_RGB2BGR)
        self.det.setInputSize((arr.shape[1], arr.shape[0]))
        _, faces = self.det.detect(arr)
        if faces is None:
            return []
        return [self.rec.feature(self.rec.alignCrop(arr, f)) for f in faces]

    def verdict(self, photo, reference, threshold=0.45):
        """('match' | 'no match' | 'no face' | 'no reference' | 'not compared', best cosine or None)"""
        if not self.ok:
            return "not compared", None
        if not reference or not Path(reference).exists():
            return "no reference", None
        ref = self.features(reference)
        if not ref:
            return "no reference", None
        got = self.features(photo)
        if not got:
            return "no face", None
        best = max(float(self.rec.match(ref[0], g, self.cv2.FaceRecognizerSF_FR_COSINE)) for g in got)
        return ("match" if best >= threshold else "no match"), round(best, 3)


def reference_for(root, slug):
    for p in (root / f"assets/img/ufc/{slug}-portrait.webp", root / f"assets/img/ufc/{slug}-card.webp",
              root / f"assets/img/cutouts-std/ufc/{slug}.webp", root / f"assets/img/ufc-cutouts/{slug}.webp"):
        if p.exists():
            return p
    return None


# ---------- main work ----------
def credit_for(url):
    return "UFC / Getty Images" if "getty" in (url or "").lower() else "UFC"


def contact_sheet(tiles, out, title):
    from PIL import Image, ImageDraw, ImageFont
    if not tiles:
        return
    W, H, cols = 360, 300, 4
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * W, 50 + rows * H), (238, 238, 238))
    d = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 14)
        bold = ImageFont.truetype("DejaVuSans-Bold.ttf", 18)
    except OSError:
        font = bold = ImageFont.load_default()
    d.text((10, 14), title, fill=(20, 20, 20), font=bold)
    for i, (path, label, flag) in enumerate(tiles):
        x, y = (i % cols) * W, 50 + (i // cols) * H
        im = Image.open(path).convert("RGBA")
        im.thumbnail((W - 16, H - 60))
        bg = Image.new("RGBA", im.size, (200, 200, 200, 255))
        sheet.paste(Image.alpha_composite(bg, im).convert("RGB"), (x + 8 + (W - 16 - im.width) // 2, y + 6))
        colour = {"ok": (20, 110, 40), "eye": (180, 110, 0), "held": (190, 20, 20)}[flag]
        for j, line in enumerate(label.split("\n")[:3]):
            d.text((x + 8, y + H - 52 + j * 16), line, fill=colour if j == 0 else (40, 40, 40), font=font)
    sheet.save(out, quality=82)


def process(root, run, faces=None, today=None):
    today = today or date.today().isoformat()
    cut = load("build_ufc_cutouts", "scripts/build-ufc-cutouts.py")
    mac = load("befn_action_photos", "scripts/mac/befn-action-photos.py")
    wanted_mod = load("action_photos_wanted", "scripts/action-photos-wanted.py")
    from PIL import Image
    import numpy as np

    intake = root / "qa/action-intake" / run
    rows = list(csv.DictReader((intake / "intake.csv").open(encoding="utf-8")))
    faces = faces or Faces()
    act_path, full_path = root / "data/ufc-action-photo-register.json", root / "data/fullbody-cutout-register.json"
    act_reg = read_json(act_path)
    full_reg = read_json(full_path)
    act, full = act_reg.setdefault("photos", {}), full_reg.setdefault("cutouts", {})
    live_sha = {v.get("sha256"): k for k, v in act.items() if v.get("sha256")}
    for k, v in full.items():
        s = (v.get("source") or "").rsplit("sha256 ", 1)
        if len(s) == 2:
            live_sha[s[1].rstrip(")")] = k
    cohort = wanted_mod.cohort(root, today)
    skips_doc = read_json(root / "qa/action-photos/skips.json", {"skips": {}})
    review = root / "qa/action-photos/reviews" / run
    review.mkdir(parents=True, exist_ok=True)
    act_dir, full_dir = root / "assets/img/action", root / "assets/img/fullbody-cutouts"
    act_dir.mkdir(parents=True, exist_ok=True)
    full_dir.mkdir(parents=True, exist_ok=True)

    results, tiles = [], []
    for r in rows:
        slug, kind, name = r["slug"], r["kind"], r.get("name") or r["slug"]
        if kind == "none":
            days = UPCOMING_SKIP_DAYS if str((cohort.get(slug) or {}).get("rank_or_belt", "")).startswith("upcoming") else SKIP_DAYS
            kinds = [k for k in (r.get("note") or "").rsplit("(wanted ", 1)[-1].rstrip(")").split("+") if k in ("action", "fullbody")]
            skips_doc["skips"][slug] = {"kinds": kinds or ["action", "fullbody"],
                                        "reason": f"{today} automated run: {(r.get('note') or '').split(' (wanted')[0]}",
                                        "until": (date.fromisoformat(today) + timedelta(days=days)).isoformat()}
            results.append({"slug": slug, "name": name, "kind": "-", "status": "nothing on UFC.com", "why": r.get("note", "")})
            continue
        f = intake / r["file"]
        why = []
        if slug not in cohort:
            why.append("not on the UFC roster or the Fighters hub")
        if not f.exists() or sha(f) != r.get("sha256"):
            why.append("file missing or sha256 differs from the Mac's record")
        if not mac.names_fighter(r.get("imageUrl", ""), slug, name) and "full_body" not in (r.get("imageUrl") or "").lower():
            why.append("UFC's file name does not name the fighter, or is event art")
        if r.get("sha256") in live_sha and live_sha[r.get("sha256")] != slug:
            why.append(f"same file as {live_sha[r['sha256']]}'s live photo")
        if (kind == "action" and wanted_mod.has_action(root, act, slug)) or \
                (kind == "fullbody" and wanted_mod.has_fullbody(root, full, slug)):
            why.append("already has one (left as it is)")
        face, score = ("not compared", None)
        if not why:
            face, score = faces.verdict(f, reference_for(root, slug), FACE_MATCH.get(kind, 0.45))
            if face == "no match" and kind == "fullbody":
                why.append(f"face does not match the BEFN headshot (cosine {score})")
        if not why and kind == "fullbody":
            arr = np.array(Image.open(f).convert("RGBA"))
            ok, reason, cleaned = cut.judge_fullbody(arr[:, :, 3])
            if not ok:
                why.append(f"full-body check: {reason}")
            else:
                arr[:, :, 3] = cleaned
                out = full_dir / f"{slug}.webp"
                cut.frame_fullbody(Image.fromarray(arr)).save(out, quality=88, method=6)
                full[slug] = {"attestation": ATTESTATION, "credit": "UFC", "name": name, "ok": True,
                              "reason": f"UFC.com studio full-body PNG, already transparent; {reason}",
                              "source": f"UFC.com athlete page full-body PNG: {r['imageUrl']} (sha256 {r['sha256']})",
                              "sourcePage": r.get("sourcePage", ""), "fetchedAt": r.get("fetchedAt", ""),
                              "identity": f"file name names the fighter; face {face}" + (f" ({score})" if score is not None else ""),
                              "sport": "ufc"}
        if not why and kind == "action":
            im = Image.open(f).convert("RGB")
            if im.width < mac.MIN_ACTION_W or im.width <= im.height * 1.15:
                why.append(f"not a wide landscape photo ({im.width}x{im.height})")
            else:
                for w, suf in ((1600, ""), (800, "-sm")):
                    c = im.copy()
                    if c.width > w:
                        c = c.resize((w, round(c.height * w / c.width)), Image.LANCZOS)
                    c.save(act_dir / f"{slug}{suf}.webp", quality=80, method=6)
                act[slug] = {"name": name, "file": f"assets/img/action/{slug}.webp",
                             "fileSm": f"assets/img/action/{slug}-sm.webp", "sourceWidth": im.width,
                             "sourceHeight": im.height, "sourcePage": r.get("sourcePage", ""),
                             "imageUrl": r.get("imageUrl", ""), "sha256": r["sha256"], "credit": credit_for(r.get("imageUrl")),
                             "fetchedAt": r.get("fetchedAt", ""),
                             "identity": f"file name names the fighter; face {face}" + (f" ({score})" if score is not None else ""),
                             "attestation": ATTESTATION}
        status = "held back" if why else ("kept" if face == "match" else "kept, check by eye")
        results.append({"slug": slug, "name": name, "kind": kind, "status": status, "face": face, "score": score,
                        "why": "; ".join(why), "imageUrl": r.get("imageUrl", "")})
        if f.exists():
            flag = "held" if why else ("ok" if face == "match" else "eye")
            tile = review / f"_t-{slug}-{kind}.jpg"
            src = full_dir / f"{slug}.webp" if (kind == "fullbody" and not why) else f
            im = Image.open(src).convert("RGBA")
            im.thumbnail((700, 700))
            bg = Image.new("RGBA", im.size, (200, 200, 200, 255))
            Image.alpha_composite(bg, im).convert("RGB").save(tile, quality=85)
            tiles.append((tile, f"{status.upper()} · {kind}\n{name}\nface: {face}" + (f" {score}" if score is not None else ""), flag))

    act_reg["photos"] = dict(sorted(act.items()))
    act_reg["asOf"] = today
    full_reg["cutouts"] = dict(sorted(full.items()))
    write_json(act_path, act_reg)
    write_json(full_path, full_reg)
    skips_doc["skips"] = dict(sorted(skips_doc["skips"].items()))
    write_json(root / "qa/action-photos/skips.json", skips_doc)
    order = {"held back": 0, "kept, check by eye": 1, "kept": 2}
    tiles.sort(key=lambda t: {"held": 0, "eye": 1, "ok": 2}[t[2]])
    contact_sheet(tiles, review / "contact.jpg", f"Action photo intake {run}: red held back, amber check by eye, green face matched")
    for t in tiles:
        t[0].unlink()
    shutil.copy(intake / "intake.csv", review / "intake.csv")
    write_json(review / "results.json", results)
    summary = summarise(run, results, faces.ok)
    (review / "summary.md").write_text(summary, encoding="utf-8")
    shutil.rmtree(intake)
    return results, summary


def summarise(run, results, faces_ok):
    kept = [r for r in results if r["status"].startswith("kept")]
    held = [r for r in results if r["status"] == "held back"]
    none = [r for r in results if r["status"] == "nothing on UFC.com"]
    lines = [f"**{len(kept)} kept** ({sum(1 for r in kept if r['kind'] == 'action')} action, "
             f"{sum(1 for r in kept if r['kind'] == 'fullbody')} full body), {len(held)} held back, "
             f"{len(none)} fighters with nothing on UFC.com (skipped for {SKIP_DAYS} days).", ""]
    if not faces_ok:
        lines += ["Face comparison did not run (OpenCV or its models missing): check every photo by eye.", ""]
    if kept:
        lines += ["| Fighter | Kind | Identity | Source |", "|---|---|---|---|"]
        lines += [f"| {r['name']} | {r['kind']} | {r['face']}{' ' + str(r['score']) if r['score'] is not None else ''}"
                  f"{' · **check by eye**' if r['status'] != 'kept' else ''} | [file]({r['imageUrl']}) |" for r in kept]
        lines.append("")
    if held:
        lines += ["Held back (not added):", ""] + [f"- {r['name']} ({r['kind']}): {r['why']}" for r in held] + [""]
    if none:
        lines += ["Nothing usable on UFC.com:", ""] + [f"- {r['name']}: {r['why']}" for r in none] + [""]
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("run", help="the folder name under qa/action-intake/")
    ap.add_argument("--root", default=str(ROOT))
    a = ap.parse_args(argv)
    results, summary = process(Path(a.root), a.run)
    print(summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
