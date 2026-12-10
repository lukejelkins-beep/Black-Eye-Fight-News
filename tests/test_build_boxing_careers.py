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
        ok = {"pages": page, "checked": True, "date": "2012-10-02", "opponent": "A B", "result": "W", "method": "KO", "round": 4}
        self.assertEqual(bbc.official_match(b, ok)["status"], "certified")
        self.assertEqual(bbc.official_match(b, {**ok, "round": 5})["differs"], ["round"])


if __name__ == "__main__":
    unittest.main()
