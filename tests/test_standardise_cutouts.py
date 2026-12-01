"""Offline tests for scripts/standardise-cutouts.py (owner decision 7, 2026-12-01: one crop, head size and chest fade).

Builds synthetic RGBA cut-outs (an ellipse head on a shoulder block) in a temporary copy of the data layout and checks
the measured head lands at the standard size and place, the chest fade, the soft/small flags, the register's
provenance (source, SHA-256, scale, credit and rights copied from the source register) and the incremental rerun.
Run: python3 -m unittest tests/test_standardise_cutouts.py
"""
import hashlib
import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

REPO = Path(__file__).resolve().parents[1]


def load(root):
    spec = importlib.util.spec_from_file_location("t_standardise", root / "scripts/standardise-cutouts.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def figure(head_w, top=20, w=400, h=500):
    """A 400x500 cut-out: a rounded head head_w wide from `top`, a neck and shoulders to the bottom edge."""
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx = w / 2
    head_h = head_w * 1.3
    d.rounded_rectangle((cx - head_w / 2, top, cx + head_w / 2, top + head_h), radius=12, fill=(200, 150, 120, 255))
    d.rectangle((cx - head_w * 0.25, top + head_h - 5, cx + head_w * 0.25, top + head_h + 30), fill=(200, 150, 120, 255))
    d.rectangle((0, top + head_h + 30, w - 1, h - 1), fill=(190, 140, 110, 255))
    return im


class StandardiseTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "scripts").mkdir()
        shutil.copy(REPO / "scripts/standardise-cutouts.py", self.root / "scripts")
        self.mod = load(self.root)
        for d in ("ufc-cutouts", "boxing-cutouts", "mma-cutouts", "ufc-champions/cutout"):
            (self.root / "assets/img" / d).mkdir(parents=True)
        (self.root / "data").mkdir()
        figure(180).save(self.root / "assets/img/ufc-cutouts/good-one.webp", lossless=True)
        figure(100).save(self.root / "assets/img/ufc-cutouts/small-head.webp", lossless=True)  # 200/101 = 1.98x: soft
        figure(300, top=10).save(self.root / "assets/img/ufc-cutouts/face-fills.webp", lossless=True)  # 0.67x: small
        figure(190).save(self.root / "assets/img/boxing-cutouts/boxer-one.webp", lossless=True)
        self.write("data/ufc-cutout-register.json", {"version": 1, "cutouts": {
            "good-one": {"ok": True, "reason": "x"}, "small-head": {"ok": True, "reason": "x"},
            "face-fills": {"ok": True, "reason": "x"}, "dropped": {"ok": False, "reason": "soft halo"}}})
        self.write("data/ufc-image-register.json", {"images": [
            {"id": "good-one", "credit": "ESPN", "rights": "owner-cleared"},
            {"id": "small-head", "credit": "UFC", "rights": "owner-supplied"}]})
        self.write("data/boxing-cutout-register.json", {"version": 1, "cutouts": {
            "boxer-one": {"ok": True, "credit": "Matchroom Boxing", "rights": "promoter-press-kit", "reason": "x"}}})
        self.write("data/mma-cutout-register.json", {"version": 1, "cutouts": {}})
        self.write("data/ufc-champion-photo-register.json", {"photos": []})

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, rel, obj):
        (self.root / rel).write_text(json.dumps(obj), encoding="utf-8")

    def run_all(self, **kw):
        return self.mod.run(["ufc", "boxing", "mma", "champion"], root=self.root, log=lambda *_: None, **kw)

    def test_head_lands_at_standard_size_and_place(self):
        canvas, info = self.mod.standardise(figure(180))
        self.assertAlmostEqual(info["scale"], 200 / 181, places=2)
        a = np.array(canvas)[:, :, 3]
        top, head_w, cx, _ = self.mod.measure(a)
        self.assertLessEqual(abs(top - self.mod.TOP), 1)
        self.assertLessEqual(abs(head_w - self.mod.HEAD_W), 4)
        self.assertLessEqual(abs(cx - self.mod.W / 2), 2)
        self.assertEqual(canvas.size, (self.mod.W, self.mod.H))

    def test_chest_fade_is_the_same_for_everyone(self):
        canvas, _ = self.mod.standardise(figure(170))
        a = np.array(canvas)[:, :, 3]
        mid = self.mod.W // 2
        start = int(self.mod.H * (1 - self.mod.FADE))
        self.assertEqual(a[start - 5, mid], 255)
        self.assertLess(a[start + 60, mid], 150)
        self.assertEqual(a[self.mod.H - 1, mid], 0)

    def test_soft_and_small_are_not_written(self):
        self.assertEqual(self.mod.standardise(figure(100))[1]["flags"], ["soft"])
        self.assertIsNone(self.mod.standardise(figure(100))[0])
        self.assertEqual(self.mod.standardise(figure(300, top=10))[1]["flags"], ["small"])

    def test_register_index_and_files(self):
        reg, written = self.run_all()
        ufc = reg["sets"]["ufc"]
        self.assertEqual(set(ufc), {"good-one", "small-head", "face-fills"})  # ok=false rows are never read
        good = ufc["good-one"]
        src = self.root / "assets/img/ufc-cutouts/good-one.webp"
        self.assertEqual(good["sha256"], hashlib.sha256(src.read_bytes()).hexdigest())
        self.assertEqual(good["source"], "assets/img/ufc-cutouts/good-one.webp")
        self.assertEqual((good["credit"], good["rights"]), ("ESPN", "owner-cleared"))
        self.assertTrue(good["use"])
        self.assertFalse(good["soft"])
        self.assertTrue(ufc["small-head"]["soft"])
        self.assertFalse(ufc["small-head"]["use"])
        self.assertEqual((ufc["small-head"]["credit"], ufc["small-head"]["rights"]), ("UFC", "owner-supplied"))
        self.assertEqual(reg["sets"]["boxing"]["boxer-one"]["credit"], "Matchroom Boxing")
        out = self.root / "assets/img/cutouts-std"
        self.assertEqual(Image.open(out / "ufc/good-one.webp").size, (400, 500))
        self.assertEqual(Image.open(out / "ufc/good-one-sm.webp").size, (192, 240))
        self.assertFalse((out / "ufc/small-head.webp").exists())
        index = json.loads((self.root / "data/cutout-standard-index.json").read_text())
        self.assertEqual(index["ufc"], ["good-one"])
        self.assertEqual(index["boxing"], ["boxer-one"])
        self.assertEqual(index["champion"], [])
        self.assertEqual(len(written), 2)

    def test_rerun_is_incremental_and_follows_the_source_register(self):
        self.run_all()
        _, written = self.run_all()
        self.assertEqual(written, [])
        figure(185).save(self.root / "assets/img/ufc-cutouts/good-one.webp", lossless=True)
        _, written = self.run_all()
        self.assertEqual([(s, k) for s, k, _ in written], [("ufc", "good-one")])
        # A cut-out dropped by eye later loses its standard copy too.
        self.write("data/ufc-cutout-register.json", {"version": 1, "cutouts": {"good-one": {"ok": False, "reason": "dropped by eye: x"}}})
        reg, _ = self.run_all()
        self.assertNotIn("good-one", reg["sets"]["ufc"])
        self.assertFalse((self.root / "assets/img/cutouts-std/ufc/good-one.webp").exists())
        self.assertFalse((self.root / "assets/img/cutouts-std/ufc/good-one-sm.webp").exists())

    def test_by_eye_drops_a_cut_out_within_the_limit(self):
        self.run_all()
        self.mod.BY_EYE["ufc/good-one"] = "too soft"
        reg, _ = self.run_all()
        row = reg["sets"]["ufc"]["good-one"]
        self.assertFalse(row["use"])
        self.assertIn("eye", row["flags"])
        self.assertFalse((self.root / "assets/img/cutouts-std/ufc/good-one.webp").exists())
        self.assertNotIn("good-one", json.loads((self.root / "data/cutout-standard-index.json").read_text())["ufc"])

    def test_a_kept_champion_is_written_even_when_soft(self):
        self.mod.KEEP["ufc/small-head"] = "current champion"
        reg, _ = self.run_all()
        row = reg["sets"]["ufc"]["small-head"]
        self.assertTrue(row["use"])
        self.assertIn("kept", row["flags"])
        self.assertTrue((self.root / "assets/img/cutouts-std/ufc/small-head.webp").exists())

    def test_current_champions_listed_in_keep(self):
        self.assertIn("ufc/natalia-silva", self.mod.KEEP)
        self.assertNotIn("ufc/natalia-silva", self.mod.BY_EYE)
        for k in ("champion/islam-makhachev", "champion/alexander-volkanovski"):
            self.assertIn(k, self.mod.KEEP)

    def test_limit_is_the_owners_1_6x(self):
        self.assertEqual(self.mod.MAX_SCALE, 1.6)
        self.assertIsNotNone(self.mod.standardise(figure(130))[0])  # 200/131 = 1.53x: used since 1 Dec 2026

    def test_real_register_is_consistent(self):
        """The committed register and index agree with each other and with the files on disk."""
        reg = json.loads((REPO / "data/cutout-standard-register.json").read_text())
        index = json.loads((REPO / "data/cutout-standard-index.json").read_text())
        for sport, rows in reg["sets"].items():
            used = sorted(k for k, r in rows.items() if r.get("use"))
            self.assertEqual(index[sport], used, sport)
            for k, r in rows.items():
                self.assertEqual(r["soft"], "soft" in r["flags"])
                if r["use"]:
                    if "kept" not in r["flags"]:  # current champions are kept even when soft (owner, 1 Dec 2026)
                        self.assertLessEqual(r["scale"], self.mod.MAX_SCALE)
                    else:
                        self.assertIn(f"{sport}/{k}", self.mod.KEEP)
                    for f in r["files"]:
                        self.assertTrue((REPO / f).exists(), f)


if __name__ == "__main__":
    unittest.main()
