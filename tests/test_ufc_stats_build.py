"""Tests for scripts/build-ufc-stats.py (pure calculation over saved evidence)."""
import datetime as dt
import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("stats", ROOT / "scripts/build-ufc-stats.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def side(**values):
    base = {k: 0 for k in m.COUNTS}
    base.update(values)
    for landed, attempted in m.PAIRS:  # attempts default to at least what landed
        if attempted not in values and isinstance(base[landed], int):
            base[attempted] = max(base[attempted], base[landed])
    return base


def bout(result, a="Alpha One", b="Bravo Two", status="completed", bid="1"):
    return {"id": bid, "status": status, "org": "ufc", "eventDate": "2026-01-10", "event": "UFC Test",
            "titleFight": False, "main": True, "result": result,
            "a": {"id": "11", "name": a, "slug": m.norm(a)}, "b": {"id": "22", "name": b, "slug": m.norm(b)}}


def archive(rounds, first="Alpha One", second="Bravo Two"):
    return {"fighterA": first, "fighterB": second, "rounds": rounds}


class CageTime(unittest.TestCase):
    def test_round_lengths_from_official_clock(self):
        self.assertEqual(m.round_lengths({"round": 3, "time": "5:00"}), [300, 300, 300])
        self.assertEqual(m.round_lengths({"round": 2, "time": "1:30"}), [300, 90])
        for bad in ({"round": 6, "time": "1:00"}, {"round": 1, "time": "5:01"},
                    {"round": 1, "time": "0:00"}, {"round": 1, "time": None}, {}):
            self.assertIsNone(m.round_lengths(bad))


class Validation(unittest.TestCase):
    def test_landed_never_exceeds_attempted(self):
        self.assertIsNone(m.clean_side(side(sigLanded=10, sigAttempted=5)))
        self.assertIsNone(m.clean_side(side(takedowns=3, takedownAttempts=2)))
        self.assertIsNotNone(m.clean_side(side(sigLanded=5, sigAttempted=10)))

    def test_missing_is_none_not_zero(self):
        cleaned = m.clean_side({"sigLanded": 4})
        self.assertEqual(cleaned["sigLanded"], 4)
        self.assertIsNone(cleaned["headAttempted"])
        self.assertIsNone(m.clean_side({"sigAttempted": 4}), "sigLanded is required")

    def test_control_cannot_exceed_round(self):
        rounds = [{"round": 1, "a": side(sigLanded=1, sigAttempted=1, controlSec=200),
                   "b": side(sigLanded=1, sigAttempted=1)}]
        fight = m.build_fight(archive(rounds), bout({"round": 1, "time": "2:00", "winnerId": "11",
                                                       "method": "ko_tko"}), None)
        self.assertFalse(fight["statsComplete"])
        self.assertEqual(fight["rounds"], [])
        self.assertEqual(fight["winner"], "a", "results still count without stats")

    def test_missing_round_marks_stats_incomplete(self):
        rounds = [{"round": 1, "a": side(sigLanded=1, sigAttempted=1), "b": side(sigLanded=1, sigAttempted=1)}]
        fight = m.build_fight(archive(rounds), bout({"round": 2, "time": "5:00", "winnerId": "22",
                                                       "method": "decision_unanimous"}), None)
        self.assertFalse(fight["statsComplete"])


class Corners(unittest.TestCase):
    def test_swapped_archive_corners_follow_result_order(self):
        rounds = [{"round": 1, "a": side(sigLanded=9, sigAttempted=9), "b": side(sigLanded=2, sigAttempted=3)}]
        fight = m.build_fight(archive(rounds, first="Bravo Two", second="Alpha One"),
                              bout({"round": 1, "time": "5:00", "winnerId": "11", "method": "decision"}), None)
        self.assertEqual(fight["rounds"][0]["a"]["sigLanded"], 2, "Alpha is corner a in the result")
        self.assertEqual(fight["rounds"][0]["b"]["sigLanded"], 9)

    def test_unknown_corner_names_are_rejected(self):
        fight = m.build_fight(archive([], first="Someone Else"), bout({"round": 1, "time": "1:00",
                              "winnerId": "11", "method": "ko_tko"}), None)
        self.assertIsNone(fight)

    def test_completed_fight_needs_a_winner(self):
        self.assertIsNone(m.build_fight(archive([]), bout({"round": 1, "time": "1:00", "method": "ko_tko"}), None))
        draw = m.build_fight(archive([]), bout({"round": 3, "time": "5:00", "method": "draw"}, status="draw"), None)
        self.assertIsNotNone(draw)
        self.assertEqual(m.side_view(draw, "a")["outcome"], "D")


class Aggregates(unittest.TestCase):
    def two_round_fight(self):
        rounds = [
            {"round": 1, "a": side(sigLanded=10, sigAttempted=20, knockdowns=1, takedowns=1, takedownAttempts=2,
                                   controlSec=60, headLanded=6, bodyLanded=3, legLanded=1, distanceLanded=10),
             "b": side(sigLanded=5, sigAttempted=25, takedowns=0, takedownAttempts=4)},
            {"round": 2, "a": side(sigLanded=5, sigAttempted=10, controlSec=30, headLanded=5, distanceLanded=5),
             "b": side(sigLanded=5, sigAttempted=15, takedowns=1, takedownAttempts=1)},
        ]
        scorecard = {"decision": "unanimous", "judges": [
            {"judge": "J", "scoresKnown": True, "rounds": [[1, 10, 9], [2, 10, 8]], "totalA": 20, "totalB": 17}]}
        return m.build_fight(archive(rounds), bout({"round": 2, "time": "5:00", "winnerId": "11",
                                                       "method": "decision_unanimous"}), scorecard)

    def test_rates_use_cage_time(self):
        view = m.side_view(self.two_round_fight(), "a")
        agg = m.aggregate([view])
        r = agg["rates"]
        self.assertEqual(agg["cageSeconds"], 600)
        self.assertEqual(r["slpm"], 1.5)          # 15 landed / 10 min
        self.assertEqual(r["sapm"], 1.0)          # 10 absorbed / 10 min
        self.assertEqual(r["strAcc"], 0.5)        # 15 / 30
        self.assertEqual(r["strDef"], 0.75)       # 1 - 10/40
        self.assertEqual(r["kd15"], 1.5)          # 1 per 600 s * 900
        self.assertEqual(r["ctrlShare"], 0.15)    # 90 / 600
        self.assertEqual(r["diffPm"], 0.5)
        self.assertEqual(r["target"], {"head": 0.733, "body": 0.2, "leg": 0.067})
        self.assertEqual(r["position"], {"distance": 1.0, "clinch": 0.0, "ground": 0.0})
        self.assertEqual(r["tdDef"], 0.8)         # 1 - 1/5 opponent attempts
        self.assertEqual(agg["W"], 1)
        self.assertEqual(agg["winsBy"]["dec"], 1)

    def test_scorecards_follow_the_fighters_perspective(self):
        fight = self.two_round_fight()
        mine = m.aggregate([m.side_view(fight, "a")])["judging"]
        theirs = m.aggregate([m.side_view(fight, "b")])["judging"]
        self.assertEqual((mine["roundsWon"], mine["rounds10_8"]), (2, 1))
        self.assertEqual((theirs["roundsWon"], theirs["rounds10_8"]), (0, 0))
        self.assertEqual(m.side_view(fight, "b")["scorecards"]["judges"][0]["total"], [17, 20])

    def test_ratios_need_enough_attempts(self):
        view = m.side_view(self.two_round_fight(), "a")
        self.assertIsNone(m.aggregate([view])["rates"]["tdAcc"], "2 attempts is below the minimum of 3")

    def test_unknown_metric_is_never_reported_as_zero(self):
        rounds = [{"round": 1, "a": side(sigLanded=3, sigAttempted=None), "b": side(sigLanded=1, sigAttempted=2)}]
        fight = m.build_fight(archive(rounds), bout({"round": 1, "time": "5:00", "winnerId": "11",
                                                       "method": "decision"}), None)
        self.assertIsNone(m.aggregate([m.side_view(fight, "a")])["rates"]["strAcc"])

    def test_windows_and_recency_weighting(self):
        view = m.side_view(self.two_round_fight(), "a")
        old = dict(view, date="2020-01-10", boutId="0")
        w = m.windows_for([view, old], dt.date(2026, 7, 10))
        self.assertEqual(w["career"]["fights"], 2)
        self.assertEqual(w["l12"]["fights"], 1)
        self.assertLess(w["weighted"]["cageSeconds"], w["career"]["cageSeconds"])

    def test_compact_round_arrays_follow_round_fields(self):
        view = m.side_view(self.two_round_fight(), "a")
        packed = m.compact_fight(view)
        own = packed["rounds"][0][2]
        self.assertEqual(own[m.COUNTS.index("sigLanded")], 10)
        self.assertEqual(own[m.COUNTS.index("controlSec")], 60)


class Divisions(unittest.TestCase):
    def test_slug_matches_official_division_slugs(self):
        self.assertEqual(m.division_slug("Women's Strawweight"), "womens-strawweight")
        self.assertEqual(m.division_slug("Women\u2019s Flyweight"), "womens-flyweight")
        self.assertEqual(m.division_slug("Light Heavyweight"), "light-heavyweight")
        self.assertIsNone(m.division_slug(None))

    def test_official_roster_then_latest_bout_then_reviewed(self):
        official = {"a": {"division": "welterweight", "label": "Welterweight"}}
        weight = {"a": {"division": "Middleweight"}, "b": {"division": "Middleweight"}}
        reviewed = {m.norm("Cee Dee"): "Flyweight"}
        self.assertEqual(m.resolve_division("a", "A", official, weight, reviewed)["source"], "official-roster")
        self.assertEqual(m.resolve_division("a", "A", official, weight, reviewed)["slug"], "welterweight")
        b = m.resolve_division("b", "B", official, weight, reviewed)
        self.assertEqual((b["slug"], b["source"]), ("middleweight", "latest-bout"))
        c = m.resolve_division("c", "Cee Dee", official, weight, reviewed)
        self.assertEqual((c["slug"], c["source"]), ("flyweight", "reviewed"))
        self.assertEqual(m.resolve_division("d", "Nobody", official, weight, reviewed)["slug"], None)

    def test_moved_when_latest_and_next_bout_agree(self):
        # Pereira (owner, 5 Dec 2026): official Light Heavyweight #4, last bout and next booking at heavyweight.
        official = {"p": {"division": "light-heavyweight", "label": "Light Heavyweight", "rank": 4},
                    "h": {"division": "lightweight", "label": "Lightweight", "rank": 4},
                    "c": {"division": "bantamweight", "label": "Bantamweight", "champion": True}}
        weight = {"p": {"division": "Heavyweight"}, "h": {"division": "Welterweight"}, "c": {"division": "Featherweight"}}
        booked = {"p": "Heavyweight", "h": "Lightweight", "c": "Featherweight"}
        p = m.resolve_division("p", "P", official, weight, {}, booked)
        self.assertEqual((p["slug"], p["label"], p["source"]), ("heavyweight", "Heavyweight", "moved"))
        # One fight up, booked back in the official division: stays. No booking at all: stays.
        self.assertEqual(m.resolve_division("h", "H", official, weight, {}, booked)["slug"], "lightweight")
        self.assertEqual(m.resolve_division("p", "P", official, weight, {}, {})["slug"], "light-heavyweight")
        # A champion keeps the division of their belt.
        self.assertEqual(m.resolve_division("c", "C", official, weight, {}, booked)["slug"], "bantamweight")

    def test_next_booked_division_from_upcoming_cards(self):
        doc = {"events": [
            {"sport": "mma", "promotion": "UFC", "date": "2026-12-12", "bouts": [
                {"fighters": ["Alex Pereira", "Sergei Pavlovich"], "division": "Heavyweight"},
                {"fighters": ["Cat Weight", "Other"], "division": "Catch Weight (150 lb)"}]},
            {"sport": "mma", "promotion": "UFC", "date": "2027-02-01", "bouts": [
                {"fighters": ["Alex Pereira", "Someone"], "division": "Light Heavyweight"}]},
            {"sport": "mma", "promotion": "PFL", "date": "2026-12-10", "bouts": [
                {"fighters": ["Pfl Guy", "X"], "division": "Lightweight"}]},
            {"sport": "mma", "promotion": "UFC", "date": "2026-11-01", "bouts": [
                {"fighters": ["Past Guy", "Y"], "division": "Flyweight"}]}]}
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "cards.json"
            path.write_text(json.dumps(doc), encoding="utf-8")
            booked = m.next_booked_divisions(dt.date(2026, 12, 5), path)
        # The earliest booking wins (Pereira: heavyweight, not the later light heavyweight one); no catch weights,
        # other promotions or past cards.
        self.assertEqual(booked, {"alex-pereira": "Heavyweight", "sergei-pavlovich": "Heavyweight",
                                  "someone": "Light Heavyweight"})

    def test_dormant_official_division_yields_to_the_latest_bout(self):
        official = {"a": {"division": "womens-featherweight", "label": "Women's Featherweight", "dormant": True}}
        weight = {"a": {"division": "Women's Bantamweight"}}
        a = m.resolve_division("a", "A", official, weight, {})
        self.assertEqual((a["slug"], a["source"]), ("womens-bantamweight", "latest-bout"))
        self.assertEqual(m.resolve_division("a", "A", official, {}, {})["slug"], "womens-featherweight",
                         "with no labelled bout the dormant division is still better than nothing")


class OfficialDivisionSnapshot(unittest.TestCase):
    """A division with no champion and no ranked fighters is a historical roster, not a live division."""

    SNAPSHOT = {
        "divisions": {
            "womens-featherweight": {"label": "Women's Featherweight", "champion": None, "ranked": [],
                                     "roster": ["both", "only-dormant"]},
            "womens-bantamweight": {"label": "Women's Bantamweight", "champion": {"slug": "queen"},
                                    "ranked": [{"rank": 0, "slug": "queen"}], "roster": ["queen", "both"]},
        },
        "fighters": {
            "queen": {"divisions": ["womens-bantamweight"], "division": "womens-bantamweight",
                      "label": "Women's Bantamweight", "rank": 0, "champion": True},
            "both": {"divisions": ["womens-featherweight", "womens-bantamweight"],
                     "division": "womens-featherweight", "label": "Women's Featherweight", "rank": None,
                     "champion": False},
            "only-dormant": {"divisions": ["womens-featherweight"], "division": "womens-featherweight",
                             "label": "Women's Featherweight", "rank": None, "champion": False},
        },
    }

    def official(self, snapshot):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "ufc-divisions.json"
            path.write_text(json.dumps(snapshot))
            return m.official_divisions(path)

    def test_live_division_is_untouched(self):
        out = self.official(self.SNAPSHOT)
        self.assertEqual((out["queen"]["division"], out["queen"]["rank"], out["queen"]["champion"]),
                         ("womens-bantamweight", 0, True))
        self.assertNotIn("dormant", out["queen"])

    def test_second_live_division_replaces_a_dormant_one(self):
        out = self.official(self.SNAPSHOT)["both"]
        self.assertEqual((out["division"], out["label"]), ("womens-bantamweight", "Women's Bantamweight"))
        self.assertEqual(out["dormantDivision"], "womens-featherweight")
        self.assertFalse(out.get("dormant"), "it has a live division, so the caller keeps using the roster")

    def test_only_a_dormant_division_is_marked_for_the_caller(self):
        self.assertTrue(self.official(self.SNAPSHOT)["only-dormant"]["dormant"])

    def test_nothing_live_trusts_the_snapshot_as_it_stands(self):
        snapshot = {"divisions": {k: {**v, "champion": None, "ranked": []}
                                 for k, v in self.SNAPSHOT["divisions"].items()},
                    "fighters": self.SNAPSHOT["fighters"]}
        out = self.official(snapshot)
        self.assertEqual(out, self.SNAPSHOT["fighters"], "a parsing change must not empty every division")

    def test_missing_file_is_empty(self):
        self.assertEqual(m.official_divisions(pathlib.Path("/nonexistent/ufc-divisions.json")), {})


class RealData(unittest.TestCase):
    """Smoke test over the committed evidence files."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.index = m.build(dt.date(2026, 11, 18), pathlib.Path(cls.tmp.name))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_coverage(self):
        src = self.index["source"]
        self.assertGreater(src["fights"], 4500)
        self.assertGreater(src["fightsWithScorecards"], 2000)
        self.assertGreater(len(self.index["fighters"]), 900)

    def test_known_fighter_matches_saved_v3_last_five(self):
        row = self.index["fighters"]["islam-makhachev"]
        rates = dict(zip(self.index["rateFields"], row["rates"]["last5"]))
        v3 = json.loads((ROOT / "data/ufc-fighter-v3.json").read_text())["fighters"]["islammakhachev"]["metrics"]
        self.assertAlmostEqual(rates["slpm"], v3["slpm"]["value"], places=2)
        self.assertAlmostEqual(rates["td15"], v3["td"]["value"], places=2)
        self.assertEqual(row["ufc"][:2], [18, 1])

    def test_division_coverage_uses_free_weight_classes(self):
        cov = self.index["divisionCoverage"]
        # The official roster (UFC.com ranks plus Cito's active list) covers most fighters;
        # the latest fight fills those it is missing from.
        self.assertGreater(cov["officialRoster"], 600)
        self.assertGreater(cov["latestBout"], 100, "latest-bout divisions fill fighters missing from the rosters")
        self.assertGreater(cov["withDivision"], 800)

    def test_leaderboards_file(self):
        boards = json.loads((pathlib.Path(self.tmp.name) / "leaderboards.json").read_text())
        self.assertEqual(boards["schema"], 1)
        stats = [x["id"] for x in boards["stats"]]
        self.assertEqual(len(stats), len(m.BOARD_STATS))
        self.assertTrue(next(x for x in boards["stats"] if x["id"] == "sapm")["lowerIsBetter"])
        for key, rows in boards["rows"].items():
            for row in rows:
                self.assertGreaterEqual(row[1], m.BOARD_MIN_FIGHTS, key)
                self.assertEqual(len(row), 2 + len(stats))
        self.assertGreater(len(boards["rows"]["career"]), 500)
        self.assertGreater(len(boards["ratings"]), 500)
        makhachev = next(i for i, f in enumerate(boards["fighters"]) if f[0] == "islam-makhachev")
        self.assertEqual(boards["fighters"][makhachev][2], "welterweight")
        self.assertTrue(boards["fighters"][makhachev][4], "champion flag")
        self.assertLess(pathlib.Path(self.tmp.name, "leaderboards.json").stat().st_size, 600_000)

    def test_profiles_are_light(self):
        biggest = max(p.stat().st_size for p in (pathlib.Path(self.tmp.name) / "fighters").glob("*.json"))
        self.assertLess(biggest, 80_000)


class FreeResultsPath(unittest.TestCase):
    """The paid collector is switched off, so finished cards arrive in results.json."""

    BOUTS = {
        "1": {"id": "1", "org": "ufc", "status": "completed", "eventDate": "2026-01-10", "event": "UFC Test",
              "a": {"id": "11", "name": "Alpha One", "slug": "alpha-one"},
              "b": {"id": "22", "name": "Bravo Two", "slug": "bravo-two"}},
        "2": {"id": "2", "org": "ufc", "status": "completed", "eventDate": "2026-01-10", "event": "UFC Test",
              "a": {"id": "33", "name": "Carla Three", "slug": "carla-three"},
              "b": {"id": "44", "name": "Dana Four", "slug": "dana-four"}},
    }

    def row(self, **over):
        row = {"id": "ufc-later-2026-02-07-alphaone", "eventId": "ufc-later-2026-02-07", "sport": "MMA",
               "status": "completed", "date": "2026-02-07", "event": "UFC Later", "order": 0,
               "fighters": [{"name": "Alpha One"}, {"name": "Bravo Two"}], "winner": 0,
               "method": "KO/TKO (punches)", "round": 2, "time": "3:12"}
        row.update(over)
        return row

    def test_method_wording_is_read_not_guessed(self):
        for text, code in [("KO/TKO (punch to head at distance)", "ko_tko"), ("TKO (doctor stoppage)", "ko_tko"),
                           ("KO (right hand)", "ko_tko"), ("Submission (rear naked choke)", "submission"),
                           ("unanimous decision", "decision"), ("Decision", "decision"),
                           ("split draw", "draw"), ("no contest", "no_contest"),
                           ("Disqualification (illegal knee)", "dq")]:
            self.assertEqual(m.result_method(text), code, text)
        for unreadable in ("", None, "result unclear", "stopped"):
            self.assertIsNone(m.result_method(unreadable))

    def test_a_name_that_is_not_unambiguous_is_never_promoted(self):
        bouts = dict(self.BOUTS)
        bouts["3"] = {"id": "3", "org": "ufc", "status": "completed", "eventDate": "2026-01-11",
                      "a": {"id": "99", "name": "Alpha One", "slug": "alpha-one-2"},
                      "b": {"id": "22", "name": "Bravo Two", "slug": "bravo-two"}}
        people = m.fighter_index(bouts)
        self.assertNotIn(m.norm("Alpha One"), people, "two native ids for one name")
        self.assertIn(m.norm("Bravo Two"), people)
        self.assertIsNone(m.bout_from_result(self.row(), people))
        self.assertIsNone(m.bout_from_result(self.row(fighters=[{"name": "Nobody Known"}, {"name": "Bravo Two"}]),
                                             m.fighter_index(self.BOUTS)))

    def test_the_bout_keeps_the_native_ids_the_collector_holds(self):
        bout = m.bout_from_result(self.row(), m.fighter_index(self.BOUTS))
        self.assertEqual((bout["a"]["id"], bout["b"]["id"]), ("11", "22"))
        self.assertEqual((bout["a"]["slug"], bout["b"]["slug"]), ("alpha-one", "bravo-two"))
        self.assertEqual(bout["result"]["winnerId"], "11")
        self.assertFalse(bout["titleFight"], "a results row carries no title flag")
        draw = m.bout_from_result(self.row(method="split draw", winner=None), m.fighter_index(self.BOUTS))
        self.assertIsNone(draw["result"]["winnerId"])

    def test_only_cards_after_the_collector_stopped_are_read(self):
        skipped = {"unresolved": 0}
        rows = [self.row(date="2026-01-10", id="old"), self.row()]
        fights = m.results_only_fights(rows, self.BOUTS, {}, dt.date(2026, 1, 10), skipped)
        self.assertEqual([f["date"] for f in fights], ["2026-02-07"])
        self.assertEqual(fights[0]["resultSource"], "results")
        self.assertEqual(fights[0]["method"], "ko_tko", "a bout not in the KO/TKO research stays lumped")
        self.assertEqual(fights[0]["winner"], "a")
        self.assertEqual(fights[0]["rounds"], [], "no measured rounds without the archive")
        self.assertFalse(fights[0]["statsComplete"])
        self.assertEqual(fights[0]["seconds"], 492, "one full round plus 3:12")

    def test_round_statistics_are_used_when_the_archive_has_the_fight(self):
        rounds = [{"round": 1, "a": side(sigLanded=10), "b": side(sigLanded=4)},
                  {"round": 2, "a": side(sigLanded=6), "b": side(sigLanded=2)}]
        captured = {"k": {"promotion": "UFC", "date": "2026-02-07", "fighterA": "Bravo Two",
                          "fighterB": "Alpha One", "rounds": [{"round": r["round"], "a": r["b"], "b": r["a"]}
                                                              for r in rounds]}}
        fights = m.results_only_fights([self.row()], self.BOUTS, captured, dt.date(2026, 1, 10), {"unresolved": 0})
        self.assertTrue(fights[0]["statsComplete"])
        self.assertEqual(len(fights[0]["rounds"]), 2)
        self.assertEqual(fights[0]["rounds"][0]["a"]["sigLanded"], 10, "corners follow the result, not the archive")

    def test_unreadable_rows_are_counted_not_guessed_and_pairs_are_not_doubled(self):
        skipped = {"unresolved": 0}
        rows = [self.row(method="result unclear"), self.row(fighters=[{"name": "Ghost"}, {"name": "Bravo Two"}]),
                self.row(), self.row(id="same-bout-again")]
        fights = m.results_only_fights(rows, self.BOUTS, {}, dt.date(2026, 1, 10), skipped)
        self.assertEqual(len(fights), 1)
        self.assertEqual(skipped["unresolved"], 2)

    def test_other_sports_promotions_and_unfinished_cards_are_ignored(self):
        skipped = {"unresolved": 0}
        rows = [self.row(sport="Boxing"), self.row(eventId="pfl-2026-02-07"), self.row(status="scheduled"),
                self.row(date=None)]
        self.assertEqual(m.results_only_fights(rows, self.BOUTS, {}, dt.date(2026, 1, 10), skipped), [])
        self.assertEqual(skipped["unresolved"], 0, "not ours to resolve")

    def test_the_free_export_supplies_rounds_the_archive_does_not_have(self):
        rounds = [{"round": 1, "a": side(sigLanded=9), "b": side(sigLanded=4)},
                  {"round": 2, "a": side(sigLanded=7), "b": side(sigLanded=3)}]
        free = {"2026-02-07|alphaone|bravotwo": {"fighterA": "Alpha One", "fighterB": "Bravo Two", "rounds": rounds}}
        kept = m.free_rounds
        try:
            m.free_rounds = lambda: free
            fights = m.results_only_fights([self.row()], self.BOUTS, {}, dt.date(2026, 1, 10), {"unresolved": 0})
        finally:
            m.free_rounds = kept
        self.assertTrue(fights[0]["statsComplete"])
        self.assertEqual(len(fights[0]["rounds"]), 2)
        self.assertEqual(fights[0]["rounds"][0]["a"]["sigLanded"], 9)

    def test_the_archive_is_preferred_over_the_free_export(self):
        archived = {"k": {"promotion": "UFC", "date": "2026-02-07", "fighterA": "Alpha One",
                          "fighterB": "Bravo Two",
                          "rounds": [{"round": 1, "a": side(sigLanded=1), "b": side(sigLanded=2)},
                                     {"round": 2, "a": side(sigLanded=1), "b": side(sigLanded=2)}]}}
        free = {"2026-02-07|alphaone|bravotwo": {"fighterA": "Alpha One", "fighterB": "Bravo Two",
                                                 "rounds": [{"round": 1, "a": side(sigLanded=99), "b": side(sigLanded=99)},
                                                            {"round": 2, "a": side(sigLanded=99), "b": side(sigLanded=99)}]}}
        kept = m.free_rounds
        try:
            m.free_rounds = lambda: free
            fights = m.results_only_fights([self.row()], self.BOUTS, archived, dt.date(2026, 1, 10), {"unresolved": 0})
        finally:
            m.free_rounds = kept
        self.assertEqual(fights[0]["rounds"][0]["a"]["sigLanded"], 1, "the archive stays authoritative")

    def test_partly_measured_rounds_never_void_a_career_rate(self):
        def rounds(**over):
            return [{"round": n, "a": side(sigLanded=5, **over), "b": side(sigLanded=3, **over)} for n in (1, 2)]
        cito = {"k": {"promotion": "UFC", "date": "2026-02-07", "fighterA": "Alpha One",
                      "fighterB": "Bravo Two", "rounds": rounds(reversals=None)}}
        free = {"2026-02-07|alphaone|bravotwo": {"fighterA": "Alpha One", "fighterB": "Bravo Two", "rounds": rounds()}}
        kept = m.free_rounds
        try:
            m.free_rounds = lambda: {}
            alone = m.results_only_fights([self.row()], self.BOUTS, cito, dt.date(2026, 1, 10), {"unresolved": 0})[0]
            m.free_rounds = lambda: free
            filled = m.results_only_fights([self.row()], self.BOUTS, cito, dt.date(2026, 1, 10), {"unresolved": 0})[0]
        finally:
            m.free_rounds = kept
        self.assertFalse(alone["statsComplete"], "a result with no rounds until a complete source has it")
        self.assertTrue(filled["statsComplete"], "the complete export beats the partial archive")
        self.assertEqual(filled["rounds"][0]["a"]["reversals"], 0)

    def test_a_missing_or_broken_results_file_is_survivable(self):
        kept = m.DATA
        try:
            m.DATA = pathlib.Path(tempfile.mkdtemp())
            self.assertEqual(m.results_rows(), [])
        finally:
            m.DATA = kept


class FeederScope(unittest.TestCase):
    def test_feeder_series_are_out_but_ultimate_fighter_finales_stay(self):
        for title in ("Dana White's Contender Series 80", "DWCS Week 3", "Road to UFC Season 4: Semifinals",
                      "Road to UFC 3 Finals"):
            self.assertTrue(m.is_feeder_event(title), title)
        for title in ("UFC 300", "The Ultimate Fighter Finale: Tavares vs Adesanya",
                      "The Ultimate Fighter: Team Joanna vs Team Cl\u00e1udia Finale", None, ""):
            self.assertFalse(m.is_feeder_event(title), title)

    def test_only_the_attested_showcase_survives_a_feeder_title(self):
        feeder = {"id": "60900", "event": "Road to UFC Season 4: Semifinals"}
        self.assertTrue(m.out_of_scope(feeder, set()))
        self.assertFalse(m.out_of_scope(feeder, {"60900"}))
        self.assertTrue(m.out_of_scope({**feeder, "id": "1"}, {"60900"}))
        self.assertFalse(m.out_of_scope({"id": "2", "event": "UFC 300"}, set()))

    def test_the_register_attests_the_one_showcase(self):
        self.assertIn("60900", m.attested_showcase_ids())


class CertifiedNoContests(unittest.TestCase):
    """A certified career's official no-contest, which the archive path drops for want of a recorded result."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = pathlib.Path(self.tmp.name)
        self.old = (m.CERTIFIED_CAREERS, m.REGISTER)
        m.CERTIFIED_CAREERS, m.REGISTER = root / "c.json", root / "r.json"
        self.addCleanup(lambda: setattr(m, "CERTIFIED_CAREERS", self.old[0]) or setattr(m, "REGISTER", self.old[1]))

    def write(self, certified, register):
        m.CERTIFIED_CAREERS.write_text(json.dumps({"certified": {s: 1 for s in certified}}))
        m.REGISTER.write_text(json.dumps({"fighters": register}))

    def nc(self, name, opp, date="2021-03-13", url="https://ufcstats.com/fight-details/abc123"):
        b = {"date": date, "opponent": opp, "result": "no_contest"}
        if url:
            b["fightUrl"] = url
        return {"fighterName": name, "bouts": [b]}

    def test_a_pair_of_certified_fighters_gets_one_two_sided_record(self):
        self.write(["belal", "edwards"], {"belal": self.nc("Belal Muhammad", "Leon Edwards"),
                                          "edwards": self.nc("Leon Edwards", "Belal Muhammad")})
        skipped = {}
        out = m.certified_no_contests([], skipped)
        self.assertEqual(len(out), 1)
        f = out[0]
        self.assertEqual((f["a"]["slug"], f["b"]["slug"]), ("belal", "edwards"))
        self.assertEqual((f["method"], f["winner"], f["rounds"], f["statsComplete"]), ("nc", None, [], False))
        self.assertEqual(m.side_view(f, "a")["outcome"], "NC")
        self.assertEqual(m.side_view(f, "b")["outcome"], "NC")
        self.assertEqual(skipped["certifiedNoContest"], 1)

    def test_a_no_contest_already_among_the_fights_is_not_added_again(self):
        self.write(["belal"], {"belal": self.nc("Belal Muhammad", "Leon Edwards")})
        have = {"date": "2021-03-14", "method": "nc", "a": {"name": "Belal Muhammad", "slug": "belal"},
                "b": {"name": "Leon Edwards", "slug": "edwards"}}
        self.assertEqual(m.certified_no_contests([have], {}), [])

    def test_only_certified_fighters_are_used(self):
        self.write([], {"belal": self.nc("Belal Muhammad", "Leon Edwards")})
        self.assertEqual(m.certified_no_contests([], {}), [])

    def test_a_gap_bout_without_a_fight_link_is_keyed_by_date_and_names(self):
        self.write(["lane"], {"lane": self.nc("Austen Lane", "Justin Tafa", date="2023-06-24", url=None)})
        out = m.certified_no_contests([], {})
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["boutId"], "ufcstats-2023-06-24-austenlane-justintafa")
        self.assertIsNone(out[0]["b"]["slug"], "an opponent outside the certified set has no stats slug")

    def test_results_other_than_no_contest_are_ignored(self):
        e = self.nc("Belal Muhammad", "Leon Edwards")
        e["bouts"][0]["result"] = "loss"
        self.write(["belal"], {"belal": e})
        self.assertEqual(m.certified_no_contests([], {}), [])

    def test_missing_files_are_survivable(self):
        self.assertEqual(m.certified_no_contests([], {}), [])


class CertifiedResultOnlyBouts(unittest.TestCase):
    """A certified win, loss or draw the archive lacks (e.g. a Road to UFC final): result only, never rated."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = pathlib.Path(self.tmp.name)
        self.old = (m.CERTIFIED_CAREERS, m.REGISTER)
        m.CERTIFIED_CAREERS, m.REGISTER = root / "c.json", root / "r.json"
        self.addCleanup(lambda: setattr(m, "CERTIFIED_CAREERS", self.old[0]) or setattr(m, "REGISTER", self.old[1]))

    def write(self, certified, register, extension=(), aliases=None):
        m.CERTIFIED_CAREERS.write_text(json.dumps({"certified": {s: 1 for s in certified},
                                                   "extension": {"certified": {s: 1 for s in extension}},
                                                   "statsAliases": aliases or {}}))
        m.REGISTER.write_text(json.dumps({"fighters": register}))

    def entry(self, name, opp, result="win", date="2024-02-03", method="KO/TKO"):
        return {"fighterName": name, "bouts": [{"date": date, "opponent": opp, "result": result, "sourceMethod": method,
                                                "savedHistoryGap": True, "roadToUfcFinal": True}]}

    def test_a_missing_final_is_added_with_result_and_method_only(self):
        self.write(["rei"], {"rei": self.entry("Rei Tsuruya", "Jiniushiyue")})
        skipped = {}
        out = m.certified_result_only_bouts([], skipped)
        self.assertEqual(len(out), 1)
        f = out[0]
        self.assertEqual((f["winner"], f["method"], f["rounds"], f["statsComplete"], f["endRound"], f["seconds"]),
                         ("a", "ko_tko", [], False, None, None))
        view = m.side_view(f, "a")
        self.assertEqual(view["outcome"], "W")
        self.assertFalse(m.is_rated(view), "a certified result-only win never feeds a rating")
        self.assertEqual(skipped["certifiedResultOnly"], 1)

    def test_extension_cohort_fighters_are_carried_too(self):
        self.write([], {"x": self.entry("Jose Aldo", "Mark Hominick", date="2011-04-30", method="Decision - Unanimous")},
                   extension=["x"])
        out = m.certified_result_only_bouts([], {})
        self.assertEqual((len(out), out[0]["method"]), (1, "dec"))

    def test_a_fight_the_fighter_already_has_on_that_day_is_not_added_whatever_the_spelling(self):
        self.write(["heili"], {"heili": self.entry("Heili Alateng", "Chad Anheliger", date="2022-09-10")})
        have = {"date": "2022-09-10", "method": "dec", "a": {"name": "Alatengheili", "slug": "heili"},
                "b": {"name": "Chad Anheliger", "slug": "chad"}}
        self.assertEqual(m.certified_result_only_bouts([have], {}), [])

    def test_a_stats_alias_slug_counts_as_the_fighter(self):
        self.write(["bruno-gustavo"], {"bruno-gustavo": self.entry("Bruno Gustavo da Silva", "Tyson Nam", date="2023-03-11")},
                   aliases={"bruno-silva": "bruno-gustavo"})
        have = {"date": "2023-03-11", "method": "ko", "a": {"name": "Bruno Silva", "slug": "bruno-silva"},
                "b": {"name": "Tyson Nam", "slug": None}}
        self.assertEqual(m.certified_result_only_bouts([have], {}), [])

    def test_no_contests_and_uncertified_fighters_are_left_alone(self):
        self.write(["a"], {"a": self.entry("A B", "C D", result="no_contest"), "z": self.entry("Y Z", "C D")})
        self.assertEqual(m.certified_result_only_bouts([], {}), [])

    def test_ordinary_fights_are_rated(self):
        self.assertTrue(m.is_rated({"outcome": "W"}))
        self.assertTrue(m.is_rated({"outcome": "NC", "resultSource": "certified-register"}))


class StrikeBreakdowns(unittest.TestCase):
    """Head/body/leg and distance/clinch/ground shares only where every round adds up to the strikes landed."""

    def fight(self, own_rounds):
        rounds = [{"round": i + 1, "seconds": 300, "own": o, "opp": side()} for i, o in enumerate(own_rounds)]
        return {"outcome": "W", "method": "dec", "titleFight": False, "statsComplete": True, "rounds": rounds,
                "scorecards": None}

    def good(self):
        return side(sigLanded=10, sigAttempted=20, headLanded=6, bodyLanded=3, legLanded=1,
                    distanceLanded=7, clinchLanded=2, groundLanded=1)

    def test_a_window_where_every_round_adds_up_keeps_its_shares(self):
        rates = m.aggregate([self.fight([self.good(), self.good()])])["rates"]
        self.assertEqual(rates["target"], {"head": 0.6, "body": 0.3, "leg": 0.1})
        self.assertEqual(rates["position"], {"distance": 0.7, "clinch": 0.2, "ground": 0.1})

    def test_one_round_that_does_not_add_up_removes_both_shares_for_the_window(self):
        bad = self.good()
        bad["headLanded"] = 22  # more head strikes than strikes landed
        rates = m.aggregate([self.fight([self.good(), bad])])["rates"]
        self.assertNotIn("target", rates)
        self.assertIn("position", rates, "the other breakdown still adds up")
        self.assertIsNotNone(rates["slpm"], "the headline rates are not touched")

    def test_each_breakdown_is_judged_on_its_own_parts(self):
        bad = self.good()
        bad["groundLanded"] = 9
        rates = m.aggregate([self.fight([bad])])["rates"]
        self.assertIn("target", rates)
        self.assertNotIn("position", rates)

    def test_an_unverifiable_round_is_left_out_not_trusted(self):
        r = self.good()
        r["sigLanded"] = None
        rates = m.aggregate([self.fight([r])])["rates"]
        self.assertNotIn("target", rates)
        self.assertNotIn("position", rates)


class BoardMinimums(unittest.TestCase):
    """Owner, 1 Dec 2026: percentage boards need attempts behind them, so 4-for-4 does not top takedown defence."""

    def window(self, faced, tried=30, thrown=400, wins=6, judged=27):
        return {"rates": {"tdDef": 1.0, "tdAcc": 0.5, "strAcc": 0.5, "strDef": 0.6}, "W": wins, "finishRate": 1.0,
                "judging": {"roundsScored": judged, "roundWinRate": 1.0},
                "totals": {"own": {"takedownAttempts": tried, "sigAttempted": thrown},
                           "opp": {"takedownAttempts": faced, "sigAttempted": thrown}}}

    def test_takedown_defence_needs_attempts_faced(self):
        self.assertIsNone(m.board_value(self.window(faced=4), "rate", "tdDef"))
        self.assertEqual(m.board_value(self.window(faced=20), "rate", "tdDef"), 1.0)

    def test_shorter_windows_need_less(self):
        self.assertIsNone(m.board_value(self.window(faced=10), "rate", "tdDef", "career"))
        self.assertEqual(m.board_value(self.window(faced=10), "rate", "tdDef", "last5"), 1.0)
        self.assertEqual(m.board_value(self.window(faced=7), "rate", "tdDef", "l12"), 1.0)
        self.assertIsNone(m.board_value(self.window(faced=2), "rate", "tdDef", "l12"), "never under 3 attempts")

    def test_strike_accuracy_and_finishes_and_judging(self):
        self.assertIsNone(m.board_value(self.window(faced=30, thrown=120), "rate", "strAcc"))
        self.assertIsNone(m.board_value(self.window(faced=30, wins=3), "window", "finishRate"))
        self.assertEqual(m.board_value(self.window(faced=30, wins=6), "window", "finishRate"), 1.0)
        self.assertIsNone(m.board_value(self.window(faced=30, judged=9), "judging", "roundWinRate"))
        self.assertEqual(m.board_value(self.window(faced=30, judged=27), "judging", "roundWinRate"), 1.0)

    def test_rates_without_a_minimum_are_untouched(self):
        w = self.window(faced=0, tried=0, thrown=0)
        w["rates"]["slpm"] = 4.2
        self.assertEqual(m.board_value(w, "rate", "slpm"), 4.2)


if __name__ == "__main__":
    unittest.main()


def test_rating_timeline_scores_and_peak():
    """The timeline file becomes 0-100 scores; the peak ignores points before the fighter was rated."""
    with tempfile.TemporaryDirectory() as tmp:
        f = pathlib.Path(tmp) / "rating-timeline.json"
        f.write_text(json.dumps({"fighters": {"x": [["2020-01-01", 1900.0, 1, 0], ["2021-01-01", 1600.0, 3, 1],
                                                    ["2022-01-01", 1700.0, 5, 1], ["2023-01-01", 1650.0, 7, 1]]}}))
        saved, m.RATING_TIMELINE = m.RATING_TIMELINE, f
        m._timeline.clear()
        try:
            h = m.rating_timeline("x", "men", [{"date": "2022-01-01", "outcome": "W", "titleFight": True, "opponent": "Y"}])
            assert m.rating_timeline("nobody", "men") is None
        finally:
            m.RATING_TIMELINE = saved
            m._timeline.clear()
    assert len(h["points"]) == 4 and h["points"][0][2] == 0
    assert h["peak"][0] == "2022-01-01"          # the higher, unrated 2020 point is not the peak
    assert h["peak"][1] == m.ufc_ratings.win_chance(1700.0, "men")
    assert h["points"][2][3:] == ["W", 1, "Y"] and h["points"][1][3:] == [None, 0, None]


def test_rating_timeline_ends_at_todays_score():
    """The line ends at the current score (the profile's number) when the stats date is after the last fight."""
    with tempfile.TemporaryDirectory() as tmp:
        f = pathlib.Path(tmp) / "rating-timeline.json"
        f.write_text(json.dumps({"fighters": {"x": [["2024-01-01", 1700.0, 5, 1]]}}))
        saved, m.RATING_TIMELINE = m.RATING_TIMELINE, f
        m._timeline.clear()
        try:
            h = m.rating_timeline("x", "men", [], ("2026-11-21", 70.0))
            same_day = m.rating_timeline("x", "men", [], ("2024-01-01", 70.0))
        finally:
            m.RATING_TIMELINE = saved
            m._timeline.clear()
    assert h["points"][-1] == ["2026-11-21", 70.0, 1, None, 0, None]
    assert len(same_day["points"]) == 1


class ArchiveTimeline(unittest.TestCase):
    def test_uses_snapshot_pool_and_ends_at_last_fight(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "timeline.json"
            path.write_text(json.dumps({"basis": "ufc-archive", "fighters": {
                "x": [["2005-10-07", 1700.0, 3, 1, "women"]],
            }}))
            saved, m.RATING_TIMELINE = m.RATING_TIMELINE, path
            m._timeline.clear()
            try:
                h = m.rating_timeline("x", "men", [], ("2026-11-21", 90.0))
            finally:
                m.RATING_TIMELINE = saved
                m._timeline.clear()
        self.assertEqual(h["basis"], "ufc-archive")
        self.assertEqual(h["peak"], ["2005-10-07", m.ufc_ratings.win_chance(1700.0, "women")])
        self.assertEqual(len(h["points"]), 1)


class KoTkoSplitTest(unittest.TestCase):
    """data/ko-tko-classifications.json splits the provider's lumped ko_tko into KO and TKO, bout by bout."""

    def bout(self, bout_id, method="ko_tko"):
        return {"id": bout_id, "status": "completed", "eventDate": "2020-01-01", "event": "UFC Test",
                "a": {"id": "1", "name": "Alpha One", "slug": "alpha-one"},
                "b": {"id": "2", "name": "Bravo Two", "slug": "bravo-two"},
                "result": {"method": method, "winnerId": "1", "round": 1, "time": "1:00"}}

    def test_classified_bouts_become_ko_or_tko_and_unresolved_ones_stay_lumped(self):
        split = m.ko_tko_split()
        rows = json.loads((ROOT / "data/ko-tko-classifications.json").read_text())["rows"]
        ko = next(r["boutId"] for r in rows if r["classification"] == "KO")
        tko = next(r["boutId"] for r in rows if r["classification"] == "TKO")
        archive = {"fighterA": "Alpha One", "rounds": []}
        self.assertEqual(m.build_fight(archive, self.bout(ko), None)["method"], "ko")
        self.assertEqual(m.build_fight(archive, self.bout(tko), None)["method"], "tko")
        for unresolved in ("58870", "65115"):   # Poirier vs Pettis 2017, Saint Preux vs Jimmo: owner to rule
            self.assertNotIn(unresolved, split)
            self.assertEqual(m.build_fight(archive, self.bout(unresolved), None)["method"], "ko_tko")
        self.assertEqual(m.build_fight(archive, self.bout("not-researched"), None)["method"], "ko_tko")
        self.assertEqual(m.build_fight(archive, self.bout(ko, "submission"), None)["method"], "sub",
                         "only the lumped code is ever split")

    def test_the_split_covers_the_whole_research_file(self):
        split = m.ko_tko_split()
        rows = json.loads((ROOT / "data/ko-tko-classifications.json").read_text())["rows"]
        self.assertEqual(len(split), sum(r["classification"] in ("KO", "TKO") for r in rows))
        for r in rows:
            if r["classification"] in ("KO", "TKO"):
                self.assertEqual(split[str(r["boutId"])], r["classification"].lower())

    def test_spot_checks_from_the_research(self):
        split = m.ko_tko_split()
        rows = json.loads((ROOT / "data/ko-tko-classifications.json").read_text())["rows"]
        self.assertTrue(rows)
        self.assertEqual(split["93635"], "tko", "Cortes Acosta vs Walker: event page over KO headlines")
        self.assertEqual(split["62751"], "ko", "UFC 203 Miocic vs Overeem: event page over UFC.com prose")

    def test_wins_and_losses_count_ko_and_tko_apart_but_the_rating_share_keeps_them_together(self):
        def f(outcome, method):
            return {"outcome": outcome, "method": method, "titleFight": False, "statsComplete": False, "rounds": [],
                    "scorecards": None}
        agg = m.aggregate([f("W", "ko"), f("W", "tko"), f("W", "tko"), f("W", "ko_tko"), f("W", "sub"),
                           f("L", "tko"), f("L", "dec"), f("L", "ko")])
        self.assertEqual(agg["winsBy"], {"ko": 1, "tko": 2, "ko_tko": 1, "sub": 1, "dec": 0, "dq": 0})
        self.assertEqual(agg["lossesBy"], {"ko": 1, "tko": 1, "ko_tko": 0, "sub": 0, "dec": 1, "dq": 0})
        self.assertEqual(agg["koWinShare"], 0.5, "KO, TKO and lumped KO/TKO wins per fight, as the ratings use")
        self.assertEqual((agg["knockoutWinShare"], agg["tkoWinShare"]), (0.125, 0.25))
        self.assertEqual(agg["koLossShare"], 0.25)
        self.assertEqual((agg["knockoutLossShare"], agg["tkoLossShare"]), (0.125, 0.125))
        self.assertEqual(agg["finishRate"], 1.0)
        self.assertEqual(agg["finishedLosses"], 2)

    def test_the_published_fighter_files_match_the_research_bout_for_bout(self):
        rows = json.loads((ROOT / "data/ko-tko-classifications.json").read_text())["rows"]
        want = {str(r["boutId"]): {"KO": "ko", "TKO": "tko"}.get(r["classification"], "ko_tko") for r in rows}
        seen = {}
        for path in (ROOT / "data/ufc-stats/fighters").glob("*.json"):
            for fight in json.loads(path.read_text()).get("fights") or []:
                if fight.get("boutId") in want:
                    seen.setdefault(fight["boutId"], set()).add(fight["method"])
                elif fight.get("method") in ("ko", "tko"):
                    self.fail(f"{path.name} {fight.get('boutId')}: KO or TKO without a classification")
        self.assertTrue(seen, "no researched bout found in the built files")
        for bout_id, methods in seen.items():
            self.assertEqual(methods, {want[bout_id]}, bout_id)



class TotalsAndRecordBook(unittest.TestCase):
    """data/ufc-stats/totals.json (owner, 30 Nov 2026: totals boards and facts on the leaderboards)."""

    def window(self, W=0, dec=0, ko=0, sub=0, finished=0, landed=0, absorbed=0, ctrl=0, statFights=1, L=0):
        return {"W": W, "L": L, "winsBy": {"ko": ko, "tko": 0, "ko_tko": 0, "sub": sub, "dec": dec, "dq": 0},
                "lossesBy": {"ko": 1, "tko": 1, "ko_tko": 0, "sub": 1, "dec": 0, "dq": 0},
                "statFights": statFights,
                "totals": {"own": {"sigLanded": landed, "knockdowns": 1, "takedowns": 2, "controlSec": ctrl},
                           "opp": {"sigLanded": absorbed, "controlSec": 30, "knockdowns": 4, "takedowns": 6}}}

    def test_window_totals_order_and_rounding(self):
        fights = [{"date": d, "boutId": d, "outcome": o} for d, o in
                  (("2020-01-01", "L"), ("2020-06-01", "L"), ("2021-01-01", "W"), ("2022-01-01", "L"))]
        vals = m.window_totals(self.window(W=5, ko=2, sub=1, landed=100.0, absorbed=40.4, ctrl=300.6, L=3), fights)
        self.assertEqual([t[0] for t in m.TOTAL_STATS],
                         ["winsTotal", "koWinsTotal", "subWinsTotal", "sigLandedTotal", "sigAbsorbedTotal",
                          "knockdownsTotal", "takedownsTotal", "controlTotal",
                          "lossesTotal", "koLossesTotal", "subLossesTotal", "lossStreakTotal", "knockedDownTotal",
                          "takenDownTotal", "controlledTotal"])
        self.assertEqual(vals, [5, 2, 1, 100, 40, 1, 2, 301, 3, 2, 1, 2, 4, 6, 30])
        self.assertEqual(next(t[2] for t in m.TOTAL_STATS if t[0] == "controlledTotal"), "Losing records")

    def test_loss_streak_rule(self):
        """Losses in a row, oldest first: a no contest neither extends nor ends a run; a win or a draw ends it."""
        f = lambda *outs: [{"date": f"2020-01-{i + 1:02d}", "outcome": o} for i, o in enumerate(outs)]
        self.assertEqual(m.loss_streak(f("L", "NC", "L", "L", "W", "L")), 3)
        self.assertEqual(m.loss_streak(f("L", "D", "L")), 1)
        self.assertEqual(m.loss_streak(list(reversed(f("W", "L", "L")))), 2, "order of the list does not matter")
        self.assertEqual(m.loss_streak([]), 0)

    def test_clock(self):
        self.assertEqual(m.clock(8820), "2h 27m")
        self.assertEqual(m.clock(2820), "47m")

    def rows(self, specs):
        """specs: (fighter, fights, wins, ko, sub, landed, takedowns, ctrl, dec wins, finished losses, ko losses)."""
        return [[f, n, n, w, ko, sub, landed, 0, 0, td, ctrl, 0, dec, fin, kol]
                for f, n, w, ko, sub, landed, td, ctrl, dec, fin, kol in specs]

    def test_facts_follow_the_data(self):
        fighters = [["a", "Alpha", "lightweight", None, False], ["b", "Bravo", "lightweight", None, False],
                    ["c", "Charlie", "welterweight", None, False]]
        career = self.rows([(0, 20, 12, 8, 0, 3000, 90, 7200, 0, 0, 0),
                            (1, 16, 10, 2, 6, 1500, 40, 3600, 2, 3, 1),
                            (2, 15, 9, 1, 2, 1400, 10, 600, 6, 1, 1)])
        l36 = self.rows([(0, 4, 3, 1, 0, 1, 1, 1, 0, 0, 0), (2, 6, 4, 1, 0, 1, 1, 1, 0, 0, 0)])
        facts = {f["id"]: f for f in m.build_facts(fighters, {"career": career, "l36": l36}, {"career": []},
                                                  dt.date(2026, 11, 21))}
        self.assertEqual(facts["sigLanded"]["big"], "3,000")
        self.assertEqual(facts["sigLanded"]["text"], "{0}: 2 times the next best, {1} (1,500).")
        self.assertEqual(facts["takedowns"]["fighters"], [0, 1])
        self.assertEqual(facts["control"]["big"], "2h 00m")
        self.assertEqual((facts["subWins"]["text"], facts["subWins"]["fighters"]), ("{0}: 3 times the next best, {1} (2).", [1, 2]))
        # Alpha leads KO wins but Bravo and Charlie share the most KO losses, so no "and the most losses" clause.
        self.assertNotIn("losses", facts["koWins"]["text"])
        self.assertEqual(facts["neverStopped"]["fighters"], [0])
        self.assertIn("No other active fighter", facts["neverStopped"]["text"])
        self.assertEqual((facts["noDecisions"]["fighters"], facts["noDecisions"]["big"]), ([0], "12"))
        self.assertEqual(facts["busiest"]["fighters"], [2])
        self.assertIn("since November 2023", facts["busiest"]["text"])
        self.assertNotIn("allRounder", facts, "no measured boards, no all-rounder fact")

    def test_facts_drop_out_when_untrue(self):
        fighters = [["a", "Alpha", "lightweight", None, False], ["b", "Bravo", "lightweight", None, False]]
        career = self.rows([(0, 14, 7, 1, 1, 100, 5, 60, 1, 0, 0), (1, 10, 7, 1, 1, 100, 5, 60, 2, 2, 1)])
        l36 = self.rows([(0, 3, 1, 0, 0, 1, 1, 1, 0, 0, 0), (1, 3, 1, 0, 0, 1, 1, 1, 0, 0, 0)])
        facts = {f["id"]: f for f in m.build_facts(fighters, {"career": career, "l36": l36}, {"career": []},
                                                  dt.date(2026, 11, 21))}
        self.assertIn("share the most", facts["sigLanded"]["text"], "a tie is said as a tie")
        for gone in ("neverStopped", "noDecisions", "busiest"):
            self.assertNotIn(gone, facts)

    def test_top_ten_boards_skip_tie_heavy_boards_and_short_careers(self):
        n = len(m.BOARD_STATS)
        rows = [[i, 10, *[float(i)] * n] for i in range(14)] + [[99, 3, *[1000.0] * n]]
        kd_abs = [s[0] for s in m.BOARD_STATS].index("kdAbs15")
        for r in rows[:13]:
            r[2 + kd_abs] = 0.0   # thirteen fighters never knocked down: a tie wider than the top 10
        tens = m.board_top_tens(rows, 8)
        self.assertNotIn("kdAbs15", tens["boards"])
        self.assertNotIn(99, tens["places"], "a 3-fight fighter cannot lead")
        self.assertIn("slpm", tens["places"][13])


class UfcHistory(unittest.TestCase):
    """data/ufc-history-fights.json (owner, 30 Nov 2026: every UFC fighter since 2000; numbers can change)."""
    FIELDS = list(m.COUNTS[:22])   # the export's fields: every count but the position times

    def fight(self, a="Alpha One", b="Bravo Two", day="2010-05-01", stats=False, slug_a="alpha-one", slug_b="bravo-two",
              end_round=3, end_time="5:00"):
        return {"boutId": "1", "date": day, "event": "UFC 100", "titleFight": False, "mainEvent": False,
                "a": {"slug": slug_a, "name": a, "id": "1"}, "b": {"slug": slug_b, "name": b, "id": "2"},
                "winner": "a", "method": "dec", "methodDetail": None, "endRound": end_round, "endTime": end_time,
                "seconds": 900, "rounds": [], "statsComplete": stats, "scorecards": None}

    def record(self, a="Alpha One", b="Bravo Two", day="2010-05-01", rounds=3, landed=(10, 4), **over):
        side = lambda n: [n if f in ("sigLanded", "sigAttempted", "totalLanded", "totalAttempted", "headLanded",
                                     "headAttempted", "distanceLanded", "distanceAttempted") else 0 for f in self.FIELDS]
        out = {"date": day, "event": "UFC 100", "a": a, "b": b, "fightId": "abc", "winner": "a", "method": "dec",
               "round": rounds, "time": "5:00", "format": "3 Rnd (5-5-5)", "weightClass": "Lightweight",
               "title": False, "main": False, "rounds": [[i + 1, side(landed[0]), side(landed[1])] for i in range(rounds)]}
        out.update(over)
        return out

    def history(self, *records, shared=()):
        return {"fields": self.FIELDS, "sharedNames": list(shared),
                "fights": {f"{r['date']}|{i}": r for i, r in enumerate(records)}}

    def test_fills_rounds_of_a_fight_held_without_them_in_corner_order(self):
        fights = [self.fight()]
        skipped = {}
        added = m.apply_history(fights, skipped, self.history(self.record(a="Bravo Two", b="Alpha One", day="2010-05-02")))
        self.assertEqual(added, [])
        f = fights[0]
        self.assertTrue(f["statsComplete"])
        self.assertEqual(f["roundsSource"], "ufcstats")
        self.assertEqual([r["a"]["sigLanded"] for r in f["rounds"]], [4, 4, 4], "the export's corner b is our corner a")
        self.assertIsNone(f["rounds"][0]["a"]["groundTimeSec"], "position times stay missing, never zero")
        self.assertEqual(skipped["historyFilled"], 1)

    def test_archive_rounds_require_both_corners(self):
        held = self.fight()
        held["resultSource"] = "certified-register"
        skipped = {}
        m.apply_history([held], skipped, self.history(self.record(b="Charlie Three")))
        self.assertFalse(held["statsComplete"])
        self.assertFalse(m.is_rated(m.side_view(held, "a")))
        self.assertEqual(skipped["historyAmbiguous"], 1)

    def test_verified_alias_and_second_corner_match(self):
        held = self.fight(a="Alexander Romanov")
        held["resultSource"] = "certified-register"
        distractor = self.fight(b="Charlie Three", day="2010-05-02")
        m.apply_history([held, distractor], {}, self.history(self.record(a="Alexandr Romanov")))
        self.assertTrue(held["statsComplete"])
        self.assertFalse(distractor["statsComplete"])
        self.assertTrue(m.is_rated(m.side_view(held, "a")))

    def test_never_overwrites_measured_rounds_or_a_different_finish(self):
        held = self.fight(stats=True)
        held["rounds"] = ["kept"]
        other = self.fight(day="2011-01-01", end_round=1, end_time="2:00")
        m.apply_history([held, other], {}, self.history(self.record(), self.record(day="2011-01-01")))
        self.assertEqual(held["rounds"], ["kept"])
        self.assertFalse(other["statsComplete"], "a 1-round finish here and 3 rounds there: not the same evidence")

    def test_adds_a_fight_this_build_lacks_with_one_slug_per_departed_fighter(self):
        fights = [self.fight()]
        skipped = {}
        added = m.apply_history(fights, skipped, self.history(
            self.record(a="Alpha One", b="Charlie Gone", day="2005-02-05"),
            self.record(a="Charlie Gone", b="Delta Old", day="2006-03-04", winner="b", method="ko_tko", round=2,
                        time="1:10", rounds=2)))
        self.assertEqual([(f["a"]["slug"], f["b"]["slug"]) for f in added],
                         [("alpha-one", "charlie-gone"), ("charlie-gone", "delta-old")])
        self.assertEqual(added[1]["winner"], "b")
        self.assertEqual(added[1]["seconds"], 370)
        self.assertTrue(all(f["resultSource"] == m.HISTORY_SOURCE for f in added))
        self.assertFalse(m.is_rated(m.side_view(added[0], "a")), "an added fight never feeds a rating")

    def test_links_the_unnamed_side_of_a_certified_fight_the_history_matches(self):
        """Holm v Rousey (UFC 193) was only a certified result row naming Rousey, with no slug for her: the history
        match gives that side the slug the history uses, so the loss reaches her profile (owner, 3 Dec 2026)."""
        held = self.fight(a="Holly Holm", b="Ronda Rousey", slug_b=None, day="2015-11-14")
        held["b"].pop("slug")
        held["resultSource"] = "certified-register"
        skipped = {}
        added = m.apply_history([held], skipped, self.history(
            self.record(a="Holly Holm", b="Ronda Rousey", day="2015-11-14"),
            self.record(a="Ronda Rousey", b="Bethe Correia", day="2015-08-01")))
        self.assertEqual(held["b"]["slug"], "ronda-rousey")
        self.assertEqual(skipped["historyLinkedSides"], 1)
        self.assertEqual({f["a"]["slug"] for f in added}, {"ronda-rousey"}, "her other fights use the same slug")
        self.assertEqual(m.side_view(held, "a")["opponentSlug"], "ronda-rousey")

    def test_the_same_pair_a_few_days_apart_is_one_fight(self):
        """The archive dates some cards abroad two days after UFCStats (UFC Japan 2015, TUF Smashes 2012): the same
        two fighters within a week are the same fight, never a second one."""
        held = self.fight(day="2015-09-28")
        added = m.apply_history([held], {}, self.history(self.record(day="2015-09-26")))
        self.assertEqual(added, [])
        self.assertTrue(held["statsComplete"])
        far = m.apply_history([self.fight(day="2015-09-28")], {}, self.history(self.record(day="2015-10-10")))
        self.assertEqual(len(far), 1, "the same pair two weeks apart is a rematch")
        one_name = m.apply_history([self.fight(day="2015-09-28")], {}, self.history(
            self.record(b="Somebody Else", day="2015-09-25")))
        self.assertEqual(len(one_name), 1, "one shared name three days away is not enough")

    def test_shared_and_ambiguous_names_are_never_guessed(self):
        fights = [self.fight(), self.fight(a="Bruno Silva", b="Echo Five", day="2020-01-01", slug_a="bruno-silva-1",
                                           slug_b="echo-five"),
                  self.fight(a="Bruno Silva", b="Fox Six", day="2021-01-01", slug_a="bruno-silva-2", slug_b="fox-six")]
        skipped = {}
        added = m.apply_history(fights, skipped, self.history(
            self.record(a="Bruno Silva", b="Golf Seven", day="2019-01-01"),
            self.record(a="Mike Davis", b="Hotel Eight", day="2018-01-01"), shared=["mikedavis"]))
        self.assertEqual(added, [])
        self.assertEqual(skipped["historyUnresolved"], 2)

    def test_shared_mcdonald_name_requires_reviewed_bout_id(self):
        known = self.record(a="Michael McDonald", day="2011-03-26", fightId="c67473192bda50d8")
        unknown = self.record(a="Michael McDonald", day="2011-04-20", fightId="unreviewed")
        skipped = {}
        added = m.apply_history([], skipped, self.history(known, unknown, shared=["michaelmcdonald"]))
        self.assertEqual([(f["date"], f["a"]["slug"]) for f in added], [("2011-03-26", "michael-mcdonald")])
        self.assertEqual(skipped["historyUnresolved"], 1)

    def test_feeder_events_and_fights_before_ufc_28_are_left_out(self):
        added = m.apply_history([], {}, self.history(
            self.record(a="India Nine", b="Juliet Ten", event="Dana White's Contender Series 2019"),
            self.record(a="Kilo One", b="Lima Two", day="2000-06-09")))
        self.assertEqual(added, [])

    def test_ratings_read_filled_rounds_and_rate_matched_certified_fights(self):
        """Owner, 4 Dec 2026 ("Count them"): UFCStats rounds the history filled in count, and a certified fight with
        them is rated (José Aldo's 2011-2014 title fights); a result-only one and an added history fight are not."""
        filled = {"rounds": [1], "statsComplete": True, "roundsSource": "ufcstats", "outcome": "W"}
        self.assertIs(m.unmeasured(filled), filled)
        self.assertTrue(m.is_rated({**filled, "resultSource": "certified-register"}))
        self.assertFalse(m.is_rated({"outcome": "W", "resultSource": "certified-register"}))
        self.assertFalse(m.is_rated({**filled, "resultSource": m.HISTORY_SOURCE}))

    def test_five_minute_formats_and_division_labels(self):
        self.assertTrue(m.five_minute_rounds("3 Rnd + OT (5-5-5-5)"))
        self.assertFalse(m.five_minute_rounds("3 Rnd (10-5-5)"))
        self.assertEqual(m.history_division("Ultimate Fighter 6 Welterweight"), "Welterweight")
        self.assertIsNone(m.history_division("Catch Weight"))
        self.assertEqual(m.name_keys("Jiri Prochazka") & m.name_keys("Prochazka Jiri"), {"jiri:prochazka"})


class HistoryKeepsRatings(unittest.TestCase):
    """A fight the history adds changes statistics, never a rating: the same ratings with and without the added fights,
    on the committed data. (The UFCStats rounds it fills into a certified fight do count since 4 Dec 2026, so both
    builds keep those.)"""

    def test_ratings_identical_with_and_without_history(self):
        real = m.apply_history

        def fills_only(fights, skipped, doc=None):
            real(fights, skipped) if doc is None else real(fights, skipped, doc)
            return []
        with tempfile.TemporaryDirectory() as with_h, tempfile.TemporaryDirectory() as without:
            m.build(dt.date(2026, 11, 21), pathlib.Path(with_h))
            m.apply_history = fills_only
            try:
                m.build(dt.date(2026, 11, 21), pathlib.Path(without))
            finally:
                m.apply_history = real
            boards = [json.loads((pathlib.Path(d) / "leaderboards.json").read_text()) for d in (with_h, without)]

            def by_slug(b, rows):
                return {b["fighters"][r[0]][0]: r[1:] for r in rows}
            self.assertEqual(by_slug(boards[0], boards[0]["ratings"]), by_slug(boards[1], boards[1]["ratings"]))
            for key in boards[1]["ratingWindows"]:
                self.assertEqual(by_slug(boards[0], boards[0]["ratingWindows"][key]),
                                 by_slug(boards[1], boards[1]["ratingWindows"][key]), key)
            alltime = json.loads((pathlib.Path(with_h) / "alltime.json").read_text())
            self.assertGreater(len(alltime["fighters"]), 2000)
            names = {f[1] for f in alltime["fighters"] if not f[3]}
            self.assertIn("Georges St-Pierre", names, "fighters who have left the UFC are in the all-time file")
            # Every all-time fighter has a profile: active ones in fighters/ (unchanged: only the active roster, which
            # many scripts read as such), departed ones in departed/.
            out = pathlib.Path(with_h)
            active = {p.stem for p in (out / "fighters").glob("*.json")}
            departed = {p.stem for p in (out / "departed").glob("*.json")}
            self.assertEqual(active, {f[0] for f in alltime["fighters"] if f[3]})
            self.assertEqual(departed, {f[0] for f in alltime["fighters"] if not f[3]})
            self.assertFalse(active & departed)
            gsp = json.loads((out / "departed" / "georges-st-pierre.json").read_text())
            self.assertTrue(gsp["departed"])
            # Rated as of his last UFC fight (data/ufc-retired-ratings.json), never in today's pool.
            self.assertTrue(gsp["ratings"]["retired"])
            self.assertEqual(gsp["ratings"]["asOfFight"], gsp["lastFight"])
            self.assertEqual(gsp["careerHighs"]["rank"][0], 1)
            self.assertEqual(gsp["since"], m.HISTORY_START)
            # His whole UFC career is held (debut UFC 46, 31 Jan 2004), so the page can name the years; Tito Ortiz
            # also fought before UFC 28 (UFC 13, 1997), so his file has no debut and keeps "since 2000" (9 Dec 2026).
            self.assertEqual(gsp["ufcDebut"], "2004-01-31")
            self.assertIsNone(json.loads((out / "departed" / "tito-ortiz.json").read_text())["ufcDebut"])
            self.assertEqual(gsp["windows"]["career"]["W"], 20)
            without_files = {p.stem for p in (pathlib.Path(without) / "fighters").glob("*.json")}
            self.assertLessEqual(len(without_files ^ active), 2, "the active roster is the same with the history "
                                 "(bar fighters only the history knows, such as a missed debut)")


class RetiredRatings(unittest.TestCase):
    """data/ufc-retired-ratings.json on the retired fighters' profiles (owner, 30 Nov 2026: ratings and career highs)."""
    FIELDS = ["date", "rating", "eligible", "score", "striking", "grappling", "wrestling", "results", "statFights",
              "rank", "rankOf", "pool"]

    def doc(self, points, last=None):
        return {"pointFields": self.FIELDS, "fighters": {"old-champ": {"points": points, "last": last}}}

    def test_rating_history_and_career_highs(self):
        points = [["2005-01-01", 1500, 0, None, None, None, None, None, 2, None, None, "men"],
                  ["2006-01-01", 1700, 1, 80.0, 91.5, 40.0, 70.0, 88.0, 3, 9, 300, "men"],
                  ["2007-06-01", 1800, 1, 88.0, 95.25, 35.0, 72.0, 97.0, 4, 2, 320, "men"],
                  ["2009-03-01", 1650, 1, 75.0, 80.0, 60.0, 50.0, 90.0, 6, 30, 350, "men"]]
        last = {"eligible": True, "overall": 75.0, "overallRating": 1650, "pool": "men", "skills": {}}
        history = [{"date": "2009-03-01", "outcome": "L", "titleFight": True, "opponent": "Young Gun"},
                   {"date": "2007-06-01", "outcome": "W", "titleFight": True, "opponent": "Rival"}]
        parts = m.retired_rating_parts("old-champ", history, self.doc(points, last))
        self.assertTrue(parts["ratings"]["retired"])
        self.assertEqual(parts["ratings"]["asOfFight"], "2009-03-01")
        pts = parts["ratingHistory"]["points"]
        self.assertEqual(len(pts), 4)
        self.assertEqual(pts[2][3:], ["W", 1, "Rival"], "each point carries that night's result")
        self.assertEqual(parts["ratingHistory"]["peak"][0], "2007-06-01")
        highs = parts["careerHighs"]
        self.assertEqual(highs["striking"], [95.25, "2007-06-01"])
        self.assertEqual(highs["grappling"], [60.0, "2009-03-01"], "each skill's own best, whenever it came")
        self.assertEqual(highs["rank"], [2, 320, "2007-06-01"])
        self.assertEqual(highs["score"][1], "2007-06-01")
        # Owner, 3 Dec 2026: a retired fighter's percentiles are the ones from the night of the peak score.
        self.assertEqual(parts["atPeak"]["date"], "2007-06-01")
        self.assertEqual(parts["atPeak"]["striking"], 95.25)
        self.assertEqual(parts["atPeak"]["rank"], 2)
        self.assertNotIn(1500, [h[0] for h in highs.values()], "points before they were rated are never a high")

    def test_nothing_when_the_file_has_no_points(self):
        self.assertEqual(m.retired_rating_parts("old-champ", [], {}), {})
        self.assertEqual(m.retired_rating_parts("nobody", [], self.doc([])), {})

    def test_a_fighter_never_rated_has_no_rating_and_no_highs(self):
        parts = m.retired_rating_parts("old-champ", [], self.doc(
            [["2005-01-01", 1500, 0, None, None, None, None, None, 1, None, None, "men"]], last=None))
        self.assertIsNone(parts["ratings"])
        self.assertIsNone(parts["careerHighs"])
        self.assertIsNone(parts["ratingHistory"]["peak"])


class CareerHighFacts(unittest.TestCase):
    """Record-book facts from data/ufc-career-highs.json (owner, 1 Dec 2026)."""

    def test_peak_number_one_and_fall(self):
        fighters = [["a", "Alpha", "welterweight", False, 2017], ["b", "Bravo", "lightweight", True, 2026],
                    ["c", "Charlie", "middleweight", False, 2020], ["d", "Delta", "flyweight", False, 2019]]
        highs = {"a": {"score": [95.3, "2017-11-04"], "rankOne": [12, "2006-11-18", "2017-11-04"], "final": [95.3, "2017-11-04"], "pool": "men"},
                 "b": {"score": [93.0, "2025-01-01"], "rankOne": [5, "2024-01-01", "2025-01-01"], "final": [90.0, "2026-01-01"], "pool": "men"},
                 "c": {"score": [92.9, "2012-10-13"], "final": [37.3, "2020-10-31"], "pool": "men"},
                 "d": {"score": [60.0, "2010-01-01"], "final": [5.0, "2019-01-01"], "pool": "men"}}
        facts = {f["id"]: f for f in m.highs_facts(fighters, highs)}
        self.assertEqual((facts["highestPeak"]["big"], facts["highestPeak"]["fighters"]), ("95.3", [0, 1]))
        self.assertIn("Nov 2017", facts["highestPeak"]["text"])
        self.assertEqual((facts["mostAtNumberOne"]["big"], facts["mostAtNumberOne"]["fighters"]), ("12", [0]))
        self.assertIn("12 of their UFC fights, between Nov 2006 and Nov 2017", facts["mostAtNumberOne"]["text"])
        self.assertEqual(facts["biggestFall"]["fighters"], [2], "only from a peak of 70 or more, and only retired")
        self.assertEqual(facts["biggestFall"]["big"], "55.6")

    def test_nothing_without_the_file(self):
        self.assertEqual(m.highs_facts([["a", "Alpha", "welterweight", False, 2017]], {}), [])


class RoundOverrides(unittest.TestCase):
    """data/ufc-round-overrides.json: UFCStats' rounds for archived fights known to be wrong (owner, 1 Dec 2026)."""

    def test_replaces_only_the_matched_fight_in_corner_order(self):
        fields = UfcHistory.FIELDS
        side = lambda n: [n if f in ("sigLanded", "sigAttempted", "totalLanded", "totalAttempted", "headLanded",
                                     "headAttempted", "distanceLanded", "distanceAttempted") else 0 for f in fields]
        doc = {"fields": fields, "fights": {"k": {"date": "2026-10-31", "fighterA": "Lucia Szabova", "fighterB": "Tainara Lisboa",
                                                  "round": 1, "time": "5:00", "format": "3 Rnd (5-5-5)",
                                                  "rounds": [[1, side(25), side(7)]]}}}
        fight = UfcHistory.fight(UfcHistory(), a="Tainara Lisboa", b="Lucia Szabová", day="2026-10-31", stats=True,
                                 end_round=1, end_time="5:00")
        fight["rounds"] = [{"round": 1, "seconds": 300, "a": {"sigLanded": 3}, "b": {"sigLanded": 17}}]
        other = UfcHistory.fight(UfcHistory(), day="2026-10-31", stats=True, end_round=1, end_time="5:00")
        other["rounds"] = ["kept"]
        skipped = {}
        self.assertEqual(m.apply_round_overrides([fight, other], skipped, doc), 1)
        self.assertEqual((fight["rounds"][0]["a"]["sigLanded"], fight["rounds"][0]["b"]["sigLanded"]), (7, 25),
                         "Lisboa is our corner a: the export's corner b")
        self.assertEqual(fight["roundsOverride"], "ufcstats")
        self.assertEqual(other["rounds"], ["kept"])
        self.assertTrue(m.unmeasured(m.side_view(fight, "a"))["statsComplete"],
                        "corrected rounds stay in the rating inputs")

    def test_the_committed_file_names_its_source_and_reason(self):
        doc = json.loads((ROOT / "data/ufc-round-overrides.json").read_text())
        self.assertIn("UFCStats", doc["source"])
        self.assertIn("Prefer UFCStats", doc["reason"])
        self.assertEqual(len(doc["fights"]), 2)


class ProfileRecords(unittest.TestCase):
    """records.json: top-3 all-time career totals per fighter, ranked as the All-time totals boards rank them."""

    def alltime(self, totals):
        fields = ["fighter", "fights", "statFights", "takedownsTotal", "lossesTotal"]
        return {"asOf": "2026-11-21", "from": "2000-11-17", "totalFields": fields,
                "totalStats": [{"id": "takedownsTotal", "label": "Takedowns landed", "unit": "count"},
                               {"id": "lossesTotal", "label": "UFC losses", "unit": "count"}],
                "fighters": [[s, s.title(), "x", True, 2026, [1, 0, 0, 0]] for s in "abcde"],
                "totals": totals}

    def test_top_three_ties_and_no_losses(self):
        # a 124 is 1st; c and d, 90 in 15 fights each, share 2nd; b, 90 in fewer fights, is 4th and out, as is e.
        doc = m.build_profile_records(self.alltime([[0, 20, 20, 124, 9], [1, 10, 10, 90, 9], [2, 15, 15, 90, 9],
                                                    [3, 15, 15, 90, 9], [4, 30, 30, 80, 9]]))
        self.assertEqual(doc["fighters"], {"a": [["takedownsTotal", 1, 124]], "c": [["takedownsTotal", 2, 90]],
                                           "d": [["takedownsTotal", 2, 90]]})
        self.assertNotIn("lossesTotal", doc["stats"])
        self.assertEqual(doc["stats"]["takedownsTotal"], {"label": "Takedowns landed", "unit": "count"})

    def test_committed_file_matches_alltime(self):
        out = ROOT / "data/ufc-stats"
        doc = m.build_profile_records(json.loads((out / "alltime.json").read_text(encoding="utf-8")))
        self.assertEqual(json.loads((out / "records.json").read_text(encoding="utf-8")), doc)


class CountryGoatBoards(unittest.TestCase):
    def test_applies_country_and_peak_rules_to_the_same_roster(self):
        per_fighter, active, ratings, fights = {}, {}, {}, []
        for i, name in enumerate(("Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf")):
            slug = name.lower()
            labels = ["Women's Strawweight"] if i == 6 else ["Lightweight", "Welterweight"]
            history = []
            for j in range(4 if i == 4 else 5):
                bout_id = f"{i}-{j}"
                history.append({"boutId": bout_id, "date": f"2020-01-0{j + 1}", "outcome": "W"})
                fights.append({"boutId": bout_id, "weightClass": labels[j % len(labels)]})
            per_fighter[slug] = {"name": name, "history": history}
            if i not in (1, 5):
                active[slug] = {"divisionSlug": m.division_slug(labels[0])}
                ratings[slug] = {"eligible": True, "overall": 80 if i <= 2 else 60}
        reign = {"division": "lightweight", "won": "2020-01-01", "defences": 2, "incumbent": True}
        documents = {
            "ufc-fighter-countries.json": {"fighters": {slug: "au" for slug in ("alpha", "bravo", "charlie", "delta", "echo")}},
            "ufc-former-champions.json": {"champions": {"alpha": {"undisputed": [reign]}, "bravo": {"interim": [reign]}}},
            # Career peaks. Alpha is rated 80 today but peaked at 90: every board ranks the peak (owner, 5 Dec 2026:
            # Jon Jones read 82.1, his rating today, instead of his 95.8 peak). Bravo is departed and not listed, so
            # his departed file's careerHighs is used.
            "ufc-career-highs.json": {"fighters": {
                "alpha": {"score": [90, "2020-01-03"]}, "charlie": {"score": [80, "2020-01-05"]},
                "delta": {"score": [60, "2020-01-05"]}, "echo": {"score": [60, "2020-01-04"]},
                "golf": {"score": [60, "2020-01-05"]}}},
        }
        with tempfile.TemporaryDirectory() as directory:
            out_dir = pathlib.Path(directory)
            departed = out_dir / "departed"
            departed.mkdir()
            (departed / "bravo.json").write_text(json.dumps({
                "atPeak": {"date": "2020-01-04"}, "careerHighs": {"score": [80, "2020-01-04"]},
            }))
            (departed / "foxtrot.json").write_text(json.dumps({"atPeak": None}))
            with patch.object(m, "load", side_effect=documents.__getitem__):
                doc = m.build_country_goat(out_dir, per_fighter, active, ratings, fights, {})
        men, women = doc["pools"]["men"], doc["pools"]["women"]
        australia = men["countryRows"]["au"]
        self.assertEqual((men["fighters"], men["champions"]), (6, 1))
        self.assertEqual((australia["fighters"], australia["champions"], australia["conversion"]), (5, 1, 20))
        self.assertEqual((australia["reigns"], australia["defences"], australia["current"]), (1, 2, 1))
        self.assertEqual(australia["average"], 74)
        self.assertEqual(australia["best"], "alpha")
        self.assertEqual((doc["fighters"]["alpha"]["score"], doc["fighters"]["alpha"]["date"]), (90, "2020-01-03"))
        self.assertEqual(men["countries"]["average"], ["au"])
        self.assertEqual(men["countryRows"]["unknown"]["members"], ["foxtrot"])
        self.assertNotIn("peaks", men, "the All-time view's Career highs already rank peaks")
        self.assertEqual(doc["fighters"]["bravo"]["date"], "2020-01-04")
        self.assertEqual(women["countryRows"]["unknown"]["members"], ["golf"])
        self.assertEqual(women["countries"]["conversion"], [])
