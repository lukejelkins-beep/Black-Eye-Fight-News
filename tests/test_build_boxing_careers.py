"""scripts/build-boxing-careers.py: Wikipedia record rows to BEFN career files, failing closed."""
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("bbc", Path(__file__).resolve().parents[1] / "scripts" / "build-boxing-careers.py")
bbc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bbc)

ROW = ["1", "Win", "1–0", "A B", "KO", "4 (8), 2:04", "2 Oct 2012", "Korakuen Hall, Tokyo, Japan", ""]


class Rows(unittest.TestCase):
    def test_reads_both_date_styles_and_rounds(self):
        b = bbc.bout_from_row(ROW)
        self.assertEqual((b["date"], b["round"], b["scheduledRounds"], b["time"]), ("2012-10-02", 4, 8, "2:04"))
        b = bbc.bout_from_row(["2", "Win", "2–0", "C D", "UD", "12", "Jan 31, 2026", "MSG", ""])
        self.assertEqual((b["date"], b["round"], b["scheduledRounds"], b["time"]), ("2026-01-31", 12, 12, None))
        self.assertEqual(bbc.bout_from_row(["3", "{{drawDraw", "2–0–1", "E", "SD|Split decision", "4", "1 Jan 2027", "", ""])["result"], "D")

    def test_unreadable_rows_fail(self):
        with self.assertRaises(bbc.CareerError):
            bbc.bout_from_row(["1", "Win", "1–0", "A", "KO", "four", "2 Oct 2012", "", ""])
        with self.assertRaises(bbc.CareerError):
            bbc.bout_from_row(["1", "Won?", "1–0", "A", "KO", "4", "2 Oct 2012", "", ""])

    def test_record_column_must_follow(self):
        a = bbc.bout_from_row(ROW)
        b = bbc.bout_from_row(["2", "Loss", "2–0", "X", "UD", "10", "3 Oct 2013", "", ""])
        with self.assertRaises(bbc.CareerError):
            bbc.check_progression([a, b])


class Titles(unittest.TestCase):
    def test_world_titles_only(self):
        t = bbc.title_events(["Retained WBC and WBO super bantamweight titles", "Won WBA (Super), IBF, and vacant The Ring super bantamweight titles"])
        self.assertEqual([x["kind"] for x in t], ["retained", "won"])
        self.assertEqual(t[1]["orgs"], ["WBA", "IBF", "The Ring"])
        self.assertEqual(bbc.title_events(["Won WBA (Regular) super middleweight title"]), [])
        self.assertEqual(bbc.title_events(["Won vacant WBC interim light heavyweight title"]), [])
        self.assertEqual(bbc.title_events(["Won vacant NABF Junior light heavyweight title"]), [])
        self.assertEqual(bbc.title_events(["Won WBO junior bantamweight title"])[0]["division"], "super flyweight")


class Certification(unittest.TestCase):
    def test_statuses(self):
        b = bbc.bout_from_row(ROW)
        self.assertEqual(bbc.official_match(b, None)["status"], "single-source")
        page = [{"name": "JBC", "url": "https://jbc.or.jp/x"}]
        self.assertEqual(bbc.official_match(b, {"pages": page})["status"], "official-unchecked")
        check = {"source": "JBC", "date": "2012-10-02", "opponent": "A B", "result": "W", "method": "KO", "round": 4, "time": "2:04"}
        ok = {"pages": page, "checked": True, "checks": [check]}
        self.assertEqual(bbc.official_match(b, ok)["status"], "certified")
        bad = bbc.official_match(b, {**ok, "checks": [{**check, "round": 5}]})
        self.assertEqual((bad["status"], bad["differs"]), ("conflict", [{"source": "JBC", "differs": ["round"]}]))

    def test_owner_tolerance(self):
        """Decision card, 10 Dec 2026: KO vs TKO wording, time and a one-day gap do not block; winner, finish and round do."""
        b = bbc.bout_from_row(ROW)
        page = [{"name": "WBA", "url": "https://www.wbaboxing.com/x"}]
        check = {"source": "WBA", "date": "2012-10-03", "opponent": "B", "result": "W", "method": "TKO", "round": 4, "time": "1:00"}
        c = bbc.official_match(b, {"pages": page, "checks": [check]})
        self.assertEqual(c["status"], "certified")
        self.assertEqual(len(c["notes"]), 3)
        for change in ({"method": "UD"}, {"result": "L"}, {"date": "2012-10-05"}, {"opponent": "Someone Else"}):
            self.assertEqual(bbc.official_match(b, {"pages": page, "checks": [{**check, **change}]})["status"], "conflict", change)


spec2 = importlib.util.spec_from_file_location("ror", Path(__file__).resolve().parents[1] / "scripts" / "read-official-results.py")
ror = importlib.util.module_from_spec(spec2)
spec2.loader.exec_module(ror)


class OwnerCorrections(unittest.TestCase):
    def test_correction_replaces_wikipedia_value(self):
        row = {"name": "A", "page": "https://en.wikipedia.org/wiki/A", "rows": [ROW]}
        c = bbc.build("a", row, {}, "2026-12-10", {"1": {"date": "2012-10-03", "from": "BoxRec"}})
        self.assertEqual((c["bouts"][0]["date"], c["bouts"][0]["correctedFrom"]), ("2012-10-03", "BoxRec"))


class BoxRecSource(unittest.TestCase):
    def test_boxrec_certifies_like_an_official_result(self):
        """Owner, 10 Dec 2026: "one count and use boxrec as a primary source"."""
        b = bbc.bout_from_row(ROW)
        page = [{"name": "BoxRec", "url": "https://boxrec.com/x"}]
        br = {"source": "BoxRec", "kind": "record-keeper", "date": "2012-10-02", "result": "W", "method": "KO", "round": 4}
        self.assertEqual(bbc.official_match(b, {"pages": page, "checks": [br]})["status"], "certified")
        self.assertEqual(bbc.official_match(b, {"pages": page, "checks": [{**br, "date": "2012-10-09"}]})["status"], "conflict")


class OfficialReader(unittest.TestCase):
    CAREER = {"name": "David Benavidez", "bouts": [
        {"no": 1, "date": "2025-02-01", "opponent": "David Morrell"},
        {"no": 2, "date": "2024-05-06", "opponent": "Luis Nery"}]}

    def reading(self, rows):
        return {"url": "https://www.wbaboxing.com/x?boxerID={id}", "retrieved": "2026-12-10",
                "boxers": {"david-benavidez": {"wbaId": 1, "rows": rows}}}

    def test_reads_methods_and_sides(self):
        self.assertEqual(ror.parse_method("TKO 8rd 0:45 min"), {"method": "TKO", "round": 8, "time": "0:45"})
        self.assertEqual(ror.parse_method("DRAW 12rd")["method"], None)
        self.assertEqual(ror.parse_method("8rd"), {"method": None, "round": 8, "time": None})
        with self.assertRaises(ror.ReadError):
            ror.parse_method("UD twelve")
        # Same first name as the opponent: the surname decides who is who.
        got = ror.read_wba(self.reading([["2025-02-01", "UD 12rd", "DAVID MORRELL JR", "DAVID BENAVIDEZ", 1],
                                         ["2024-05-07", "KO 6rd", "DAVID BENAVIDEZ", "LUIS NERY", 0]]),
                           {"david-benavidez": self.CAREER})["david-benavidez"]
        self.assertEqual((got["1"]["result"], got["1"]["opponent"]), ("W", "David Morrell Jr"))
        self.assertEqual(got["2"]["date"], "2024-05-07")

    def test_reads_ibf_result_lines(self):
        a, b = "Marlon Tapales", "Naoya Inoue"
        self.assertEqual(ror.parse_ibf("Inoue won 10RD TKO", a, b), (1, {"method": "TKO", "round": 10, "time": None}))
        self.assertEqual(ror.parse_ibf("INOUE WON KO RD 9", a, b)[1]["round"], 9)
        self.assertEqual(ror.parse_ibf("Inoue won 12-Round UD", a, b)[1], {"method": "UD", "round": 12, "time": None})
        self.assertEqual(ror.parse_ibf("Inoue won UD", a, b)[1]["round"], None)
        self.assertEqual(ror.parse_ibf("Stevenson won by TKO in round 9.", "Adonis Stevenson", "X")[0], 0)
        for bad in ("Inoue won", "Inoue won TKO KO RD 3", "Draw", "Someone won UD"):
            with self.assertRaises(ror.ReadError, msg=bad):
                ror.parse_ibf(bad, a, b)

    def test_reads_boxrec(self):
        self.assertEqual(ror.parse_boxrec("W-TKO", "8/12"), {"result": "W", "method": "TKO", "round": 8, "time": None})
        self.assertEqual(ror.parse_boxrec("W-TD-U", "6/6")["method"], "TD")
        self.assertEqual(ror.parse_boxrec("D-SD", "12/12")["result"], "D")
        self.assertEqual(ror.parse_boxrec("W-KO", "")["round"], None)  # BoxRec leaves the round blank: not compared
        self.assertEqual(ror.parse_boxrec("NC-ND", "12/12")["method"], "ND")
        with self.assertRaises(ror.ReadError):
            ror.parse_boxrec("W-UD", "12")
        reading = {"url": "https://boxrec.com/en/box-pro/{id}", "retrieved": "2026-12-10",
                   "boxers": {"david-benavidez": {"boxrecId": 1, "rows": [["2025-02-01", "David Morell", "W-UD", "12/12"],
                                                                           ["2024-05-13", "Luis Nery*", "W-KO", "6/12"]]}}}
        got = ror.read_boxrec(reading, {"david-benavidez": self.CAREER})["david-benavidez"]
        self.assertEqual(got["1"]["opponentAsListed"], "David Morell")   # spelling differs: kept for review
        self.assertEqual((got["2"]["kind"], got["2"]["opponent"]), ("record-keeper", "Luis Nery"))  # 7 days off: matched by name

    def test_unmatched_row_fails(self):
        with self.assertRaises(ror.ReadError):
            ror.read_wba(self.reading([["2020-01-01", "UD 12rd", "DAVID BENAVIDEZ", "NOBODY", 0]]), {"david-benavidez": self.CAREER})


if __name__ == "__main__":
    unittest.main()
