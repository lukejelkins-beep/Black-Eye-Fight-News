"""scripts/build-ufc-retired-ratings.py: career highs, including the "fights as #1" counts per skill."""
import importlib.util
import json
import tempfile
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
    def write(self, folder, slug, eligible, pool, striking, results):
        (folder / f"{slug}.json").write_text(json.dumps({"ratings": {
            "eligible": eligible, "pool": pool,
            "skills": {"striking": {"roster": 90, "score": striking}, "grappling": {"roster": 10}},
            "results": {"percentile": 99, "score": results}}}))

    def test_best_established_fighter_per_pool_and_skill_ties_share(self):
        with tempfile.TemporaryDirectory() as t:
            d = Path(t)
            self.write(d, "a", True, "men", 99.5, 80)
            self.write(d, "b", True, "men", 99.5, 90)
            self.write(d, "c", False, "men", 99.9, 99)      # not established: never leads
            self.write(d, "w", True, "women", 70, 60)
            tops = m.skill_leaders(d)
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

    def test_without_leaders_no_skill_counts(self):
        h = m.career_highs([point("2015-01-01")], chance)
        self.assertFalse([k for k in h if k.endswith("One")])


if __name__ == "__main__":
    unittest.main()
