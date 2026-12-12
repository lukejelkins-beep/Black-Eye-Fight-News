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

    def test_two_digit_years_before_2000(self):
        b = cbx.parse("bs:aaron-pryor-vs-alexis-arguello-compubox", REG["bs:aaron-pryor-vs-alexis-arguello-compubox"])
        self.assertEqual(b["date"], "1982-11-12")

    def test_names_keep_mc_capital(self):
        self.assertEqual(cbx.nice_name("AARON MCKENNA"), "Aaron McKenna")
        self.assertEqual(cbx.nice_name("JOHN RYDER II"), "John Ryder II")

    def test_dev_site_career_parser(self):
        spec2 = importlib.util.spec_from_file_location("dev", ROOT / "scripts" / "compubox_dev_career.py")
        dev = importlib.util.module_from_spec(spec2); spec2.loader.exec_module(dev)
        home = ('<a href="https://dev.compuboxdata.com/reports/79">CURRENT LB FOR LB (as of 1-2-25)</a>'
                '<h3>Categorical Leaders</h3><div>PLUS MINUS</div><div>+/-</div><div>NAOYA INOUE</div><div>13.1</div>'
                '<div>SAUL ALVAREZ</div><div>12.3</div>')
        report = ('<table><tr><th>Fighter</th><th>+/-</th><th>Punches Lnd/Rd</th></tr>'
                  '<tr><td>NAOYA INOUE(16)</td><td>+13.1</td><td>16.7</td></tr></table>')
        d = dev.build(home, {"79": report}, {"naoya inoue": "naoya-inoue"})
        self.assertEqual(d["reports"][0]["asOf"], "1-2-25")
        self.assertEqual(d["bySlug"]["naoya-inoue"]["reports"][0]["fightsCounted"], 16)
        self.assertEqual(d["bySlug"]["naoya-inoue"]["reports"][0]["landedPerRound"], 16.7)
        self.assertEqual(d["leaders"][0]["rows"][1]["slug"], "canelo-alvarez")
        self.assertEqual(d["bySlug"]["canelo-alvarez"]["leaderRanks"][0]["rank"], 2)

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
