import importlib.util, io, json, contextlib, tempfile, unittest, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cbx", ROOT / "scripts" / "compubox_punch_stats.py")
cbx = importlib.util.module_from_spec(spec); spec.loader.exec_module(cbx)
REG = cbx.read_register(cbx.REGISTER)


class CompuBoxPunchStats(unittest.TestCase):
    def test_every_saved_report_passes_checks(self):
        self.assertGreaterEqual(len(REG), 15)
        for rid, text in REG.items():
            self.assertEqual(len(cbx.parse(rid, text)["corners"]), 2)
        b = cbx.parse("17063", REG["17063"])
        self.assertEqual(b["stats"]["BENAVIDEZ"]["final"]["total"], {"landed": 47, "bodyLanded": 18, "thrown": 134})

    def test_tampered_round_is_refused(self):
        with self.assertRaises(ValueError):
            cbx.parse("17063", REG["17063"].replace("BENAVIDEZ|9/38", "BENAVIDEZ|10/38", 1))

    def test_two_word_corner_in_final_report(self):
        b = cbx.parse("17066", REG["17066"])
        self.assertEqual(b["stats"]["VALENZUELA JR"]["final"]["total"]["landed"], 94)

    def test_pdf_text_extraction(self):
        content = b"BT [(DAVID X TKO 3 Y Z)] TJ ET BT (Total \\(Body Landed\\)) Tj ET"
        z = zlib.compress(content)
        pdf = b"%PDF-1.7\n1 0 obj\n<< /Length " + str(len(z)).encode() + b" /Filter /FlateDecode >>\nstream\n" + z + b"\nendstream\n"
        self.assertEqual(cbx.pdf_strings(pdf), ["DAVID X TKO 3 Y Z", "Total (Body Landed)"])

    def test_committed_files_match_register(self):
        results = json.loads(cbx.RESULTS.read_text(encoding="utf-8"))["results"]
        with tempfile.TemporaryDirectory() as d:
            files, refused, _ = cbx.build(REG, Path(d), results)
            self.assertEqual(refused, [])
            built = sorted(p.name for p in Path(d).glob("*.json"))
            self.assertEqual(built, sorted(p.name for p in (ROOT / "data/boxing/punch-stats").glob("*.json")))
            for name in built:
                self.assertEqual(json.loads((Path(d) / name).read_text()), json.loads((ROOT / "data/boxing/punch-stats" / name).read_text()), name)


if __name__ == "__main__":
    unittest.main()
