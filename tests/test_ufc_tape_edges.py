"""Tests for scripts/build-ufc-tape-edges.py. Offline: inline CSV text, no network."""
import importlib.util
import pathlib
import unittest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("edges", ROOT / "scripts/build-ufc-tape-edges.py")
edges = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edges)

TOTT = ('FIGHTER,HEIGHT,WEIGHT,REACH,STANCE,DOB,URL\n'
        'Old Man,"6\' 0""",170 lbs.,"80""",Orthodox,"Jan 01, 1980",u\n'
        'Young Gun,"6\' 0""",170 lbs.,"75""",Orthodox,"Jan 01, 1989",u\n'
        'Mid Card,"6\' 0""",170 lbs.,"75""",Orthodox,"Jul 01, 1988",u\n'
        'No Data,--,170 lbs.,--,,--,u\n'
        'Sam Twin,"5\' 9""",155 lbs.,"70""",Southpaw,"Jan 01, 1990",u\n'
        'Sam Twin,"6\' 0""",170 lbs.,"72""",Orthodox,"Jan 01, 1991",u\n')
EVENTS = ('EVENT,URL,DATE,LOCATION\n'
          'UFC 1,u,"November 12, 1993",x\n'
          'UFC 2,u,"January 02, 2020",x\n')
RESULTS = ('EVENT,BOUT,OUTCOME,WEIGHTCLASS,METHOD,ROUND,TIME,TIME FORMAT,REFEREE,DETAILS,URL\n'
           'UFC 2,Old Man vs. Young Gun,L/W,x,x,1,1:00,x,x,x,u\n'      # younger (9 yrs) and shorter (5") won
           'UFC 2,Young Gun vs. Mid Card,W/L,x,x,1,1:00,x,x,x,u\n'     # younger by 0.5 yrs won; level reach
           'UFC 1,Old Man vs. Mid Card,W/L,x,x,1,1:00,x,x,x,u\n'       # older by 8.5 yrs and longer by 5" won
           'UFC 2,Old Man vs. Young Gun,D/D,x,x,1,1:00,x,x,x,u\n'      # draw: left out
           'UFC 2,Old Man vs. Sam Twin,W/L,x,x,1,1:00,x,x,x,u\n'       # ambiguous name: left out
           'UFC 2,Old Man vs. No Data,W/L,x,x,1,1:00,x,x,x,u\n'        # nothing listed: counted in neither table
           'UFC 2,Old Man vs. Nobody Known,W/L,x,x,1,1:00,x,x,x,u\n')  # unknown name: left out
OUT = edges.build(RESULTS, EVENTS, TOTT)


def row(table, lo):
    return next(r for r in OUT[table] if r["min"] == lo)


class Build(unittest.TestCase):
    def test_age_buckets_count_the_older_fighter(self):
        self.assertEqual(row("age", 8), {"min": 8, "max": 10, "won": 1, "bouts": 2})
        self.assertEqual(row("age", 0), {"min": 0, "max": 2, "won": 0, "bouts": 1})
        self.assertEqual(row("age", 10)["max"], None)

    def test_reach_buckets_count_the_longer_reach_and_level_is_kept_apart(self):
        self.assertEqual(row("reach", 5), {"min": 5, "max": 7, "won": 1, "bouts": 2})
        self.assertEqual(OUT["counted"], {"age": 3, "reach": 2, "levelReach": 1})

    def test_age_pairs_use_whole_ages_on_the_night(self):
        # Old Man (1980-01-01) v Young Gun (1989-01-01) on 2020-01-02: 40 v 31, younger won; Young Gun v Mid Card
        # (1988-07-01): 31 v 31; Old Man v Mid Card on 1993-11-12: 13 v 5, left out (too young to be real).
        self.assertEqual(OUT["agePairs"], [[31, 31, 0, 1], [40, 31, 0, 1]])

    def test_draws_ambiguous_and_unknown_names_are_left_out(self):
        self.assertEqual(OUT["skipped"], {"noWinner": 1, "ambiguousName": 1, "unknownName": 1})

    def test_date_range_and_buckets_cover_every_gap(self):
        self.assertEqual((OUT["from"], OUT["to"]), ("1993-11-12", "2020-01-02"))
        for gap in (0, 0.1, 1.99, 2, 9.99, 10, 30):
            self.assertIsNotNone(edges.bucket_of(gap, edges.AGE_BUCKETS))
        self.assertIsNone(edges.bucket_of(0, edges.REACH_BUCKETS))

    def test_guard_refuses_a_truncated_export(self):
        self.assertIsNotNone(edges.guard_problem({"counted": {"age": 100, "reach": 2}}, OUT))
        self.assertIsNone(edges.guard_problem({"counted": {"age": 3, "reach": 2}}, OUT))

    def test_output_is_deterministic(self):
        self.assertEqual(OUT, edges.build(RESULTS, EVENTS, TOTT))


if __name__ == "__main__":
    unittest.main()
