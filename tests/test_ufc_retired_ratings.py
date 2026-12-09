"""scripts/build-ufc-retired-ratings.py: career highs, including the "fights as #1" counts per skill."""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("ufc_retired_ratings", ROOT / "scripts/build-ufc-retired-ratings.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def point(day, eligible=1, rank=None, pool="men"):
    return [day, 1800, eligible, 60.0, 50, 50, 50, 50, 5, rank, 100, pool]


def chance(rating, pool):
    return 50.0


class SkillLeaders(unittest.TestCase):
    def fighter(self, eligible, pool, striking, results):
        return {"eligible": eligible, "pool": pool,
                "skills": {"striking": {"roster": 90, "score": striking}, "grappling": {"roster": 10}},
                "results": {"percentile": 99, "score": results}}

    def test_best_established_fighter_per_pool_and_skill_ties_share(self):
        tops = m.skill_leaders({
            "a": self.fighter(True, "men", 99.5, 80),
            "b": self.fighter(True, "men", 99.5, 90),
            "c": self.fighter(False, "men", 99.9, 99),
            "w": self.fighter(True, "women", 70, 60),
        })
        self.assertEqual(tops[("men", "striking")], {"a", "b"})
        self.assertEqual(tops[("men", "results")], {"b"})
        self.assertEqual(tops[("men", "grappling")], {"a", "b"}, "the roster percentile stands in for a missing score")
        self.assertEqual(tops[("women", "striking")], {"w"})


class CareerHighs(unittest.TestCase):
    def test_skill_counts_only_on_rated_fights(self):
        pts = [point("2015-01-01", rank=1), point("2016-01-01", rank=3), point("2017-01-01", eligible=0)]
        tops = [("2015-01-01", ["striking"]), ("2016-01-01", ["striking", "wrestling"]), ("2017-01-01", ["striking"])]
        h = m.career_highs(pts, chance, tops)
        self.assertEqual(h["rankOne"], [1, "2015-01-01", "2015-01-01"])
        self.assertEqual(h["strikingOne"], [2, "2015-01-01", "2016-01-01"], "the unrated 2017 fight does not count")
        self.assertEqual(h["wrestlingOne"], [1, "2016-01-01", "2016-01-01"])
        self.assertNotIn("grapplingOne", h)

    def test_settled_skill_peaks_need_six_stat_fights(self):
        row = lambda day, w, n: [day, 1800, 1, 60.0, 50, 40, w, 50, n, None, 100, "men"]
        h = m.career_highs([row("2014-09-27", 97.9, 4), row("2015-01-18", 96.5, 5), row("2015-07-11", 38.5, 6),
                            row("2016-03-05", 50.9, 8)], chance)
        self.assertEqual(h["wrestling"], [97.9, "2014-09-27"], "the plain career high is unchanged")
        self.assertEqual(h["settled"]["wrestling"], [50.9, "2016-03-05"], "3-5 fight samples are not a settled peak")
        short = m.career_highs([row("2014-01-01", 97.9, 3), row("2015-01-01", 80.0, 4)], chance)
        self.assertEqual(short["settled"]["wrestling"], [80.0, "2015-01-01"], "never 6: the best-evidenced point")

    def test_without_leaders_no_skill_counts(self):
        h = m.career_highs([point("2015-01-01")], chance)
        self.assertFalse([k for k in h if k.endswith("One")])


class ReplayCoverage(unittest.TestCase):
    def test_event_index_uses_both_corners_regardless_of_current_profile(self):
        fighters = m.fight_days([
            {"date": "2000-11-17", "a": {"slug": "departed"}, "b": {"slug": "active"}},
            {"date": "2000-11-17", "a": {"slug": "active"}, "b": {"slug": "another"}},
        ])
        self.assertEqual(fighters, {"2000-11-17": {"departed", "active", "another"}})

    def test_missing_or_provisional_point_fails_for_an_eligible_event(self):
        day = "2005-10-07"
        expected = {("a", day)}
        with self.assertRaisesRegex(ValueError, "1 missing"):
            m.validate_coverage(expected, {"a": [[day, 1600, 3, 0, "men"]]})
        self.assertEqual(m.validate_coverage(expected, {"a": [[day, 1600, 3, 1, "men"]]}), 1)


if __name__ == "__main__":
    unittest.main()
