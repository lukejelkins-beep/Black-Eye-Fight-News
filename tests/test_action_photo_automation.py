"""Offline tests for the automated action and full-body photo pipeline (8 Dec 2026):
scripts/action-photos-wanted.py, scripts/mac/befn-action-photos.py and scripts/import-action-photos.py."""
import csv
import hashlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load(name, rel):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


wanted = load("action_photos_wanted", "scripts/action-photos-wanted.py")
mac = load("befn_action_photos", "scripts/mac/befn-action-photos.py")
imp = load("import_action_photos", "scripts/import-action-photos.py")


def jpeg(w, h, colour=(120, 30, 30)):
    from PIL import Image
    b = io.BytesIO()
    Image.new("RGB", (w, h), colour).save(b, "JPEG")
    return b.getvalue()


def fullbody_png(w=300, h=1200):
    from PIL import Image, ImageDraw
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(im).rectangle((w // 3, 20, 2 * w // 3, h - 20), fill=(90, 60, 50, 255))
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


def make_root(tmp):
    root = Path(tmp)
    (root / "data/ufc-stats/fighters").mkdir(parents=True)
    for slug, name, rank, champ in (("ann-champ", "Ann Champ", "", "True"), ("bo-ranked", "Bo Ranked", "4", "False"),
                                    ("cy-new", "Cy Newman", "", "False"), ("di-done", "Di Done", "", "False")):
        (root / f"data/ufc-stats/fighters/{slug}.json").write_text(json.dumps(
            {"slug": slug, "name": name, "division": "Flyweight", "officialRank": rank, "champion": champ}))
    (root / "data/ufc-prospect-profiles.json").write_text(json.dumps({"fighters": {
        "ed-hub": {"name": "Ed Hub", "division": "Lightweight", "category": "Prospect",
                   "source": "https://www.ufc.com/athlete/hub-ed"}}}))
    (root / "data/ufc-action-photo-register.json").write_text(json.dumps({"photos": {
        "ann-champ": {"name": "Ann Champ", "sha256": "aaa"}, "di-done": {"name": "Di Done", "sha256": "ddd"}}}))
    (root / "data/fullbody-cutout-register.json").write_text(json.dumps({"cutouts": {
        "di-done": {"ok": True, "source": "x (sha256 eee)"}, "bo-ranked": {"ok": False}}}))
    for rel in ("assets/img/action/ann-champ.webp", "assets/img/action/di-done.webp", "assets/img/fullbody-cutouts/di-done.webp"):
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_bytes(b"x")
    (root / "qa/action-photos").mkdir(parents=True)
    (root / "qa/action-photos/skips.json").write_text(json.dumps({"skips": {
        "cy-new": {"kinds": ["action"], "reason": "nothing", "until": "2026-12-31"}}}))
    return root


class Wanted(unittest.TestCase):
    def test_lists_needs_priorities_skips_and_hub_pages(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            rows, skipped = wanted.compute(root, "2026-12-08")
            by = {r["slug"]: r for r in rows}
            self.assertNotIn("di-done", by)
            self.assertEqual(by["ann-champ"]["needs"], "fullbody")
            self.assertEqual(by["ann-champ"]["rank_or_belt"], "C")
            self.assertEqual(by["bo-ranked"]["needs"], "action+fullbody")  # a refused cut-out is not a cut-out
            self.assertEqual(by["cy-new"]["needs"], "fullbody")  # action skipped until 31 Dec
            self.assertEqual(by["ed-hub"]["priority"], 2)
            self.assertEqual(by["ed-hub"]["ufc_page"], "https://www.ufc.com/athlete/hub-ed")
            self.assertEqual([r["priority"] for r in rows], sorted(r["priority"] for r in rows))
            (root / "assets/img/fullbody-cutouts/di-done.webp").write_bytes(b"")  # a 0-byte file is no photo
            self.assertEqual({r["slug"]: r for r in wanted.compute(root, "2026-12-08")[0]}["di-done"]["needs"], "fullbody")
            rows, _ = wanted.compute(root, "2027-01-01")  # the skip has run out
            self.assertEqual({r["slug"]: r for r in rows}["cy-new"]["needs"], "action+fullbody")
            wanted.write(root, rows, skipped, "2027-01-01")
            with (root / "qa/action-photos/wanted.csv").open() as fh:
                self.assertTrue(list(csv.DictReader(fh)))

    def test_upcoming_cards_add_newcomers_first_and_skip_them_a_week(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            (root / "data/ufc-stats/names.json").write_text(json.dumps({"names": {"cynewman": "cy-new"}}))
            (root / "data/upcoming-cards.json").write_text(json.dumps({"events": [
                {"promotion": "UFC", "date": "2026-12-12", "bouts": [
                    {"division": "Flyweight", "fighters": ["Cy Newman", "Zé Débutant"]}]},
                {"promotion": "UFC", "date": "2026-11-01", "bouts": [{"fighters": ["Old Card"]}]},
                {"promotion": "PFL", "date": "2026-12-20", "bouts": [{"fighters": ["Pfl Guy"]}]}]}))
            rows, _ = wanted.compute(root, "2026-12-08")
            by = {r["slug"]: r for r in rows}
            self.assertEqual(by["ze-debutant"]["priority"], 1)
            self.assertEqual(by["ze-debutant"]["rank_or_belt"], "upcoming 2026-12-12")
            self.assertEqual(by["cy-new"]["priority"], 1)  # roster fighter on the card moves up
            self.assertNotIn("old-card", by)
            self.assertNotIn("pfl-guy", by)
            intake = root / "qa/action-intake/r3"
            intake.mkdir(parents=True)
            with (intake / "intake.csv").open("w", newline="") as fh:
                w = csv.DictWriter(fh, fieldnames=mac.INTAKE_FIELDS)
                w.writeheader()
                w.writerow({"slug": "ze-debutant", "name": "Zé Débutant", "kind": "none", "note": "no UFC.com page (wanted action+fullbody)"})
            imp.process(root, "r3", faces=FakeFaces({}), today="2026-12-08")
            skips = json.loads((root / "qa/action-photos/skips.json").read_text())["skips"]
            self.assertEqual(skips["ze-debutant"]["until"], "2026-12-15")


class MacRunner(unittest.TestCase):
    def test_file_name_rule(self):
        self.assertTrue(mac.names_fighter("https://www.ufc.com/images/2026-10/hero-pico_GettyImages-1.jpg", "aaron-pico", "Aaron Pico"))
        self.assertFalse(mac.names_fighter("https://www.ufc.com/images/x/ufc-333-preview-pico.jpg", "aaron-pico", "Aaron Pico"))
        self.assertFalse(mac.names_fighter("https://www.ufc.com/images/x/volkanovski-hero.jpg", "aaron-pico", "Aaron Pico"))
        self.assertFalse(mac.names_fighter("https://www.ufc.com/images/x/pico-podcast-still.jpg", "aaron-pico", "Aaron Pico"))
        self.assertFalse(mac.names_fighter("https://www.ufc.com/images/x/ufc-vegas-121_pico-Post-Fight-thumb.jpg", "aaron-pico", "Aaron Pico"))

    def test_picks_largest_named_action_and_tall_png(self):
        imgs = {
            "https://www.ufc.com/images/a/pico-action-small.jpg": jpeg(1300, 800),
            "https://www.ufc.com/images/a/pico-action-big.jpg": jpeg(1920, 1080),
            "https://www.ufc.com/images/a/pico-portrait.jpg": jpeg(800, 1200),
            "https://www.ufc.com/images/a/volkanovski-big.jpg": jpeg(2400, 1300),
            "https://www.ufc.com/images/a/PICO_AARON_L_10-24.png": fullbody_png(),
        }
        page = "<html><h1>Aaron Pico</h1>" + "".join(f'<img src="{u}">' for u in imgs) + "</html>"

        def fetch(url):
            if url.startswith("https://www.ufc.com/athlete/"):
                return url, page.encode()
            if url in imgs:
                return url, imgs[url]
            raise OSError("404")

        row = {"slug": "aaron-pico", "fighter": "Aaron Pico", "ufc_page": ""}
        picks, src, note = mac.fetch_fighter(row, ["action", "fullbody"], fetch=fetch, sleep=lambda s: None)
        got = {k: u for k, b, u, w, h in picks}
        self.assertEqual(got["action"], "https://www.ufc.com/images/a/pico-action-big.jpg")
        self.assertEqual(got["fullbody"], "https://www.ufc.com/images/a/PICO_AARON_L_10-24.png")
        self.assertEqual(note, "")
        picks, src, note = mac.fetch_fighter(row, ["action"], fetch=lambda u: (_ for _ in ()).throw(OSError("403")),
                                             sleep=lambda s: None)
        self.assertEqual(picks, [])
        self.assertIn("403", note)

    def test_apostrophe_variant_and_search_fallback(self):
        pages = mac.page_variants({"slug": "sean-o-malley", "fighter": "Sean O'Malley", "ufc_page": ""})
        self.assertIn("https://www.ufc.com/athlete/sean-omalley", pages)
        img = jpeg(1920, 1080)

        def fetch(url):
            if "athletes/all?search=" in url:
                return url, b'<a href="/athlete/patricio-freire">x</a><a href="/athlete/john-doe">'
            if url == "https://www.ufc.com/athlete/patricio-freire":
                return url, b'<h1>Patricio Pitbull</h1><img src="https://www.ufc.com/images/a/pitbull-hero.jpg">'
            if url.endswith("pitbull-hero.jpg"):
                return url, img
            raise OSError("404")

        row = {"slug": "patricio-pitbull", "fighter": "Patricio Pitbull", "ufc_page": ""}
        picks, page, note = mac.fetch_fighter(row, ["action"], fetch=fetch, sleep=lambda s: None)
        self.assertEqual(page, "https://www.ufc.com/athlete/patricio-freire")
        self.assertEqual(len(picks), 1)


class FakeFaces:
    ok = True

    def __init__(self, verdicts):
        self.verdicts = verdicts

    def verdict(self, photo, reference, threshold=0.45):
        return self.verdicts.get(Path(photo).name, ("no face", None))


class Importer(unittest.TestCase):
    def test_checks_registers_and_removes_originals(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            run = "20261208-2300"
            intake = root / "qa/action-intake" / run
            intake.mkdir(parents=True)
            files = {"bo-ranked-action.jpg": jpeg(1920, 1080), "bo-ranked-fullbody.png": fullbody_png(),
                     "cy-new-fullbody.png": fullbody_png(), "ed-hub-action.jpg": jpeg(1600, 900, (1, 2, 3)),
                     "ann-champ-fullbody.png": fullbody_png(320, 1300)}
            for n, b in files.items():
                (intake / n).write_bytes(b)
            h = {n: hashlib.sha256(b).hexdigest() for n, b in files.items()}
            rows = [
                {"slug": "bo-ranked", "name": "Bo Ranked", "kind": "action", "file": "bo-ranked-action.jpg",
                 "imageUrl": "https://www.ufc.com/images/x/ranked-bo_GettyImages-9.jpg", "sourcePage": "https://www.ufc.com/athlete/bo-ranked",
                 "sha256": h["bo-ranked-action.jpg"]},
                {"slug": "bo-ranked", "name": "Bo Ranked", "kind": "fullbody", "file": "bo-ranked-fullbody.png",
                 "imageUrl": "https://www.ufc.com/images/x/RANKED_BO_L.png", "sourcePage": "p", "sha256": h["bo-ranked-fullbody.png"]},
                {"slug": "cy-new", "name": "Cy Newman", "kind": "fullbody", "file": "cy-new-fullbody.png",
                 "imageUrl": "https://www.ufc.com/images/x/NEWMAN_CY_L.png", "sourcePage": "p", "sha256": h["cy-new-fullbody.png"]},
                {"slug": "ed-hub", "name": "Ed Hub", "kind": "action", "file": "ed-hub-action.jpg",
                 "imageUrl": "https://www.ufc.com/images/x/someone-else-action.jpg", "sourcePage": "p", "sha256": h["ed-hub-action.jpg"]},
                {"slug": "ann-champ", "name": "Ann Champ", "kind": "fullbody", "file": "ann-champ-fullbody.png",
                 "imageUrl": "https://www.ufc.com/images/x/CHAMP_ANN_L.png", "sourcePage": "p", "sha256": h["ann-champ-fullbody.png"]},
                {"slug": "di-done", "name": "Di Done", "kind": "none", "file": "", "note": "no UFC.com page (wanted action)"},
            ]
            with (intake / "intake.csv").open("w", newline="") as fh:
                w = csv.DictWriter(fh, fieldnames=mac.INTAKE_FIELDS)
                w.writeheader()
                w.writerows(rows)
            faces = FakeFaces({"bo-ranked-action.jpg": ("match", 0.61), "bo-ranked-fullbody.png": ("no face", None),
                               "cy-new-fullbody.png": ("no match", 0.05), "ed-hub-action.jpg": ("match", 0.5), "bo-ranked-action-x": ("no match", 0.2),
                               "ann-champ-fullbody.png": ("match", 0.7)})
            results, summary = imp.process(root, run, faces=faces, today="2026-12-08")
            st = {(r["slug"], r["kind"]): r for r in results}
            self.assertEqual(st[("bo-ranked", "action")]["status"], "kept")
            self.assertEqual(st[("bo-ranked", "fullbody")]["status"], "kept, check by eye")
            self.assertEqual(st[("cy-new", "fullbody")]["status"], "held back")
            self.assertIn("face does not match", st[("cy-new", "fullbody")]["why"])
            self.assertEqual(st[("ed-hub", "action")]["status"], "held back")  # file name does not name Ed Hub
            self.assertEqual(st[("ann-champ", "fullbody")]["status"], "kept")
            act = json.loads((root / "data/ufc-action-photo-register.json").read_text())["photos"]
            self.assertEqual(act["bo-ranked"]["credit"], "UFC / Getty Images")
            self.assertEqual(act["bo-ranked"]["sha256"], h["bo-ranked-action.jpg"])
            self.assertEqual(act["bo-ranked"]["sourcePage"], "https://www.ufc.com/athlete/bo-ranked")
            self.assertNotIn("ed-hub", act)
            full = json.loads((root / "data/fullbody-cutout-register.json").read_text())["cutouts"]
            self.assertTrue(full["bo-ranked"]["ok"])
            self.assertIn(h["bo-ranked-fullbody.png"], full["bo-ranked"]["source"])
            self.assertNotIn("cy-new", full)
            self.assertTrue((root / "assets/img/action/bo-ranked.webp").exists())
            self.assertTrue((root / "assets/img/action/bo-ranked-sm.webp").exists())
            self.assertTrue((root / "assets/img/fullbody-cutouts/bo-ranked.webp").exists())
            self.assertFalse(intake.exists())  # originals never reach main
            review = root / "qa/action-photos/reviews" / run
            self.assertTrue((review / "contact.jpg").exists())
            skips = json.loads((root / "qa/action-photos/skips.json").read_text())["skips"]
            self.assertEqual(skips["di-done"]["kinds"], ["action"])
            self.assertEqual(skips["di-done"]["until"], "2027-01-07")
            self.assertIn("3 kept", summary)

    def test_copy_of_another_fighters_live_photo_is_held(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            b = jpeg(1920, 1080)
            reg = root / "data/ufc-action-photo-register.json"
            d = json.loads(reg.read_text())
            d["photos"]["di-done"]["sha256"] = hashlib.sha256(b).hexdigest()
            reg.write_text(json.dumps(d))
            run = "r1"
            intake = root / "qa/action-intake" / run
            intake.mkdir(parents=True)
            (intake / "bo.jpg").write_bytes(b)
            with (intake / "intake.csv").open("w", newline="") as fh:
                w = csv.DictWriter(fh, fieldnames=mac.INTAKE_FIELDS)
                w.writeheader()
                w.writerow({"slug": "bo-ranked", "name": "Bo Ranked", "kind": "action", "file": "bo.jpg",
                            "imageUrl": "https://www.ufc.com/images/ranked.jpg", "sha256": hashlib.sha256(b).hexdigest()})
            results, _ = imp.process(root, run, faces=FakeFaces({"bo.jpg": ("match", 0.9)}), today="2026-12-08")
            self.assertEqual(results[0]["status"], "held back")
            self.assertIn("di-done", results[0]["why"])

    def test_action_face_miss_is_kept_for_an_eye_check(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = make_root(tmp)
            b = jpeg(1920, 1080)
            intake = root / "qa/action-intake/r2"
            intake.mkdir(parents=True)
            (intake / "bo.jpg").write_bytes(b)
            with (intake / "intake.csv").open("w", newline="") as fh:
                w = csv.DictWriter(fh, fieldnames=mac.INTAKE_FIELDS)
                w.writeheader()
                w.writerow({"slug": "bo-ranked", "name": "Bo Ranked", "kind": "action", "file": "bo.jpg",
                            "imageUrl": "https://www.ufc.com/images/ranked.jpg", "sha256": hashlib.sha256(b).hexdigest()})
            results, summary = imp.process(root, "r2", faces=FakeFaces({"bo.jpg": ("no match", 0.2)}), today="2026-12-08")
            self.assertEqual(results[0]["status"], "kept, check by eye")
            self.assertIn("check by eye", summary)


if __name__ == "__main__":
    unittest.main()
