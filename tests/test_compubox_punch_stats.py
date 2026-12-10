import importlib.util, json, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cbx", ROOT / "scripts" / "compubox_punch_stats.py")
cbx = importlib.util.module_from_spec(spec); spec.loader.exec_module(cbx)
FIXTURE = ROOT / "tests" / "fixtures" / "compubox" / "pilot-2026-12-10.tsv"


def rows():
    return [l.split("\t", 1) for l in FIXTURE.read_text(encoding="utf-8").splitlines()]


class CompuBoxPunchStats(unittest.TestCase):
    def test_pilot_parses_and_totals_agree(self):
        for rid, text in rows():
            bout = cbx.parse(rid, text)
            self.assertEqual(len(bout["corners"]), 2)
        b = cbx.parse(*rows()[3])
        self.assertEqual(b["stats"]["BENAVIDEZ"]["final"]["total"], {"landed": 47, "bodyLanded": 18, "thrown": 134})

    def test_tampered_round_is_refused(self):
        rid, text = rows()[3]
        with self.assertRaises(ValueError):
            cbx.parse(rid, text.replace("BENAVIDEZ|9/38", "BENAVIDEZ|10/38", 1))

    def test_committed_files_match_fixture(self):
        with tempfile.TemporaryDirectory() as d:
            import sys, io, contextlib
            sys.argv = ["x", str(FIXTURE), "--out", d]
            with contextlib.redirect_stdout(io.StringIO()):
                cbx.main()
            for p in Path(d).glob("*.json"):
                self.assertEqual(json.loads(p.read_text()), json.loads((ROOT / "data/boxing/punch-stats" / p.name).read_text()), p.name)


if __name__ == "__main__":
    unittest.main()
