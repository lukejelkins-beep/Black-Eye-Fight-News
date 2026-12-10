"""Tests for scripts/build-ufc-history-fights.py (every UFC fight since UFC 28 from the free UFCStats export)."""
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("history", ROOT / "scripts/build-ufc-history-fights.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

EVENTS = """EVENT,URL,DATE,LOCATION
UFC 200: New vs Card,http://ufcstats.com/event-details/a,"July 09, 2016","Las Vegas, USA"
UFC 20: Old vs Rules,http://ufcstats.com/event-details/b,"May 07, 1999","Birmingham, USA"
"""
RESULTS = """EVENT,BOUT,OUTCOME,WEIGHTCLASS,METHOD,ROUND,TIME,TIME FORMAT,REFEREE,DETAILS,URL
UFC 200: New vs Card ,Alpha One vs. Bravo Two,L/W,UFC Lightweight Title Bout,KO/TKO ,2,1:10,5 Rnd (5-5-5-5-5),Ref,Punch,http://ufcstats.com/fight-details/f1
UFC 200: New vs Card ,Charlie Three vs. Delta Four,NC/NC,Ultimate Fighter 3 Middleweight Bout,Overturned ,3,5:00,3 Rnd (5-5-5),Ref,,http://ufcstats.com/fight-details/f2
UFC 200: New vs Card ,Echo Five vs. Fox Six,W/L,Welterweight Bout,Decision - Unanimous ,3,5:00,3 Rnd (5-5-5),Ref,,http://ufcstats.com/fight-details/f3
UFC 20: Old vs Rules ,Golf Seven vs. Hotel Eight,W/L,Heavyweight Bout,Submission ,1,9:00,No Time Limit,Ref,,http://ufcstats.com/fight-details/f4
"""
HEADER = "EVENT,BOUT,ROUND,FIGHTER,KD,SIG.STR.,SIG.STR. %,TOTAL STR.,TD,TD %,SUB.ATT,REV.,CTRL,HEAD,BODY,LEG,DISTANCE,CLINCH,GROUND\n"


def stat(bout, rnd, fighter, kd="0.0", sig="10 of 20", sub="1.0"):
    return (f"UFC 200: New vs Card,{bout},Round {rnd},{fighter},{kd},{sig},50%,12 of 25,1 of 2,50%,{sub},0,1:00,"
            f"{sig},0 of 0,0 of 0,{sig},0 of 0,0 of 0\n")


STATS = HEADER + "".join(stat("Alpha One vs. Bravo Two", r, f, kd="1.0" if (r, f) == (2, "Bravo Two") else "0.0")
                         for r in (1, 2) for f in ("Alpha One", "Bravo Two"))
STATS += stat("Echo Five vs. Fox Six", 1, "Echo Five") + stat("Echo Five vs. Fox Six", 1, "Fox Six")   # 1 of 3 rounds
FIGHTERS = """FIRST,LAST,NICKNAME,URL
Alpha,One,,http://ufcstats.com/fighter-details/1
Bruno,Silva,,http://ufcstats.com/fighter-details/2
Bruno,Silva,,http://ufcstats.com/fighter-details/3
"""
FILES = {"ufc_event_details": EVENTS, "ufc_fight_results": RESULTS, "ufc_fight_stats": STATS,
         "ufc_fighter_details": FIGHTERS}


def build(archive=None):
    with tempfile.TemporaryDirectory() as folder:
        path = pathlib.Path(folder, "archive.json")
        path.write_text(json.dumps({"fights": archive or {}}))
        return m.build(FILES.get, path)[0]


class History(unittest.TestCase):
    def test_lists_fighters_with_a_bout_before_ufc_28(self):
        # Golf Seven and Hotel Eight fought at UFC 20 (1999): only part of their UFC careers is held (9 Dec 2026).
        self.assertEqual(build()["foughtBeforeStart"], ["golfseven", "hoteleight"])

    def test_results_are_read_as_published(self):
        fights = build()["fights"]
        title = fights["2016-07-09|alphaone|bravotwo"]
        self.assertEqual((title["winner"], title["method"], title["round"], title["time"]), ("b", "ko_tko", 2, "1:10"))
        self.assertEqual((title["weightClass"], title["title"], title["main"], title["fightId"]), ("Lightweight", True, True, "f1"))
        overturned = fights["2016-07-09|charliethree|deltafour"]
        self.assertEqual((overturned["winner"], overturned["method"], overturned["weightClass"]),
                         ("nc", "nc", "Ultimate Fighter 3 Middleweight"))

    def test_rounds_are_kept_only_when_every_round_is_measured(self):
        fights = build()["fights"]
        rounds = fights["2016-07-09|alphaone|bravotwo"]["rounds"]
        fields = m.FIELDS
        self.assertEqual(len(rounds), 2)
        self.assertEqual(rounds[1][2][fields.index("knockdowns")], 1, "KD written as 1.0 is a knockdown")
        self.assertEqual(rounds[0][1][fields.index("subAttempts")], 1)
        self.assertEqual(rounds[0][1][fields.index("controlSec")], 60)
        self.assertEqual(fights["2016-07-09|echofive|foxsix"]["rounds"], [], "1 round measured of 3: no rounds")

    def test_starts_at_ufc_28(self):
        self.assertFalse(any(k.startswith("1999") for k in build()["fights"]))

    def test_a_fight_the_archive_measures_is_left_to_the_archive(self):
        side = {"sigLanded": 1}
        archive = {"x": {"promotion": "UFC", "date": "2016-07-09", "fighterA": "Bravo Two", "fighterB": "Alpha One",
                         "rounds": [{"round": 1, "a": side, "b": side}]}}
        self.assertNotIn("2016-07-09|alphaone|bravotwo", build(archive)["fights"])

    def test_names_two_fighters_share_are_listed(self):
        self.assertEqual(build()["sharedNames"], ["brunosilva"])

    def test_a_truncated_export_keeps_the_previous_file(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = pathlib.Path(folder)
            for name, text in FILES.items():
                (folder / f"{name}.csv").write_text(text)
            out = folder / "history.json"
            out.write_text(json.dumps({"fights": {str(i): {} for i in range(100)}}))
            run = subprocess.run([sys.executable, str(ROOT / "scripts/build-ufc-history-fights.py"), "--export-dir",
                                  str(folder), "--out", str(out)], capture_output=True, text=True)
            self.assertEqual(run.returncode, 3, run.stderr)
            self.assertEqual(len(json.loads(out.read_text())["fights"]), 100, "previous file kept")


if __name__ == "__main__":
    unittest.main()
